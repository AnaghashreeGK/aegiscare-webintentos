import { applyActionToPortalState } from '@/kernel/actionReducer';
import { CAPABILITY_GRAPH } from '@/kernel/capabilityRegistry';
import { computeStateHash, getStateDiffSummary } from '@/kernel/stateVerifier';
import { useIntentStore } from '@/store/useIntentStore';
import {
  DryRunPreviewItem,
  PortalStateSnapshot,
  RecoverySuggestion,
  UserRole,
  WorkflowStep,
} from '@/types/intent';

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

/**
 * Simulates the entire DAG against cloned portal state without mutating UI/DB,
 * producing exact predicted key diffs and RBAC/approval readiness for Dry-Run mode.
 */
export function computeDryRunPreview(
  steps: WorkflowStep[],
  initialPortal: PortalStateSnapshot,
  role: UserRole
): DryRunPreviewItem[] {
  let simulated = structuredClone(initialPortal);
  const items: DryRunPreviewItem[] = [];

  for (const step of steps) {
    const spec = CAPABILITY_GRAPH[step.type];
    const permitted = spec ? spec.allowedRoles.includes(role) : true;
    const wouldSkip = step.status === 'SKIPPED_OPTIMIZED';

    if (wouldSkip || !permitted || step.type === 'REQUEST_CLARIFICATION') {
      items.push({
        stepId: step.id,
        label: step.label,
        type: step.type,
        permitted,
        requiresApproval: step.requiresApproval,
        wouldSkip,
        predictedChanges: wouldSkip
          ? ['Skipped (precondition already satisfied in live state)']
          : !permitted
          ? [`Blocked: role '${role}' lacks authority`]
          : ['Pauses for user clarification'],
      });
      continue;
    }

    const next = applyActionToPortalState(step, simulated, role);
    const { changedKeys, changes } = getStateDiffSummary(simulated, next);
    const predictedChanges = changedKeys.map((k) => {
      const val = changes[k]?.after;
      const preview = JSON.stringify(val);
      return `${k} → ${preview.length > 75 ? preview.slice(0, 72) + '...' : preview}`;
    });

    items.push({
      stepId: step.id,
      label: step.label,
      type: step.type,
      permitted,
      requiresApproval: step.requiresApproval,
      wouldSkip: false,
      predictedChanges: predictedChanges.length ? predictedChanges : ['No state mutation'],
    });
    simulated = next;
  }

  return items;
}

export async function executeWorkflowFrom(startIndex = 0, bypassApprovalForStepId?: string) {
  const store = useIntentStore.getState();
  store.setIsExecuting(true);
  store.setRecoverySuggestion(null);

  const steps = useIntentStore.getState().workflow;

  for (let i = startIndex; i < steps.length; i++) {
    const step = useIntentStore.getState().workflow[i];
    if (!step) break;

    if (step.status === 'SKIPPED_OPTIMIZED') {
      useIntentStore.getState().saveSnapshot(step.id);
      await useIntentStore.getState().addAuditLog({
        stepId: step.id,
        actionType: step.type,
        actorRole: useIntentStore.getState().role,
        status: 'SKIPPED_OPTIMIZED',
        summary: `${step.label} — Precondition satisfied; shortest-path planner skipped redundant call`,
        stateDiff: {
          beforeHash: computeStateHash(useIntentStore.getState().portal),
          afterHash: computeStateHash(useIntentStore.getState().portal),
          changedKeys: [],
        },
      });
      continue;
    }

    const currentRole = useIntentStore.getState().role;
    const chaosMode = useIntentStore.getState().chaosMode;

    useIntentStore.getState().saveSnapshot(step.id);
    useIntentStore.getState().setSelectedInspectStepId(step.id);
    useIntentStore
      .getState()
      .setActiveFocusComponent(
        step.targetComponentId,
        `[${step.id}] Dispatching ${step.type} → #${step.targetComponentId}`
      );
    useIntentStore.getState().updateStepStatus(step.id, 'RUNNING');
    await sleep(420);

    // 1. Ambiguity Check
    if (step.type === 'REQUEST_CLARIFICATION') {
      useIntentStore.getState().updateStepStatus(step.id, 'AWAITING_CLARIFICATION');
      useIntentStore.getState().setPendingClarificationStepId(step.id);
      useIntentStore.getState().setIsExecuting(false);
      return;
    }

    // 2. Client-side Pre-Check + Server RBAC Gate
    if (!step.allowedRoles.includes(currentRole)) {
      const msg = `RBAC Policy Violation: Role '${currentRole}' lacks write/PHI authority for ${step.type}.`;
      const hash = computeStateHash(useIntentStore.getState().portal);
      useIntentStore.getState().updateStepStatus(step.id, 'BLOCKED_PERMISSION', msg);
      await useIntentStore.getState().addAuditLog({
        stepId: step.id,
        actionType: step.type,
        actorRole: currentRole,
        status: 'BLOCKED_PERMISSION',
        summary: msg,
        stateDiff: { beforeHash: hash, afterHash: hash, changedKeys: [] },
      });
      useIntentStore.getState().setIsExecuting(false);
      useIntentStore.getState().setActiveFocusComponent(null, `Blocked at ${step.id} by RBAC Gate`);
      return;
    }

    // 3. Human-in-the-Loop Guardian PIN Approval Gate
    if (step.requiresApproval && bypassApprovalForStepId !== step.id) {
      useIntentStore.getState().updateStepStatus(step.id, 'AWAITING_APPROVAL');
      useIntentStore.getState().setPendingApprovalStepId(step.id);
      useIntentStore.getState().setIsExecuting(false);
      useIntentStore
        .getState()
        .setActiveFocusComponent(
          step.targetComponentId,
          `Paused at ${step.id}: Awaiting Guardian PIN Authorization`
        );
      return;
    }

    // 4. Execute via Server Action API (/api/actions/execute)
    const beforePortal = structuredClone(useIntentStore.getState().portal);
    const beforeHash = computeStateHash(beforePortal);

    try {
      const res = await fetch('/api/actions/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step,
          portalState: beforePortal,
          role: currentRole,
          chaosMode,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.ok) {
        const errMsg: string = data.error || `Action ${step.type} failed (${res.status})`;
        useIntentStore.getState().updateStepStatus(step.id, 'FAILED', errMsg);
        await useIntentStore.getState().addAuditLog({
          stepId: step.id,
          actionType: step.type,
          actorRole: currentRole,
          status: 'FAILED',
          summary: errMsg,
          stateDiff: { beforeHash, afterHash: beforeHash, changedKeys: [] },
        });

        // Saga Compensation Rollback: automatically release any STAGED hold from earlier in this workflow
        const rolledBackIds: string[] = [];
        const stagedStep = useIntentStore
          .getState()
          .workflow.slice(0, i)
          .reverse()
          .find((s) => s.type === 'STAGE_APPOINTMENT_BOOKING' && s.status === 'VERIFIED');

        if (stagedStep && useIntentStore.getState().snapshots[stagedStep.id]) {
          await useIntentStore
            .getState()
            .rollbackToStep(
              stagedStep.id,
              `Saga Compensation: Auto-released provisional slot hold (${stagedStep.id}) after ${step.id} 503 failure`
            );
          useIntentStore.getState().updateStepStatus(step.id, 'FAILED', errMsg);
          rolledBackIds.push(stagedStep.id);
        }

        if (Array.isArray(data.recoveryOptions)) {
          useIntentStore.getState().setRecoverySuggestion({
            failedStepId: step.id,
            reason: errMsg,
            rolledBackStepIds: rolledBackIds,
            options: data.recoveryOptions,
          });
        }

        useIntentStore.getState().setIsExecuting(false);
        useIntentStore
          .getState()
          .setActiveFocusComponent(null, `Fault isolated & compensated at ${step.id}`);
        return;
      }

      const nextPortal = data.nextPortalState as PortalStateSnapshot;
      useIntentStore.getState().setPortalState(nextPortal);
      await sleep(320);

      const afterHash = computeStateHash(nextPortal);
      const { changedKeys, changes } = getStateDiffSummary(beforePortal, nextPortal);

      useIntentStore
        .getState()
        .updateStepStatus(step.id, 'VERIFIED', undefined, data.verification);

      await useIntentStore.getState().addAuditLog({
        stepId: step.id,
        actionType: step.type,
        actorRole: currentRole,
        status: 'VERIFIED',
        summary: `${step.label} — ${data.verification?.details || 'Verified'} [${data.persistedTo || 'STATE'}]`,
        stateDiff: { beforeHash, afterHash, changedKeys, changes },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error calling action executor';
      useIntentStore.getState().updateStepStatus(step.id, 'FAILED', msg);
      useIntentStore.getState().setIsExecuting(false);
      return;
    }
  }

  useIntentStore
    .getState()
    .setActiveFocusComponent(null, 'All workflow post-conditions verified & SHA-256 ledger sealed.');
  useIntentStore.getState().setIsExecuting(false);
}

export async function executeRecoveryOption(
  option: RecoverySuggestion['options'][number],
  compileAndRunFn: (prompt: string) => Promise<void>
) {
  const store = useIntentStore.getState();
  store.setRecoverySuggestion(null);

  if (option.action === 'RETRY_WITHOUT_CHAOS') {
    if (store.chaosMode) {
      store.toggleChaosMode();
    }
    const workflow = useIntentStore.getState().workflow;
    const firstNonVerifiedIdx = workflow.findIndex(
      (s) => s.status !== 'VERIFIED' && s.status !== 'SKIPPED_OPTIMIZED'
    );
    if (firstNonVerifiedIdx !== -1) {
      const targetStep = workflow[firstNonVerifiedIdx];
      await executeWorkflowFrom(firstNonVerifiedIdx, targetStep.id);
    }
    return;
  }

  if (option.action === 'REROUTE_HOSPITAL' && option.targetHospital) {
    if (store.chaosMode) {
      store.toggleChaosMode();
    }
    const reroutePrompt = `Verify coverage, search Cardiology slot, stage appointment, and commit booking confirmation at ${option.targetHospital} and export ECG records`;
    await compileAndRunFn(reroutePrompt);
  }
}

export async function runCompiledMacro(macroId: string): Promise<string | null> {
  const store = useIntentStore.getState();
  const macro = store.compiledMacros.find((m) => m.id === macroId);
  if (!macro || store.isExecuting) return null;

  const t0 = performance.now();
  const clonedSteps: WorkflowStep[] = macro.steps.map((s) => ({
    ...s,
    status: 'PENDING',
    errorMessage: undefined,
    verificationResult: undefined,
  }));
  store.incrementMacroRun(macro.id);
  const totalClicks = clonedSteps.reduce((acc, s) => acc + (s.estimatedManualClicks || 2), 0);
  store.setCompilerTelemetry({
    source: 'ZERO_LLM_MACRO',
    latencyMs: Math.max(1, Math.round(performance.now() - t0)),
    prompt: macro.prompt,
    clicksSaved: totalClicks,
    optimizedSkipped: 0,
  });
  store.setWorkflow(clonedSteps);
  await executeWorkflowFrom(0);
  return macro.prompt;
}

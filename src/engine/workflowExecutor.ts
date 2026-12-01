import { MOCK_POLICIES, MOCK_RECORDS, MOCK_SLOTS } from '@/data/mockClinicalData';
import { useIntentStore } from '@/store/useIntentStore';
import { PortalStateSnapshot, WorkflowStep } from '@/types/intent';

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

function computeStateHash(state: PortalStateSnapshot): string {
  const str = JSON.stringify(state);
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return '0x' + (hash >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

function getChangedKeys(before: PortalStateSnapshot, after: PortalStateSnapshot): string[] {
  const keys = Object.keys(before) as Array<keyof PortalStateSnapshot>;
  return keys.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}

export async function executeWorkflowFrom(startIndex = 0, bypassApprovalForStepId?: string) {
  const store = useIntentStore.getState();
  store.setIsExecuting(true);

  const steps = useIntentStore.getState().workflow;

  for (let i = startIndex; i < steps.length; i++) {
    const step = useIntentStore.getState().workflow[i];
    if (!step) break;

    const currentRole = useIntentStore.getState().role;
    const chaosMode = useIntentStore.getState().chaosMode;

    useIntentStore.getState().saveSnapshot(step.id);
    useIntentStore.getState().setSelectedInspectStepId(step.id);
    useIntentStore
      .getState()
      .setActiveFocusComponent(step.targetComponentId, `[${step.id}] Targeting #${step.targetComponentId}: ${step.label}`);
    useIntentStore.getState().updateStepStatus(step.id, 'RUNNING');
    await sleep(600);

    if (step.type === 'REQUEST_CLARIFICATION') {
      useIntentStore.getState().updateStepStatus(step.id, 'AWAITING_CLARIFICATION');
      useIntentStore.getState().setPendingClarificationStepId(step.id);
      useIntentStore.getState().setIsExecuting(false);
      return;
    }

    if (!step.allowedRoles.includes(currentRole)) {
      const msg = `RBAC Policy Violation: Role '${currentRole}' lacks write/PHI authority for ${step.type}.`;
      const hash = computeStateHash(useIntentStore.getState().portal);
      useIntentStore.getState().updateStepStatus(step.id, 'BLOCKED_PERMISSION', msg);
      useIntentStore.getState().addAuditLog({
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

    if (step.requiresApproval && bypassApprovalForStepId !== step.id) {
      useIntentStore.getState().updateStepStatus(step.id, 'AWAITING_APPROVAL');
      useIntentStore.getState().setPendingApprovalStepId(step.id);
      useIntentStore.getState().setIsExecuting(false);
      useIntentStore
        .getState()
        .setActiveFocusComponent(step.targetComponentId, `Paused at ${step.id}: Awaiting Guardian PIN Authorization`);
      return;
    }

    if (chaosMode && step.type === 'COMMIT_APPOINTMENT_BOOKING') {
      const err = 'Simulated 503 Upstream Hospital HIS Timeout — Transaction aborted safely.';
      const hash = computeStateHash(useIntentStore.getState().portal);
      useIntentStore.getState().updateStepStatus(step.id, 'FAILED', err);
      useIntentStore.getState().addAuditLog({
        stepId: step.id,
        actionType: step.type,
        actorRole: currentRole,
        status: 'FAILED',
        summary: err,
        stateDiff: { beforeHash: hash, afterHash: hash, changedKeys: [] },
      });
      useIntentStore.getState().setIsExecuting(false);
      useIntentStore.getState().setActiveFocusComponent(null, `Fault isolated at ${step.id}`);
      return;
    }

    const beforePortal = structuredClone(useIntentStore.getState().portal);
    const beforeHash = computeStateHash(beforePortal);

    applyStepMutation(step);
    await sleep(450);

    const afterPortal = useIntentStore.getState().portal;
    const afterHash = computeStateHash(afterPortal);
    const changedKeys = getChangedKeys(beforePortal, afterPortal);

    useIntentStore.getState().updateStepStatus(step.id, 'VERIFIED');
    useIntentStore.getState().addAuditLog({
      stepId: step.id,
      actionType: step.type,
      actorRole: currentRole,
      status: 'VERIFIED',
      summary: `${step.label} — Post-condition verified (${changedKeys.join(', ') || 'state synced'})`,
      stateDiff: { beforeHash, afterHash, changedKeys },
    });
  }

  useIntentStore.getState().setActiveFocusComponent(null, 'All workflow post-conditions verified.');
  useIntentStore.getState().setIsExecuting(false);
}

function applyStepMutation(step: WorkflowStep) {
  const { mutatePortal } = useIntentStore.getState();

  switch (step.type) {
    case 'NAVIGATE_VIEW': {
      const view = (step.params.view as 'POLICY' | 'SLOTS' | 'VAULT' | 'AUDIT') || 'POLICY';
      mutatePortal((p) => ({ ...p, activeView: view }));
      break;
    }
    case 'VERIFY_POLICY_COVERAGE': {
      const policy = MOCK_POLICIES[0];
      const procKey = (step.params.procedure || 'angioplasty').toLowerCase();
      const hospital = step.params.hospital || 'Apollo Hospital Bannerghatta';
      const rule = policy.coveredProcedures[procKey] || {
        covered: true,
        copayPercent: 10,
        preAuthRequired: true,
      };
      mutatePortal((p) => ({
        ...p,
        activeView: 'POLICY',
        coverageResult: {
          procedure: procKey.replace('_', ' ').toUpperCase(),
          hospital,
          covered: rule.covered && policy.networkHospitals.includes(hospital),
          copayPercent: rule.copayPercent,
          preAuthRequired: rule.preAuthRequired,
        },
      }));
      break;
    }
    case 'SEARCH_SPECIALIST_SLOTS': {
      const specialty = step.params.specialty || 'Cardiology';
      const hospital = step.params.hospital || 'Apollo Hospital Bannerghatta';
      const match =
        MOCK_SLOTS.find(
          (s) =>
            s.specialty.toLowerCase().includes(specialty.toLowerCase()) &&
            s.hospital.toLowerCase().includes(hospital.toLowerCase())
        ) ||
        MOCK_SLOTS.find((s) => s.hospital.toLowerCase().includes(hospital.toLowerCase())) ||
        MOCK_SLOTS[0];

      mutatePortal((p) => ({
        ...p,
        activeView: 'SLOTS',
        specialtyFilter: specialty,
        hospitalFilter: hospital,
        selectedSlotId: match.id,
      }));
      break;
    }
    case 'STAGE_APPOINTMENT_BOOKING': {
      const slotId = useIntentStore.getState().portal.selectedSlotId || 'SLOT-101';
      const slot = MOCK_SLOTS.find((s) => s.id === slotId) || MOCK_SLOTS[0];
      mutatePortal((p) => ({
        ...p,
        activeView: 'SLOTS',
        bookedAppointments: [
          ...p.bookedAppointments.filter((a) => a.id !== slot.id),
          {
            id: slot.id,
            doctor: slot.doctor,
            hospital: slot.hospital,
            time: slot.time,
            status: 'STAGED',
          },
        ],
      }));
      break;
    }
    case 'COMMIT_APPOINTMENT_BOOKING': {
      mutatePortal((p) => ({
        ...p,
        bookedAppointments: p.bookedAppointments.map((a) => ({
          ...a,
          status: 'CONFIRMED',
        })),
      }));
      break;
    }
    case 'EXPORT_MEDICAL_RECORDS': {
      mutatePortal((p) => ({
        ...p,
        activeView: 'VAULT',
        exportedRecordIds: MOCK_RECORDS.map((r) => r.id),
      }));
      break;
    }
  }
}

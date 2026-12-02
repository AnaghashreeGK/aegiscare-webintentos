import { create } from 'zustand';
import { computeSHA256, computeStateHash, getStateDiffSummary } from '@/kernel/stateVerifier';
import {
  AuditLogEntry,
  CompiledMacro,
  DryRunPreviewItem,
  PortalStateSnapshot,
  PortalView,
  RecoverySuggestion,
  StepStatus,
  UserRole,
  VerificationResult,
  WorkflowStep,
} from '@/types/intent';

interface CompilerTelemetry {
  source: string;
  latencyMs: number;
  prompt: string;
  clicksSaved: number;
  optimizedSkipped: number;
}

type NewAuditInput = Omit<AuditLogEntry, 'id' | 'timestamp' | 'prevEntryHash' | 'entryHash'>;

interface IntentStore {
  role: UserRole;
  chaosMode: boolean;
  dryRunMode: boolean;
  activeFocusComponent: string | null;
  activeTelemetryMessage: string | null;
  selectedInspectStepId: string | null;
  compilerTelemetry: CompilerTelemetry | null;
  portal: PortalStateSnapshot;
  snapshots: Record<string, PortalStateSnapshot>;
  workflow: WorkflowStep[];
  dryRunPreview: DryRunPreviewItem[];
  recoverySuggestion: RecoverySuggestion | null;
  compiledMacros: CompiledMacro[];
  auditLogs: AuditLogEntry[];
  lastAuditHash: string;
  isExecuting: boolean;
  pendingApprovalStepId: string | null;
  pendingClarificationStepId: string | null;

  setRole: (role: UserRole) => void;
  toggleChaosMode: () => void;
  toggleDryRunMode: () => void;
  setActiveFocusComponent: (id: string | null, message?: string | null) => void;
  setSelectedInspectStepId: (id: string | null) => void;
  setCompilerTelemetry: (telemetry: CompilerTelemetry | null) => void;
  setActiveView: (view: PortalView) => void;
  setPortalState: (nextPortal: PortalStateSnapshot) => void;
  setWorkflow: (steps: WorkflowStep[]) => void;
  setDryRunPreview: (items: DryRunPreviewItem[]) => void;
  setRecoverySuggestion: (suggestion: RecoverySuggestion | null) => void;
  updateStepStatus: (
    stepId: string,
    status: StepStatus,
    errorMessage?: string,
    verificationResult?: VerificationResult
  ) => void;
  saveSnapshot: (stepId: string) => void;
  rollbackToStep: (stepId: string, reason?: string) => Promise<void>;
  mutatePortal: (updater: (prev: PortalStateSnapshot) => PortalStateSnapshot) => void;
  addAuditLog: (entry: NewAuditInput) => Promise<void>;
  saveMacro: (name: string, prompt: string, steps: WorkflowStep[]) => void;
  deleteMacro: (id: string) => void;
  incrementMacroRun: (id: string) => void;
  setIsExecuting: (val: boolean) => void;
  setPendingApprovalStepId: (id: string | null) => void;
  setPendingClarificationStepId: (id: string | null) => void;
  resetAll: () => void;
}

export const INITIAL_PORTAL: PortalStateSnapshot = {
  activeView: 'POLICY',
  activePatientId: 'PAT-RAMESH-68',
  selectedPolicyId: 'POL-STAR-8821',
  coverageResult: null,
  comparisonMatrix: [],
  specialtyFilter: 'ALL',
  hospitalFilter: 'ALL',
  selectedSlotId: null,
  bookedAppointments: [],
  exportedRecordIds: [],
  exportMode: null,
};

const GENESIS_HASH = '0xGENESIS_AEGIS_0000';

const DEFAULT_MACROS: CompiledMacro[] = [
  {
    id: 'MACRO-TRIAGE-1',
    name: 'Apollo Cardiac Emergency Pack',
    prompt:
      'Check if Star Health covers angioplasty at Apollo Bannerghatta, book earliest cardiology slot, and export recent ECG reports.',
    createdAt: 'Built-in Routine',
    runCount: 0,
    steps: [
      {
        id: 'STEP-1',
        order: 1,
        type: 'VERIFY_POLICY_COVERAGE',
        label: 'Verify Cashless Coverage (ANGIOPLASTY) at Apollo',
        targetComponentId: 'policy-checker-card',
        params: { procedure: 'angioplasty', hospital: 'Apollo Hospital Bannerghatta' },
        dependsOn: [],
        requiresApproval: false,
        allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
        status: 'PENDING',
        estimatedManualClicks: 3,
        postConditionAssertion: 'portal.coverageResult !== null && portal.coverageResult.covered === true',
      },
      {
        id: 'STEP-2',
        order: 2,
        type: 'EXPORT_MEDICAL_RECORDS',
        label: 'Bundle & Export Cardiac ECG Vault Records',
        targetComponentId: 'vault-export-panel',
        params: { scope: 'CARDIAC_ONLY' },
        dependsOn: [],
        requiresApproval: true,
        allowedRoles: ['PRIMARY_GUARDIAN', 'EMERGENCY_RESPONDER'],
        status: 'PENDING',
        estimatedManualClicks: 4,
        postConditionAssertion: 'portal.exportedRecordIds.length > 0',
      },
      {
        id: 'STEP-3',
        order: 3,
        type: 'SEARCH_SPECIALIST_SLOTS',
        label: 'Match Earliest Cardiology Slot at Apollo',
        targetComponentId: 'slots-filter-bar',
        params: { specialty: 'Cardiology', hospital: 'Apollo Hospital Bannerghatta' },
        dependsOn: [],
        requiresApproval: false,
        allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
        status: 'PENDING',
        estimatedManualClicks: 4,
        postConditionAssertion: 'portal.selectedSlotId !== null',
      },
      {
        id: 'STEP-4',
        order: 4,
        type: 'STAGE_APPOINTMENT_BOOKING',
        label: 'Stage Provisional Slot Hold (Apollo)',
        targetComponentId: 'slot-booking-card',
        params: { priority: 'URGENT' },
        dependsOn: ['STEP-1', 'STEP-3'],
        requiresApproval: false,
        allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
        status: 'PENDING',
        estimatedManualClicks: 2,
        postConditionAssertion: 'portal.bookedAppointments.some(a => a.status === "STAGED" || a.status === "CONFIRMED")',
      },
      {
        id: 'STEP-5',
        order: 5,
        type: 'COMMIT_APPOINTMENT_BOOKING',
        label: 'Commit HIS Booking & Insurer Pre-Auth',
        targetComponentId: 'slot-booking-card',
        params: { confirm: 'true' },
        dependsOn: ['STEP-4'],
        requiresApproval: true,
        allowedRoles: ['PRIMARY_GUARDIAN', 'EMERGENCY_RESPONDER'],
        status: 'PENDING',
        estimatedManualClicks: 3,
        postConditionAssertion: 'portal.bookedAppointments.some(a => a.status === "CONFIRMED" && !!a.preAuthCode)',
      },
    ],
  },
];

let auditChainQueue: Promise<void> = Promise.resolve();

export const useIntentStore = create<IntentStore>((set, get) => ({
  role: 'PRIMARY_GUARDIAN',
  chaosMode: false,
  dryRunMode: false,
  activeFocusComponent: null,
  activeTelemetryMessage: null,
  selectedInspectStepId: null,
  compilerTelemetry: null,
  portal: INITIAL_PORTAL,
  snapshots: {},
  workflow: [],
  dryRunPreview: [],
  recoverySuggestion: null,
  compiledMacros: DEFAULT_MACROS,
  auditLogs: [],
  lastAuditHash: GENESIS_HASH,
  isExecuting: false,
  pendingApprovalStepId: null,
  pendingClarificationStepId: null,

  setRole: (role) => set({ role }),
  toggleChaosMode: () => set((s) => ({ chaosMode: !s.chaosMode })),
  toggleDryRunMode: () => set((s) => ({ dryRunMode: !s.dryRunMode })),
  setActiveFocusComponent: (id, message = null) =>
    set({ activeFocusComponent: id, activeTelemetryMessage: message }),
  setSelectedInspectStepId: (id) => set({ selectedInspectStepId: id }),
  setCompilerTelemetry: (telemetry) => set({ compilerTelemetry: telemetry }),
  setActiveView: (view) =>
    set((s) => ({ portal: { ...s.portal, activeView: view } })),
  setPortalState: (nextPortal) => set({ portal: nextPortal }),

  setWorkflow: (steps) =>
    set({
      workflow: steps,
      snapshots: {},
      dryRunPreview: [],
      recoverySuggestion: null,
      selectedInspectStepId: steps[0]?.id ?? null,
    }),

  setDryRunPreview: (items) => set({ dryRunPreview: items }),
  setRecoverySuggestion: (suggestion) => set({ recoverySuggestion: suggestion }),

  updateStepStatus: (stepId, status, errorMessage, verificationResult) =>
    set((s) => ({
      workflow: s.workflow.map((step) =>
        step.id === stepId
          ? {
              ...step,
              status,
              errorMessage,
              verificationResult: verificationResult ?? step.verificationResult,
            }
          : step
      ),
    })),

  saveSnapshot: (stepId) => {
    const currentPortal = structuredClone(get().portal);
    set((s) => ({
      snapshots: { ...s.snapshots, [stepId]: currentPortal },
    }));
  },

  rollbackToStep: async (stepId, reason) => {
    const { snapshots, workflow, role, portal } = get();
    const targetSnapshot = snapshots[stepId];
    if (!targetSnapshot) return;

    const beforeHash = computeStateHash(portal);
    const restored = structuredClone(targetSnapshot);
    const afterHash = computeStateHash(restored);
    const { changedKeys, changes } = getStateDiffSummary(portal, restored);

    const targetIndex = workflow.findIndex((s) => s.id === stepId);
    const updatedWorkflow = workflow.map((step, idx) =>
      idx >= targetIndex && step.status !== 'FAILED'
        ? { ...step, status: 'ROLLED_BACK' as StepStatus }
        : step
    );

    set({
      portal: restored,
      workflow: updatedWorkflow,
      pendingApprovalStepId: null,
      pendingClarificationStepId: null,
      isExecuting: false,
      activeFocusComponent: null,
      activeTelemetryMessage:
        reason || `Rolled back portal state to pre-${stepId} verified checkpoint`,
    });

    await get().addAuditLog({
      stepId,
      actionType: workflow[targetIndex]?.type ?? 'NAVIGATE_VIEW',
      actorRole: role,
      status: 'ROLLED_BACK',
      summary:
        reason ||
        `Deterministic time-travel rollback executed to checkpoint prior to ${stepId}`,
      stateDiff: {
        beforeHash,
        afterHash,
        changedKeys: changedKeys.length ? changedKeys : ['portal'],
        changes,
      },
    });
  },

  mutatePortal: (updater) =>
    set((s) => ({ portal: updater(structuredClone(s.portal)) })),

  addAuditLog: (entry) => {
    const task = auditChainQueue.then(async () => {
      const prevEntryHash = get().lastAuditHash;
      const entryHash = await computeSHA256(
        JSON.stringify({
          prevEntryHash,
          stepId: entry.stepId,
          actionType: entry.actionType,
          actorRole: entry.actorRole,
          status: entry.status,
          beforeHash: entry.stateDiff.beforeHash,
          afterHash: entry.stateDiff.afterHash,
        })
      );

      const newEntry: AuditLogEntry = {
        ...entry,
        id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        timestamp: new Date().toLocaleTimeString(),
        prevEntryHash,
        entryHash,
      };

      set((s) => ({
        lastAuditHash: entryHash,
        auditLogs: [newEntry, ...s.auditLogs],
      }));
    });

    auditChainQueue = task.catch(() => {});
    return task;
  },

  saveMacro: (name, prompt, steps) =>
    set((s) => ({
      compiledMacros: [
        {
          id: `MACRO-${Date.now()}`,
          name,
          prompt,
          steps: steps.map((st) => ({
            ...st,
            status: 'PENDING',
            errorMessage: undefined,
            verificationResult: undefined,
          })),
          createdAt: new Date().toLocaleTimeString(),
          runCount: 1,
        },
        ...s.compiledMacros.filter((m) => m.prompt !== prompt),
      ],
    })),

  deleteMacro: (id) =>
    set((s) => ({
      compiledMacros: s.compiledMacros.filter((m) => m.id !== id),
    })),

  incrementMacroRun: (id) =>
    set((s) => ({
      compiledMacros: s.compiledMacros.map((m) =>
        m.id === id ? { ...m, runCount: m.runCount + 1 } : m
      ),
    })),

  setIsExecuting: (val) => set({ isExecuting: val }),
  setPendingApprovalStepId: (id) => set({ pendingApprovalStepId: id }),
  setPendingClarificationStepId: (id) => set({ pendingClarificationStepId: id }),

  resetAll: () =>
    set({
      portal: INITIAL_PORTAL,
      snapshots: {},
      workflow: [],
      dryRunPreview: [],
      recoverySuggestion: null,
      auditLogs: [],
      lastAuditHash: GENESIS_HASH,
      compilerTelemetry: null,
      selectedInspectStepId: null,
      isExecuting: false,
      pendingApprovalStepId: null,
      pendingClarificationStepId: null,
      activeFocusComponent: null,
      activeTelemetryMessage: null,
    }),
}));

import { create } from 'zustand';
import {
  AuditLogEntry,
  PortalStateSnapshot,
  PortalView,
  StepStatus,
  UserRole,
  WorkflowStep,
} from '@/types/intent';

interface CompilerTelemetry {
  source: string;
  latencyMs: number;
  prompt: string;
}

interface IntentStore {
  role: UserRole;
  chaosMode: boolean;
  activeFocusComponent: string | null;
  activeTelemetryMessage: string | null;
  selectedInspectStepId: string | null;
  compilerTelemetry: CompilerTelemetry | null;
  portal: PortalStateSnapshot;
  snapshots: Record<string, PortalStateSnapshot>;
  workflow: WorkflowStep[];
  auditLogs: AuditLogEntry[];
  isExecuting: boolean;
  pendingApprovalStepId: string | null;
  pendingClarificationStepId: string | null;

  setRole: (role: UserRole) => void;
  toggleChaosMode: () => void;
  setActiveFocusComponent: (id: string | null, message?: string | null) => void;
  setSelectedInspectStepId: (id: string | null) => void;
  setCompilerTelemetry: (telemetry: CompilerTelemetry | null) => void;
  setActiveView: (view: PortalView) => void;
  setWorkflow: (steps: WorkflowStep[]) => void;
  updateStepStatus: (stepId: string, status: StepStatus, errorMessage?: string) => void;
  saveSnapshot: (stepId: string) => void;
  rollbackToStep: (stepId: string) => void;
  mutatePortal: (updater: (prev: PortalStateSnapshot) => PortalStateSnapshot) => void;
  addAuditLog: (entry: Omit<AuditLogEntry, 'id' | 'timestamp'>) => void;
  setIsExecuting: (val: boolean) => void;
  setPendingApprovalStepId: (id: string | null) => void;
  setPendingClarificationStepId: (id: string | null) => void;
  resetAll: () => void;
}

const INITIAL_PORTAL: PortalStateSnapshot = {
  activeView: 'POLICY',
  selectedPolicyId: 'POL-STAR-8821',
  coverageResult: null,
  specialtyFilter: 'ALL',
  hospitalFilter: 'ALL',
  selectedSlotId: null,
  bookedAppointments: [],
  exportedRecordIds: [],
};

export const useIntentStore = create<IntentStore>((set, get) => ({
  role: 'PRIMARY_GUARDIAN',
  chaosMode: false,
  activeFocusComponent: null,
  activeTelemetryMessage: null,
  selectedInspectStepId: null,
  compilerTelemetry: null,
  portal: INITIAL_PORTAL,
  snapshots: {},
  workflow: [],
  auditLogs: [],
  isExecuting: false,
  pendingApprovalStepId: null,
  pendingClarificationStepId: null,

  setRole: (role) => set({ role }),
  toggleChaosMode: () => set((s) => ({ chaosMode: !s.chaosMode })),
  setActiveFocusComponent: (id, message = null) =>
    set({ activeFocusComponent: id, activeTelemetryMessage: message }),
  setSelectedInspectStepId: (id) => set({ selectedInspectStepId: id }),
  setCompilerTelemetry: (telemetry) => set({ compilerTelemetry: telemetry }),
  setActiveView: (view) =>
    set((s) => ({ portal: { ...s.portal, activeView: view } })),

  setWorkflow: (steps) =>
    set({
      workflow: steps,
      snapshots: {},
      selectedInspectStepId: steps[0]?.id ?? null,
    }),

  updateStepStatus: (stepId, status, errorMessage) =>
    set((s) => ({
      workflow: s.workflow.map((step) =>
        step.id === stepId ? { ...step, status, errorMessage } : step
      ),
    })),

  saveSnapshot: (stepId) => {
    const currentPortal = structuredClone(get().portal);
    set((s) => ({
      snapshots: { ...s.snapshots, [stepId]: currentPortal },
    }));
  },

  rollbackToStep: (stepId) => {
    const { snapshots, workflow, role } = get();
    const targetSnapshot = snapshots[stepId];
    if (!targetSnapshot) return;

    const targetIndex = workflow.findIndex((s) => s.id === stepId);
    const updatedWorkflow = workflow.map((step, idx) =>
      idx >= targetIndex ? { ...step, status: 'ROLLED_BACK' as StepStatus } : step
    );

    set({
      portal: structuredClone(targetSnapshot),
      workflow: updatedWorkflow,
      pendingApprovalStepId: null,
      pendingClarificationStepId: null,
      isExecuting: false,
      activeFocusComponent: null,
      activeTelemetryMessage: `Rolled back portal state to pre-${stepId} checkpoint`,
    });

    get().addAuditLog({
      stepId,
      actionType: workflow[targetIndex]?.type ?? 'NAVIGATE_VIEW',
      actorRole: role,
      status: 'ROLLED_BACK',
      summary: `Deterministic time-travel rollback executed to checkpoint prior to ${stepId}`,
      stateDiff: {
        beforeHash: '0xMUTATED_STATE',
        afterHash: `0xSNAP_${stepId}`,
        changedKeys: ['portal'],
      },
    });
  },

  mutatePortal: (updater) =>
    set((s) => ({ portal: updater(structuredClone(s.portal)) })),

  addAuditLog: (entry) =>
    set((s) => ({
      auditLogs: [
        {
          ...entry,
          id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...s.auditLogs,
      ],
    })),

  setIsExecuting: (val) => set({ isExecuting: val }),
  setPendingApprovalStepId: (id) => set({ pendingApprovalStepId: id }),
  setPendingClarificationStepId: (id) => set({ pendingClarificationStepId: id }),

  resetAll: () =>
    set({
      portal: INITIAL_PORTAL,
      snapshots: {},
      workflow: [],
      auditLogs: [],
      compilerTelemetry: null,
      selectedInspectStepId: null,
      isExecuting: false,
      pendingApprovalStepId: null,
      pendingClarificationStepId: null,
      activeFocusComponent: null,
      activeTelemetryMessage: null,
    }),
}));

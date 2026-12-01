export type UserRole = 'PRIMARY_GUARDIAN' | 'CAREGIVER_VIEWER' | 'EMERGENCY_RESPONDER';

export type PortalView = 'POLICY' | 'SLOTS' | 'VAULT' | 'AUDIT';

export type ActionType =
  | 'NAVIGATE_VIEW'
  | 'VERIFY_POLICY_COVERAGE'
  | 'SEARCH_SPECIALIST_SLOTS'
  | 'STAGE_APPOINTMENT_BOOKING'
  | 'COMMIT_APPOINTMENT_BOOKING'
  | 'EXPORT_MEDICAL_RECORDS'
  | 'REQUEST_CLARIFICATION';

export type StepStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'AWAITING_APPROVAL'
  | 'AWAITING_CLARIFICATION'
  | 'VERIFIED'
  | 'BLOCKED_PERMISSION'
  | 'FAILED'
  | 'ROLLED_BACK';

export interface WorkflowStep {
  id: string;
  order: number;
  type: ActionType;
  label: string;
  targetComponentId: string;
  params: Record<string, string>;
  requiresApproval: boolean;
  allowedRoles: UserRole[];
  status: StepStatus;
  errorMessage?: string;
  clarificationOptions?: string[];
  postConditionAssertion?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  stepId: string;
  actionType: ActionType;
  actorRole: UserRole;
  status: StepStatus;
  summary: string;
  stateDiff: {
    beforeHash: string;
    afterHash: string;
    changedKeys: string[];
  };
}

export interface PortalStateSnapshot {
  activeView: PortalView;
  selectedPolicyId: string;
  coverageResult: {
    procedure: string;
    hospital: string;
    covered: boolean;
    copayPercent: number;
    preAuthRequired: boolean;
  } | null;
  specialtyFilter: string;
  hospitalFilter: string;
  selectedSlotId: string | null;
  bookedAppointments: Array<{
    id: string;
    doctor: string;
    hospital: string;
    time: string;
    status: 'STAGED' | 'CONFIRMED';
  }>;
  exportedRecordIds: string[];
}

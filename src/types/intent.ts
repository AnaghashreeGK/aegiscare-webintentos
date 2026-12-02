export type UserRole = 'PRIMARY_GUARDIAN' | 'CAREGIVER_VIEWER' | 'EMERGENCY_RESPONDER';

export type PortalView = 'POLICY' | 'SLOTS' | 'VAULT' | 'AUDIT';

export type ActionType =
  | 'NAVIGATE_VIEW'
  | 'SWITCH_PATIENT'
  | 'VERIFY_POLICY_COVERAGE'
  | 'COMPARE_NETWORK_OPTIONS'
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
  | 'SKIPPED_OPTIMIZED'
  | 'BLOCKED_PERMISSION'
  | 'FAILED'
  | 'ROLLED_BACK';

export interface VerificationResult {
  passed: boolean;
  details: string;
  checkedAt: string;
}

export interface WorkflowStep {
  id: string;
  order: number;
  type: ActionType;
  label: string;
  targetComponentId: string;
  params: Record<string, string>;
  dependsOn: string[];
  requiresApproval: boolean;
  allowedRoles: UserRole[];
  status: StepStatus;
  estimatedManualClicks: number;
  errorMessage?: string;
  clarificationOptions?: string[];
  postConditionAssertion: string;
  verificationResult?: VerificationResult;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  stepId: string;
  actionType: ActionType;
  actorRole: UserRole;
  status: StepStatus;
  summary: string;
  prevEntryHash: string;
  entryHash: string;
  stateDiff: {
    beforeHash: string;
    afterHash: string;
    changedKeys: string[];
    changes?: Record<string, { before: unknown; after: unknown }>;
  };
}

export interface HospitalComparisonItem {
  hospital: string;
  procedure: string;
  covered: boolean;
  copayPercent: number;
  preAuthRequired: boolean;
  earliestDoctor: string;
  earliestTime: string;
  consultationFee: number;
  estimatedOutOfPocket: string;
  recommended: boolean;
}

export interface BookedAppointment {
  id: string;
  patientId: string;
  doctor: string;
  specialty: string;
  hospital: string;
  time: string;
  fee: number;
  status: 'STAGED' | 'CONFIRMED';
  preAuthCode?: string;
}

export interface PortalStateSnapshot {
  activeView: PortalView;
  activePatientId: string;
  selectedPolicyId: string;
  coverageResult: {
    procedure: string;
    hospital: string;
    covered: boolean;
    copayPercent: number;
    preAuthRequired: boolean;
  } | null;
  comparisonMatrix: HospitalComparisonItem[];
  specialtyFilter: string;
  hospitalFilter: string;
  selectedSlotId: string | null;
  bookedAppointments: BookedAppointment[];
  exportedRecordIds: string[];
  exportMode: 'FULL_PHI' | 'MASKED_SUMMARY' | null;
}

export interface CompiledMacro {
  id: string;
  name: string;
  prompt: string;
  steps: WorkflowStep[];
  createdAt: string;
  runCount: number;
}

export interface RecoverySuggestion {
  failedStepId: string;
  reason: string;
  rolledBackStepIds: string[];
  options: Array<{
    id: string;
    label: string;
    description: string;
    action: 'RETRY_WITHOUT_CHAOS' | 'REROUTE_HOSPITAL';
    targetHospital?: string;
  }>;
}

export interface DryRunPreviewItem {
  stepId: string;
  label: string;
  type: ActionType;
  permitted: boolean;
  requiresApproval: boolean;
  wouldSkip: boolean;
  predictedChanges: string[];
}

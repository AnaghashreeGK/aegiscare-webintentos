import { z } from 'zod';
import { ActionType, PortalStateSnapshot, UserRole, WorkflowStep } from '@/types/intent';

export interface CapabilitySpec {
  type: ActionType;
  title: string;
  description: string;
  targetComponentId: string;
  requiresApproval: boolean;
  allowedRoles: UserRole[];
  estimatedManualClicks: number;
  dependsOnTypes: ActionType[];
  postConditionAssertion: string;
  compensationHint: string;
  paramSchema: z.ZodType<Record<string, string>>;
}

export const CAPABILITY_GRAPH: Record<ActionType, CapabilitySpec> = {
  SWITCH_PATIENT: {
    type: 'SWITCH_PATIENT',
    title: 'Switch Patient Profile',
    description: 'Binds active clinical & insurance context to the target family member.',
    targetComponentId: 'patient-switcher',
    requiresApproval: false,
    allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 2,
    dependsOnTypes: [],
    postConditionAssertion: 'portal.activePatientId === params.patientId',
    compensationHint: 'Restore prior patient ID & policy binding',
    paramSchema: z.object({
      patientId: z.string().min(1),
    }),
  },
  NAVIGATE_VIEW: {
    type: 'NAVIGATE_VIEW',
    title: 'Navigate Portal Surface',
    description: 'Switches active portal workspace tab without losing state.',
    targetComponentId: 'nav-tabs',
    requiresApproval: false,
    allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 1,
    dependsOnTypes: [],
    postConditionAssertion: 'portal.activeView === params.view',
    compensationHint: 'Return to previous tab',
    paramSchema: z.object({
      view: z.enum(['POLICY', 'SLOTS', 'VAULT', 'AUDIT']),
    }),
  },
  VERIFY_POLICY_COVERAGE: {
    type: 'VERIFY_POLICY_COVERAGE',
    title: 'Verify Cashless Policy Coverage',
    description: 'Evaluates procedure eligibility, network status, co-pay %, and pre-auth rules.',
    targetComponentId: 'policy-checker-card',
    requiresApproval: false,
    allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 3,
    dependsOnTypes: ['SWITCH_PATIENT'],
    postConditionAssertion: 'portal.coverageResult !== null && portal.coverageResult.covered === true',
    compensationHint: 'Clear coverageResult snapshot',
    paramSchema: z.object({
      procedure: z.string().min(1),
      hospital: z.string().min(1),
    }),
  },
  COMPARE_NETWORK_OPTIONS: {
    type: 'COMPARE_NETWORK_OPTIONS',
    title: 'Compare Network Hospitals',
    description: 'Cross-references coverage, co-pay, doctor slots, and out-of-pocket costs across hospitals.',
    targetComponentId: 'comparison-matrix-card',
    requiresApproval: false,
    allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 7,
    dependsOnTypes: ['SWITCH_PATIENT'],
    postConditionAssertion: 'portal.comparisonMatrix.length >= 2',
    compensationHint: 'Reset comparison matrix',
    paramSchema: z.object({
      procedure: z.string().min(1),
      specialty: z.string().optional().default('Cardiology'),
    }),
  },
  SEARCH_SPECIALIST_SLOTS: {
    type: 'SEARCH_SPECIALIST_SLOTS',
    title: 'Search & Select Specialist Slot',
    description: 'Filters available doctors by specialty and hospital and pre-selects the earliest match.',
    targetComponentId: 'slots-filter-bar',
    requiresApproval: false,
    allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 4,
    dependsOnTypes: ['SWITCH_PATIENT'],
    postConditionAssertion: 'portal.selectedSlotId !== null',
    compensationHint: 'Reset filters & selectedSlotId',
    paramSchema: z.object({
      specialty: z.string().min(1),
      hospital: z.string().min(1),
    }),
  },
  STAGE_APPOINTMENT_BOOKING: {
    type: 'STAGE_APPOINTMENT_BOOKING',
    title: 'Stage Provisional Slot Hold',
    description: 'Creates a reversible STAGED appointment reservation pending authorization.',
    targetComponentId: 'slot-booking-card',
    requiresApproval: false,
    allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 2,
    dependsOnTypes: ['SEARCH_SPECIALIST_SLOTS', 'VERIFY_POLICY_COVERAGE'],
    postConditionAssertion: 'portal.bookedAppointments.some(a => a.status === "STAGED" || a.status === "CONFIRMED")',
    compensationHint: 'Release provisional STAGED slot hold',
    paramSchema: z.object({
      priority: z.string().optional().default('URGENT'),
    }),
  },
  COMMIT_APPOINTMENT_BOOKING: {
    type: 'COMMIT_APPOINTMENT_BOOKING',
    title: 'Commit Booking & Pre-Auth',
    description: 'Irreversibly confirms slot with Hospital HIS and issues insurer pre-auth reference.',
    targetComponentId: 'slot-booking-card',
    requiresApproval: true,
    allowedRoles: ['PRIMARY_GUARDIAN', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 3,
    dependsOnTypes: ['STAGE_APPOINTMENT_BOOKING'],
    postConditionAssertion: 'portal.bookedAppointments.some(a => a.status === "CONFIRMED" && !!a.preAuthCode)',
    compensationHint: 'Saga rollback: cancel provisional hold and void pre-auth draft',
    paramSchema: z.object({
      confirm: z.string().optional().default('true'),
    }),
  },
  EXPORT_MEDICAL_RECORDS: {
    type: 'EXPORT_MEDICAL_RECORDS',
    title: 'Bundle & Export Clinical Vault',
    description: 'Packages relevant patient diagnostic records for transfer (PHI-gated by RBAC).',
    targetComponentId: 'vault-export-panel',
    requiresApproval: true,
    allowedRoles: ['PRIMARY_GUARDIAN', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 4,
    dependsOnTypes: ['SWITCH_PATIENT'],
    postConditionAssertion: 'portal.exportedRecordIds.length > 0',
    compensationHint: 'Clear exported record bundle',
    paramSchema: z.object({
      scope: z.string().optional().default('ALL_RECENT'),
    }),
  },
  REQUEST_CLARIFICATION: {
    type: 'REQUEST_CLARIFICATION',
    title: 'Disambiguate Clinical Intent',
    description: 'Halts unsafe guessing and asks user to select an explicit clinical path.',
    targetComponentId: 'intent-bar',
    requiresApproval: false,
    allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
    estimatedManualClicks: 1,
    dependsOnTypes: [],
    postConditionAssertion: 'clarificationOptions.length >= 2',
    compensationHint: 'No state mutation',
    paramSchema: z.object({}),
  },
};

export interface RawCompiledStep {
  type: string;
  label: string;
  targetComponentId?: string;
  params?: Record<string, string>;
  requiresApproval?: boolean;
  allowViewerRole?: boolean;
  clarificationOptions?: string[];
}

function normalizeHospital(raw?: string, fallbackPrompt = ''): string {
  const text = `${raw || ''} ${fallbackPrompt}`.toLowerCase();
  if (text.includes('manipal')) return 'Manipal Hospital Old Airport Road';
  if (text.includes('fortis')) return 'Fortis Cunningham Road';
  return 'Apollo Hospital Bannerghatta';
}

function normalizeProcedure(raw?: string, fallbackPrompt = ''): string {
  const text = `${raw || ''} ${fallbackPrompt}`.toLowerCase();
  if (text.includes('mri')) return 'mri_scan';
  if (text.includes('ortho')) return 'orthopedic_consult';
  if (text.includes('consult') && text.includes('cardio')) return 'cardiology_consult';
  return 'angioplasty';
}

function normalizeSpecialty(raw?: string, fallbackPrompt = ''): string {
  const text = `${raw || ''} ${fallbackPrompt}`.toLowerCase();
  if (text.includes('ortho')) return 'Orthopedics';
  if (text.includes('general')) return 'General Medicine';
  if (text.includes('radio') || text.includes('mri')) return 'Radiology & Diagnostics';
  return 'Cardiology';
}

function normalizeParamsForCapability(
  actionType: ActionType,
  rawParams: Record<string, string>,
  promptContext: string
): Record<string, string> {
  switch (actionType) {
    case 'SWITCH_PATIENT': {
      const text = `${rawParams.patientId || ''} ${promptContext}`.toLowerCase();
      return {
        patientId: text.includes('ananya') || text.includes('hdfc') ? 'PAT-ANANYA-34' : 'PAT-RAMESH-68',
      };
    }
    case 'NAVIGATE_VIEW': {
      const v = (rawParams.view || 'POLICY').toUpperCase();
      const view = ['POLICY', 'SLOTS', 'VAULT', 'AUDIT'].includes(v) ? v : 'POLICY';
      return { view };
    }
    case 'VERIFY_POLICY_COVERAGE':
      return {
        procedure: normalizeProcedure(rawParams.procedure, promptContext),
        hospital: normalizeHospital(rawParams.hospital, promptContext),
      };
    case 'COMPARE_NETWORK_OPTIONS':
      return {
        procedure: normalizeProcedure(rawParams.procedure, promptContext),
        specialty: normalizeSpecialty(rawParams.specialty, promptContext),
      };
    case 'SEARCH_SPECIALIST_SLOTS':
      return {
        specialty: normalizeSpecialty(rawParams.specialty, promptContext),
        hospital: normalizeHospital(rawParams.hospital, promptContext),
      };
    case 'STAGE_APPOINTMENT_BOOKING':
      return { priority: rawParams.priority || 'URGENT' };
    case 'COMMIT_APPOINTMENT_BOOKING':
      return { confirm: rawParams.confirm || 'true' };
    case 'EXPORT_MEDICAL_RECORDS': {
      const text = `${rawParams.scope || ''} ${promptContext}`.toLowerCase();
      return { scope: text.includes('ecg') || text.includes('cardiac') ? 'CARDIAC_ONLY' : 'ALL_RECENT' };
    }
    default:
      return {};
  }
}

/**
 * Validates raw compiled steps with Zod, normalizes partial LLM params, prunes steps
 * whose preconditions are already satisfied in `currentPortal`, and builds true branching DAG edges.
 */
export function optimizeWorkflowDAG(
  rawSteps: RawCompiledStep[],
  currentPortal?: PortalStateSnapshot,
  promptContext = ''
): WorkflowStep[] {
  const validSteps: WorkflowStep[] = [];
  const typeToStepId = new Map<ActionType, string>();

  rawSteps.forEach((raw) => {
    const actionType = raw.type as ActionType;
    const spec = CAPABILITY_GRAPH[actionType];
    if (!spec) return;

    const normalized = normalizeParamsForCapability(actionType, raw.params || {}, promptContext);
    const parsedParams = spec.paramSchema.safeParse(normalized);
    const safeParams = parsedParams.success ? parsedParams.data : normalized;

    // Check if precondition is already satisfied in current portal state (shortest-path pruning)
    let alreadySatisfied = false;
    if (currentPortal) {
      if (
        actionType === 'SWITCH_PATIENT' &&
        safeParams.patientId &&
        currentPortal.activePatientId === safeParams.patientId
      ) {
        alreadySatisfied = true;
      }
      if (
        actionType === 'VERIFY_POLICY_COVERAGE' &&
        currentPortal.coverageResult &&
        currentPortal.coverageResult.procedure.toLowerCase() ===
          (safeParams.procedure || '').replace('_', ' ').toLowerCase() &&
        currentPortal.coverageResult.hospital.toLowerCase() ===
          (safeParams.hospital || '').toLowerCase()
      ) {
        alreadySatisfied = true;
      }
    }

    const id = `STEP-${validSteps.length + 1}`;
    const dependsOn: string[] = [];

    for (const depType of spec.dependsOnTypes) {
      const depStepId = typeToStepId.get(depType);
      if (depStepId && !dependsOn.includes(depStepId)) {
        dependsOn.push(depStepId);
      }
    }

    // Fallback sequential tie-breaker if a write step has no explicit upstream node yet
    if (
      dependsOn.length === 0 &&
      validSteps.length > 0 &&
      (actionType === 'STAGE_APPOINTMENT_BOOKING' || actionType === 'COMMIT_APPOINTMENT_BOOKING')
    ) {
      dependsOn.push(validSteps[validSteps.length - 1].id);
    }

    typeToStepId.set(actionType, id);

    validSteps.push({
      id,
      order: validSteps.length + 1,
      type: actionType,
      label: alreadySatisfied ? `${raw.label} (Cached in State)` : raw.label,
      targetComponentId: spec.targetComponentId,
      params: safeParams,
      dependsOn,
      requiresApproval: spec.requiresApproval,
      allowedRoles: spec.allowedRoles,
      status: alreadySatisfied ? 'SKIPPED_OPTIMIZED' : 'PENDING',
      estimatedManualClicks: spec.estimatedManualClicks,
      clarificationOptions: raw.clarificationOptions || [],
      postConditionAssertion: spec.postConditionAssertion,
    });
  });

  return validSteps;
}

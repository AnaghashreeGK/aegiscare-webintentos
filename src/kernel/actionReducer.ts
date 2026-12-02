import {
  getPolicyByPatientId,
  MOCK_POLICIES,
  MOCK_RECORDS,
  MOCK_SLOTS,
} from '@/data/mockClinicalData';
import {
  HospitalComparisonItem,
  PortalStateSnapshot,
  PortalView,
  UserRole,
  WorkflowStep,
} from '@/types/intent';

/**
 * Pure, deterministic state transition reducer shared by both the server-side
 * /api/actions/execute endpoint and the client-side Dry-Run diff simulator.
 */
export function applyActionToPortalState(
  step: WorkflowStep,
  current: PortalStateSnapshot,
  role: UserRole
): PortalStateSnapshot {
  const next: PortalStateSnapshot = structuredClone(current);

  switch (step.type) {
    case 'SWITCH_PATIENT': {
      const targetId = step.params.patientId || MOCK_POLICIES[0].patientId;
      const policy = getPolicyByPatientId(targetId);
      next.activePatientId = policy.patientId;
      next.selectedPolicyId = policy.id;
      next.coverageResult = null;
      next.comparisonMatrix = [];
      next.exportedRecordIds = [];
      next.exportMode = null;
      return next;
    }

    case 'NAVIGATE_VIEW': {
      const view = (step.params.view as PortalView) || 'POLICY';
      next.activeView = view;
      return next;
    }

    case 'VERIFY_POLICY_COVERAGE': {
      const policy = getPolicyByPatientId(next.activePatientId);
      const procKey = (step.params.procedure || 'angioplasty').toLowerCase();
      const hospital = step.params.hospital || policy.networkHospitals[0];
      const rule = policy.coveredProcedures[procKey] || {
        covered: true,
        copayPercent: 10,
        preAuthRequired: true,
        baseEstimate: 25000,
      };
      next.activeView = 'POLICY';
      next.coverageResult = {
        procedure: procKey.replace(/_/g, ' ').toUpperCase(),
        hospital,
        covered: rule.covered && policy.networkHospitals.includes(hospital),
        copayPercent: rule.copayPercent,
        preAuthRequired: rule.preAuthRequired,
      };
      return next;
    }

    case 'COMPARE_NETWORK_OPTIONS': {
      const policy = getPolicyByPatientId(next.activePatientId);
      const procKey = (step.params.procedure || 'angioplasty').toLowerCase();
      const specialty = step.params.specialty || 'Cardiology';
      const rule = policy.coveredProcedures[procKey] || {
        covered: true,
        copayPercent: 10,
        preAuthRequired: true,
        baseEstimate: 50000,
      };

      const matrix: HospitalComparisonItem[] = policy.networkHospitals.map((hospital) => {
        const slot =
          MOCK_SLOTS.find(
            (s) =>
              s.hospital === hospital &&
              s.specialty.toLowerCase().includes(specialty.toLowerCase())
          ) ||
          MOCK_SLOTS.find((s) => s.hospital === hospital) ||
          MOCK_SLOTS[0];

        const oop = Math.round((rule.baseEstimate * rule.copayPercent) / 100) + slot.fee;
        return {
          hospital,
          procedure: procKey.replace(/_/g, ' ').toUpperCase(),
          covered: rule.covered,
          copayPercent: rule.copayPercent,
          preAuthRequired: rule.preAuthRequired,
          earliestDoctor: slot.doctor,
          earliestTime: slot.time,
          consultationFee: slot.fee,
          estimatedOutOfPocket: `₹${oop.toLocaleString('en-IN')}`,
          recommended: false,
        };
      });

      // Mark the lowest consultation fee / earliest option as recommended
      if (matrix.length > 0) {
        let bestIdx = 0;
        for (let i = 1; i < matrix.length; i++) {
          if (matrix[i].consultationFee < matrix[bestIdx].consultationFee) {
            bestIdx = i;
          }
        }
        matrix[bestIdx].recommended = true;
      }

      next.activeView = 'POLICY';
      next.comparisonMatrix = matrix;
      return next;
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
        MOCK_SLOTS.find((s) => s.specialty.toLowerCase().includes(specialty.toLowerCase())) ||
        MOCK_SLOTS[0];

      next.activeView = 'SLOTS';
      next.specialtyFilter = specialty;
      next.hospitalFilter = hospital;
      next.selectedSlotId = match.id;
      return next;
    }

    case 'STAGE_APPOINTMENT_BOOKING': {
      const slotId = next.selectedSlotId || MOCK_SLOTS[0].id;
      const slot = MOCK_SLOTS.find((s) => s.id === slotId) || MOCK_SLOTS[0];
      next.activeView = 'SLOTS';
      next.bookedAppointments = [
        ...next.bookedAppointments.filter(
          (a) => !(a.id === slot.id && a.patientId === next.activePatientId)
        ),
        {
          id: slot.id,
          patientId: next.activePatientId,
          doctor: slot.doctor,
          specialty: slot.specialty,
          hospital: slot.hospital,
          time: slot.time,
          fee: slot.fee,
          status: 'STAGED',
        },
      ];
      return next;
    }

    case 'COMMIT_APPOINTMENT_BOOKING': {
      const targetSlotId = next.selectedSlotId;
      next.activeView = 'SLOTS';
      next.bookedAppointments = next.bookedAppointments.map((a) => {
        if (
          a.patientId === next.activePatientId &&
          (a.status === 'STAGED' || a.id === targetSlotId)
        ) {
          const suffix = Math.floor(1000 + (a.id.charCodeAt(a.id.length - 1) * 73) % 9000);
          return {
            ...a,
            status: 'CONFIRMED',
            preAuthCode: a.preAuthCode || `PA-AEGIS-${suffix}`,
          };
        }
        return a;
      });
      return next;
    }

    case 'EXPORT_MEDICAL_RECORDS': {
      const patientRecords = MOCK_RECORDS.filter((r) => r.patientId === next.activePatientId);
      const scope = (step.params.scope || 'ALL_RECENT').toUpperCase();
      const filtered =
        scope === 'CARDIAC_ONLY'
          ? patientRecords.filter((r) => r.category === 'CARDIAC')
          : patientRecords;

      next.activeView = 'VAULT';
      next.exportedRecordIds = (filtered.length ? filtered : patientRecords).map((r) => r.id);
      next.exportMode = role === 'CAREGIVER_VIEWER' ? 'MASKED_SUMMARY' : 'FULL_PHI';
      return next;
    }

    default:
      return next;
  }
}

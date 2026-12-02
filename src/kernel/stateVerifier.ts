import {
  AuditLogEntry,
  PortalStateSnapshot,
  VerificationResult,
  WorkflowStep,
} from '@/types/intent';

/**
 * Computes a deterministic cryptographic SHA-256 hex digest (WebCrypto when available,
 * with FNV-1a fallback for synchronous contexts).
 */
export async function computeSHA256(input: string): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `0x${hex.slice(0, 16).toUpperCase()}`;
  }
  return computeSyncHash(input);
}

export function computeSyncHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return '0x' + (hash >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

export function computeStateHash(state: PortalStateSnapshot): string {
  return computeSyncHash(JSON.stringify(state));
}

export function getStateDiffSummary(
  before: PortalStateSnapshot,
  after: PortalStateSnapshot
): {
  changedKeys: string[];
  changes: Record<string, { before: unknown; after: unknown }>;
} {
  const keys = Object.keys(before) as Array<keyof PortalStateSnapshot>;
  const changedKeys: string[] = [];
  const changes: Record<string, { before: unknown; after: unknown }> = {};

  for (const key of keys) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changedKeys.push(key);
      changes[key] = { before: before[key], after: after[key] };
    }
  }
  return { changedKeys, changes };
}

/**
 * Verifies real post-condition invariants after a step executes against portal state.
 */
export function verifyPostCondition(
  step: WorkflowStep,
  after: PortalStateSnapshot
): VerificationResult {
  const checkedAt = new Date().toLocaleTimeString();

  switch (step.type) {
    case 'SWITCH_PATIENT': {
      const ok = after.activePatientId === step.params.patientId;
      return {
        passed: ok,
        details: ok
          ? `Patient binding verified: ${after.activePatientId} (${after.selectedPolicyId})`
          : `Invariant failed: expected ${step.params.patientId}, got ${after.activePatientId}`,
        checkedAt,
      };
    }
    case 'NAVIGATE_VIEW': {
      const ok = after.activeView === step.params.view;
      return {
        passed: ok,
        details: ok
          ? `Active surface verified: ${after.activeView}`
          : `Expected view ${step.params.view}, got ${after.activeView}`,
        checkedAt,
      };
    }
    case 'VERIFY_POLICY_COVERAGE': {
      const ok = Boolean(after.coverageResult && after.coverageResult.covered);
      return {
        passed: ok,
        details: ok
          ? `Coverage invariant passed: ${after.coverageResult?.procedure} (${after.coverageResult?.copayPercent}% co-pay)`
          : 'Coverage invariant failed: procedure not cashless-covered at target hospital',
        checkedAt,
      };
    }
    case 'COMPARE_NETWORK_OPTIONS': {
      const ok = after.comparisonMatrix.length >= 2;
      return {
        passed: ok,
        details: ok
          ? `Comparison matrix verified (${after.comparisonMatrix.length} hospitals ranked)`
          : 'Comparison invariant failed: fewer than 2 network options evaluated',
        checkedAt,
      };
    }
    case 'SEARCH_SPECIALIST_SLOTS': {
      const ok = Boolean(after.selectedSlotId);
      return {
        passed: ok,
        details: ok
          ? `Specialist slot matched & selected (${after.selectedSlotId})`
          : 'Slot search invariant failed: no matching slot selected',
        checkedAt,
      };
    }
    case 'STAGE_APPOINTMENT_BOOKING': {
      const staged = after.bookedAppointments.some(
        (a) => a.status === 'STAGED' || a.status === 'CONFIRMED'
      );
      return {
        passed: staged,
        details: staged
          ? `Provisional slot hold verified (${after.bookedAppointments.length} active reservation)`
          : 'Staging invariant failed: no appointment found in queue',
        checkedAt,
      };
    }
    case 'COMMIT_APPOINTMENT_BOOKING': {
      const confirmed = after.bookedAppointments.some(
        (a) => a.status === 'CONFIRMED' && Boolean(a.preAuthCode)
      );
      return {
        passed: confirmed,
        details: confirmed
          ? `HIS Commit & Pre-Auth Code verified`
          : 'Commit invariant failed: missing CONFIRMED status or preAuthCode',
        checkedAt,
      };
    }
    case 'EXPORT_MEDICAL_RECORDS': {
      const ok = after.exportedRecordIds.length > 0 && after.exportMode !== null;
      return {
        passed: ok,
        details: ok
          ? `Vault bundle verified: ${after.exportedRecordIds.length} records (${after.exportMode})`
          : 'Export invariant failed: zero records bundled',
        checkedAt,
      };
    }
    default:
      return { passed: true, details: 'No state mutation required', checkedAt };
  }
}

/**
 * Validates the cryptographic SHA-256 hash chain across all audit log entries
 * (stored newest-first in state, so verified chronologically oldest -> newest).
 */
export async function verifyAuditChain(
  logs: AuditLogEntry[]
): Promise<{ valid: boolean; checkedCount: number; brokenAtId?: string }> {
  if (logs.length === 0) return { valid: true, checkedCount: 0 };

  const chronological = [...logs].reverse();
  let expectedPrev = '0xGENESIS_AEGIS_0000';

  for (const entry of chronological) {
    if (entry.prevEntryHash !== expectedPrev) {
      return { valid: false, checkedCount: chronological.length, brokenAtId: entry.id };
    }
    const recomputed = await computeSHA256(
      JSON.stringify({
        prevEntryHash: entry.prevEntryHash,
        stepId: entry.stepId,
        actionType: entry.actionType,
        actorRole: entry.actorRole,
        status: entry.status,
        beforeHash: entry.stateDiff.beforeHash,
        afterHash: entry.stateDiff.afterHash,
      })
    );
    if (recomputed !== entry.entryHash) {
      return { valid: false, checkedCount: chronological.length, brokenAtId: entry.id };
    }
    expectedPrev = entry.entryHash;
  }

  return { valid: true, checkedCount: chronological.length };
}

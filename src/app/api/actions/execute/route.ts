import { NextResponse } from 'next/server';
import { z } from 'zod';
import { applyActionToPortalState } from '@/kernel/actionReducer';
import { CAPABILITY_GRAPH } from '@/kernel/capabilityRegistry';
import { verifyPostCondition } from '@/kernel/stateVerifier';
import { getOptionalSupabaseClient } from '@/lib/supabaseClient';
import { ActionType, PortalStateSnapshot, UserRole, WorkflowStep } from '@/types/intent';

const ExecuteActionRequestSchema = z.object({
  step: z.object({
    id: z.string(),
    order: z.number(),
    type: z.string(),
    label: z.string(),
    targetComponentId: z.string(),
    params: z.record(z.string(), z.string()),
    dependsOn: z.array(z.string()).default([]),
    requiresApproval: z.boolean(),
    allowedRoles: z.array(z.enum(['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'])),
    status: z.string(),
    estimatedManualClicks: z.number().default(1),
    postConditionAssertion: z.string().default(''),
  }),
  portalState: z.record(z.string(), z.unknown()),
  role: z.enum(['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER']),
  chaosMode: z.boolean().default(false),
});

export async function POST(req: Request) {
  const startedAt = Date.now();
  try {
    const body = await req.json();
    const parsed = ExecuteActionRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Invalid action execution payload',
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const step = parsed.data.step as unknown as WorkflowStep;
    const role = parsed.data.role as UserRole;
    const chaosMode = parsed.data.chaosMode;
    const portalState = parsed.data.portalState as unknown as PortalStateSnapshot;

    const spec = CAPABILITY_GRAPH[step.type as ActionType];
    if (!spec) {
      return NextResponse.json(
        { ok: false, error: `Unknown capability: ${step.type}` },
        { status: 400 }
      );
    }

    // 1. Server-side Zod Parameter Validation
    const paramValidation = spec.paramSchema.safeParse(step.params || {});
    if (!paramValidation.success) {
      return NextResponse.json(
        {
          ok: false,
          error: `Capability parameter schema mismatch for ${step.type}`,
        },
        { status: 422 }
      );
    }

    // 2. Server-side RBAC Enforcement
    if (!spec.allowedRoles.includes(role)) {
      return NextResponse.json(
        {
          ok: false,
          code: 'RBAC_DENIED',
          error: `Server RBAC Guard: Role '${role}' is not authorized to execute ${step.type}.`,
        },
        { status: 403 }
      );
    }

    // 3. Simulated Upstream HIS Fault Injection (for Saga Rollback & Auto-Recovery Demo)
    if (chaosMode && step.type === 'COMMIT_APPOINTMENT_BOOKING') {
      const currentHospital = portalState.hospitalFilter || 'Apollo Hospital Bannerghatta';
      const fallbackHospital = currentHospital.includes('Apollo')
        ? 'Manipal Hospital Old Airport Road'
        : 'Fortis Cunningham Road';

      return NextResponse.json(
        {
          ok: false,
          code: 'UPSTREAM_503',
          error: `503 Upstream Hospital HIS Timeout (${currentHospital}) — Saga compensation triggered.`,
          recoveryOptions: [
            {
              id: 'reroute',
              label: `Auto-Reroute to ${fallbackHospital.split(' ')[0]}`,
              description: `Re-compile shortest path via ${fallbackHospital} (in-network, cashless).`,
              action: 'REROUTE_HOSPITAL',
              targetHospital: fallbackHospital,
            },
            {
              id: 'retry',
              label: 'Disable Chaos & Retry Commit',
              description: 'Restore HIS connectivity and re-execute booking confirmation.',
              action: 'RETRY_WITHOUT_CHAOS',
            },
          ],
        },
        { status: 503 }
      );
    }

    // 4. Compute Next Verified Portal State
    const nextPortalState = applyActionToPortalState(step, portalState, role);
    const verification = verifyPostCondition(step, nextPortalState);

    if (!verification.passed) {
      return NextResponse.json(
        {
          ok: false,
          code: 'POST_CONDITION_FAILED',
          error: verification.details,
          verification,
        },
        { status: 422 }
      );
    }

    // 5. Optional Supabase Persistence (gracefully skipped if env vars are unset)
    let persistedTo = 'MEMORY_STATE';
    const supabase = getOptionalSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('intent_audit_events').insert({
          step_id: step.id,
          action_type: step.type,
          actor_role: role,
          patient_id: nextPortalState.activePatientId,
          verified: verification.passed,
          summary: verification.details,
        });
        persistedTo = 'SUPABASE_POSTGRES';
      } catch {
        persistedTo = 'MEMORY_STATE_FALLBACK';
      }
    }

    return NextResponse.json({
      ok: true,
      nextPortalState,
      verification,
      persistedTo,
      serverLatencyMs: Date.now() - startedAt,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Unexpected server execution error',
      },
      { status: 500 }
    );
  }
}

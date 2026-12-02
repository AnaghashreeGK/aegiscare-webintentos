import { GoogleGenAI, Type } from '@google/genai';
import { NextResponse } from 'next/server';
import { optimizeWorkflowDAG, RawCompiledStep } from '@/kernel/capabilityRegistry';
import { PortalStateSnapshot } from '@/types/intent';

export async function POST(req: Request) {
  const start = Date.now();
  let userPrompt = '';
  let currentPortal: PortalStateSnapshot | undefined;

  try {
    const body = await req.json();
    const prompt: unknown = body?.prompt;
    currentPortal = body?.currentPortal;

    if (!prompt || typeof prompt !== 'string') {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }
    userPrompt = prompt;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const fallbackRaw = buildFallbackRawSteps(prompt);
      const steps = optimizeWorkflowDAG(fallbackRaw, currentPortal, prompt);
      return NextResponse.json({
        steps,
        source: 'DETERMINISTIC_PLANNER',
        latencyMs: Date.now() - start,
      });
    }

    const ai = new GoogleGenAI({ apiKey });

    const stateContext = currentPortal
      ? `Current portal state: activePatientId=${currentPortal.activePatientId}, activeView=${currentPortal.activeView}, coverageResult=${JSON.stringify(currentPortal.coverageResult)}, selectedSlotId=${currentPortal.selectedSlotId}.`
      : '';

    const systemInstruction = `
You are the AegisCare WebIntentOS Capability-Graph Compiler.
Translate the user's healthcare/insurance goal into the SHORTEST VALID ordered list of atomic capabilities.
${stateContext}

Available capabilities (use EXACT type strings and param keys):
1. SWITCH_PATIENT: params { patientId: "PAT-RAMESH-68" | "PAT-ANANYA-34" }
   - Ramesh Rao = PAT-RAMESH-68 (Star Health Senior Care)
   - Ananya Sharma = PAT-ANANYA-34 (HDFC ERGO Family Floater)
2. NAVIGATE_VIEW: params { view: "POLICY" | "SLOTS" | "VAULT" | "AUDIT" }
3. VERIFY_POLICY_COVERAGE: params { procedure: "angioplasty" | "cardiology_consult" | "mri_scan" | "orthopedic_consult", hospital: "Apollo Hospital Bannerghatta" | "Manipal Hospital Old Airport Road" | "Fortis Cunningham Road" }
4. COMPARE_NETWORK_OPTIONS: params { procedure: "angioplasty" | "cardiology_consult" | "mri_scan" | "orthopedic_consult", specialty: "Cardiology" | "Orthopedics" | "General Medicine" | "Radiology & Diagnostics" }
   - Use when user wants to compare hospitals, coverage, costs, or options across Apollo, Manipal, and Fortis.
5. SEARCH_SPECIALIST_SLOTS: params { specialty: "Cardiology" | "General Medicine" | "Orthopedics" | "Radiology & Diagnostics", hospital: "Apollo Hospital Bannerghatta" | "Manipal Hospital Old Airport Road" | "Fortis Cunningham Road" }
6. STAGE_APPOINTMENT_BOOKING: params { priority: "URGENT" | "ROUTINE" }
7. COMMIT_APPOINTMENT_BOOKING: params { confirm: "true" }
8. EXPORT_MEDICAL_RECORDS: params { scope: "ALL_RECENT" | "CARDIAC_ONLY" }
9. REQUEST_CLARIFICATION: ONLY when severely ambiguous (e.g. "book a doctor" with no specialty/hospital/symptoms). Populate clarificationOptions with 2-3 clear paths.

Rules:
- Omit unnecessary NAVIGATE_VIEW calls if the capability itself already focuses that view.
- Always include STAGE_APPOINTMENT_BOOKING before COMMIT_APPOINTMENT_BOOKING.
- Do NOT guess clinical specialties when ambiguous; emit REQUEST_CLARIFICATION instead.
`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Compile this goal into the shortest valid WebIntentOS capability sequence: "${prompt}"`,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  type: { type: Type.STRING },
                  label: { type: Type.STRING },
                  patientId: { type: Type.STRING },
                  view: { type: Type.STRING },
                  procedure: { type: Type.STRING },
                  specialty: { type: Type.STRING },
                  hospital: { type: Type.STRING },
                  scope: { type: Type.STRING },
                  clarificationOptions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['type', 'label'],
              },
            },
          },
          required: ['steps'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{"steps":[]}');
    const rawSteps: RawCompiledStep[] = (parsed.steps || []).map((s: Record<string, unknown>) => {
      const params: Record<string, string> = {};
      if (typeof s.patientId === 'string' && s.patientId) params.patientId = s.patientId;
      if (typeof s.view === 'string' && s.view) params.view = s.view;
      if (typeof s.procedure === 'string' && s.procedure) params.procedure = s.procedure;
      if (typeof s.specialty === 'string' && s.specialty) params.specialty = s.specialty;
      if (typeof s.hospital === 'string' && s.hospital) params.hospital = s.hospital;
      if (typeof s.scope === 'string' && s.scope) params.scope = s.scope;
      if (s.type === 'STAGE_APPOINTMENT_BOOKING') params.priority = 'URGENT';
      if (s.type === 'COMMIT_APPOINTMENT_BOOKING') params.confirm = 'true';

      return {
        type: String(s.type || ''),
        label: String(s.label || s.type || 'Execute Capability'),
        params,
        clarificationOptions: Array.isArray(s.clarificationOptions)
          ? s.clarificationOptions.map(String)
          : [],
      };
    });

    const optimized = optimizeWorkflowDAG(
      rawSteps.length ? rawSteps : buildFallbackRawSteps(prompt),
      currentPortal,
      prompt
    );

    return NextResponse.json({
      steps: optimized.length
        ? optimized
        : optimizeWorkflowDAG(buildFallbackRawSteps(prompt), currentPortal, prompt),
      source: 'GEMINI_3.5_FLASH_COMPILER',
      latencyMs: Date.now() - start,
    });
  } catch (error) {
    console.error('Intent compilation error, using deterministic fallback:', error);
    return NextResponse.json({
      steps: optimizeWorkflowDAG(
        buildFallbackRawSteps(userPrompt || 'angioplasty book cardiology export'),
        currentPortal,
        userPrompt
      ),
      source: 'RESILIENT_FALLBACK',
      latencyMs: Date.now() - start,
    });
  }
}

function buildFallbackRawSteps(prompt: string): RawCompiledStep[] {
  const lower = prompt.toLowerCase();

  // 1. Ambiguous prompt detection
  if (
    lower.includes('ambiguous') ||
    ((lower.includes('doctor') || lower.includes('appointment')) &&
      !lower.includes('cardio') &&
      !lower.includes('chest') &&
      !lower.includes('angio') &&
      !lower.includes('mri') &&
      !lower.includes('ortho') &&
      !lower.includes('apollo') &&
      !lower.includes('manipal') &&
      !lower.includes('fortis') &&
      !lower.includes('compare'))
  ) {
    return [
      {
        type: 'REQUEST_CLARIFICATION',
        label: 'Clarify Clinical Specialty & Network Hospital',
        clarificationOptions: [
          'Cardiology Emergency — Apollo Hospital Bannerghatta (Dr. Arvind Kulkarni)',
          'Cardiology / MRI — Manipal Hospital Old Airport Road (Dr. Meera Nair)',
          'Cardiology Evening — Fortis Cunningham Road (Dr. Vikramaditya Sen)',
        ],
      },
    ];
  }

  const steps: RawCompiledStep[] = [];

  // 2. Patient switching if Ananya mentioned
  if (lower.includes('ananya') || lower.includes('hdfc')) {
    steps.push({
      type: 'SWITCH_PATIENT',
      label: 'Switch Clinical Context to Ananya Sharma (HDFC ERGO)',
      params: { patientId: 'PAT-ANANYA-34' },
    });
  }

  // 3. Compare hospitals intent
  if (lower.includes('compare') || lower.includes('three') || lower.includes('best hospital')) {
    const procedure = lower.includes('mri')
      ? 'mri_scan'
      : lower.includes('ortho')
      ? 'orthopedic_consult'
      : 'angioplasty';
    const specialty = lower.includes('ortho') ? 'Orthopedics' : 'Cardiology';

    steps.push({
      type: 'COMPARE_NETWORK_OPTIONS',
      label: `Compare Apollo, Manipal & Fortis for ${procedure.replace(/_/g, ' ').toUpperCase()}`,
      params: { procedure, specialty },
    });

    if (lower.includes('book') || lower.includes('slot')) {
      steps.push(
        {
          type: 'SEARCH_SPECIALIST_SLOTS',
          label: `Select Lowest-Cost Recommended ${specialty} Slot`,
          params: { specialty, hospital: 'Apollo Hospital Bannerghatta' },
        },
        {
          type: 'STAGE_APPOINTMENT_BOOKING',
          label: 'Stage Recommended Specialist Reservation',
          params: { priority: 'URGENT' },
        },
        {
          type: 'COMMIT_APPOINTMENT_BOOKING',
          label: 'Authorize & Confirm Booking + Pre-Auth',
          params: { confirm: 'true' },
        }
      );
    }
    return steps;
  }

  // 4. Standard / Multi-step clinical triage workflow
  const hospital = lower.includes('manipal')
    ? 'Manipal Hospital Old Airport Road'
    : lower.includes('fortis')
    ? 'Fortis Cunningham Road'
    : 'Apollo Hospital Bannerghatta';

  const procedure = lower.includes('mri')
    ? 'mri_scan'
    : lower.includes('ortho')
    ? 'orthopedic_consult'
    : 'angioplasty';

  const specialty = lower.includes('ortho')
    ? 'Orthopedics'
    : lower.includes('general')
    ? 'General Medicine'
    : 'Cardiology';

  if (lower.includes('cover') || lower.includes('policy') || lower.includes('verify') || lower.includes('angio') || lower.includes('mri')) {
    steps.push({
      type: 'VERIFY_POLICY_COVERAGE',
      label: `Verify Cashless Coverage (${procedure.toUpperCase()}) at ${hospital.split(' ')[0]}`,
      params: { procedure, hospital },
    });
  }

  if (lower.includes('export') || lower.includes('ecg') || lower.includes('record') || lower.includes('report') || lower.includes('vault')) {
    steps.push({
      type: 'EXPORT_MEDICAL_RECORDS',
      label: lower.includes('ecg') ? 'Bundle & Export Cardiac ECG Vault Records' : 'Bundle & Export Recent Clinical Records',
      params: { scope: lower.includes('ecg') ? 'CARDIAC_ONLY' : 'ALL_RECENT' },
    });
  }

  if (lower.includes('book') || lower.includes('slot') || lower.includes('doctor') || lower.includes('dr.') || steps.length === 0) {
    steps.push(
      {
        type: 'SEARCH_SPECIALIST_SLOTS',
        label: `Match Earliest ${specialty} Slot at ${hospital.split(' ')[0]}`,
        params: { specialty, hospital },
      },
      {
        type: 'STAGE_APPOINTMENT_BOOKING',
        label: `Stage Provisional Slot Hold (${hospital.split(' ')[0]})`,
        params: { priority: 'URGENT' },
      },
      {
        type: 'COMMIT_APPOINTMENT_BOOKING',
        label: 'Commit HIS Booking & Insurer Pre-Auth',
        params: { confirm: 'true' },
      }
    );
  }

  return steps;
}

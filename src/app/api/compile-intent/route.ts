import { GoogleGenAI, Type } from '@google/genai';
import { NextResponse } from 'next/server';
import { WorkflowStep } from '@/types/intent';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

export async function POST(req: Request) {
  const start = Date.now();
  try {
    const { prompt } = await req.json();
    if (!prompt || typeof prompt !== 'string') {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json({
        steps: buildFallbackWorkflow(prompt),
        source: 'DETERMINISTIC_FALLBACK',
        latencyMs: Date.now() - start,
      });
    }

    const systemInstruction = `
You are the AegisCare WebIntentOS Kernel Compiler.
Translate the user's healthcare/insurance goal into an ordered array of atomic executable UI/API steps.
Available action types:
- NAVIGATE_VIEW: params { view: "POLICY" | "SLOTS" | "VAULT" | "AUDIT" }, targetComponentId: "nav-tabs"
- VERIFY_POLICY_COVERAGE: params { procedure: "angioplasty" | "cardiology_consult" | "mri_scan", hospital: "Apollo Hospital Bannerghatta" | "Manipal Hospital Old Airport Road" }, targetComponentId: "policy-checker-card"
- SEARCH_SPECIALIST_SLOTS: params { specialty: "Cardiology" | "General Medicine", hospital: "Apollo Hospital Bannerghatta" | "Manipal Hospital Old Airport Road" }, targetComponentId: "slots-filter-bar"
- STAGE_APPOINTMENT_BOOKING: params { priority: "URGENT" | "ROUTINE" }, targetComponentId: "slot-booking-card"
- COMMIT_APPOINTMENT_BOOKING: params { confirm: "true" }, targetComponentId: "slot-booking-card", requiresApproval: true
- EXPORT_MEDICAL_RECORDS: params { scope: "ALL_RECENT" }, targetComponentId: "vault-export-panel", requiresApproval: true
- REQUEST_CLARIFICATION: use ONLY if the user's request is severely ambiguous (e.g., "book a doctor" with no specialty or symptoms), targetComponentId: "intent-bar"

Rules:
1. Only PRIMARY_GUARDIAN and EMERGENCY_RESPONDER can execute COMMIT_APPOINTMENT_BOOKING or EXPORT_MEDICAL_RECORDS. All 3 roles (including CAREGIVER_VIEWER) can execute read/search/stage actions.
2. Mark requiresApproval=true ONLY for COMMIT_APPOINTMENT_BOOKING and EXPORT_MEDICAL_RECORDS.
3. For REQUEST_CLARIFICATION, populate clarificationOptions with 2-3 specific choices.
`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Compile this user goal into executable WebIntentOS steps: "${prompt}"`,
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
                  targetComponentId: { type: Type.STRING },
                  procedureOrSpecialty: { type: Type.STRING },
                  hospital: { type: Type.STRING },
                  requiresApproval: { type: Type.BOOLEAN },
                  allowViewerRole: { type: Type.BOOLEAN },
                  clarificationOptions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['type', 'label', 'targetComponentId', 'requiresApproval', 'allowViewerRole'],
              },
            },
          },
          required: ['steps'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{"steps":[]}');
    const formattedSteps: WorkflowStep[] = (parsed.steps || []).map((s: any, idx: number) => {
      const params: Record<string, string> = {};
      if (s.type === 'VERIFY_POLICY_COVERAGE') {
        params.procedure = s.procedureOrSpecialty || 'angioplasty';
        params.hospital = s.hospital || 'Apollo Hospital Bannerghatta';
      } else if (s.type === 'SEARCH_SPECIALIST_SLOTS') {
        params.specialty = s.procedureOrSpecialty || 'Cardiology';
        params.hospital = s.hospital || 'Apollo Hospital Bannerghatta';
      } else if (s.procedureOrSpecialty) {
        params.value = s.procedureOrSpecialty;
      }

      return {
        id: `STEP-${idx + 1}`,
        order: idx + 1,
        type: s.type,
        label: s.label,
        targetComponentId: s.targetComponentId,
        params,
        requiresApproval: Boolean(s.requiresApproval),
        allowedRoles: s.allowViewerRole
          ? ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER']
          : ['PRIMARY_GUARDIAN', 'EMERGENCY_RESPONDER'],
        status: 'PENDING',
        clarificationOptions: s.clarificationOptions || [],
      };
    });

    return NextResponse.json({
      steps: formattedSteps.length ? formattedSteps : buildFallbackWorkflow(prompt),
      source: 'GEMINI_2.5_FLASH_COMPILER',
      latencyMs: Date.now() - start,
    });
  } catch (error) {
    console.error('Intent compilation error, using deterministic fallback:', error);
    return NextResponse.json({
      steps: buildFallbackWorkflow('angioplasty cardiology export'),
      source: 'RESILIENT_FALLBACK',
      latencyMs: Date.now() - start,
    });
  }
}

function buildFallbackWorkflow(prompt: string): WorkflowStep[] {
  const lower = prompt.toLowerCase();
  if (
    lower.includes('ambiguous') ||
    (lower.includes('doctor') &&
      !lower.includes('cardio') &&
      !lower.includes('chest') &&
      !lower.includes('angio') &&
      !lower.includes('mri') &&
      !lower.includes('manipal'))
  ) {
    return [
      {
        id: 'STEP-1',
        order: 1,
        type: 'REQUEST_CLARIFICATION',
        label: 'Clarify Clinical Specialty & Hospital Network',
        targetComponentId: 'intent-bar',
        params: {},
        requiresApproval: false,
        allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
        status: 'PENDING',
        clarificationOptions: [
          'Cardiology Emergency — Apollo Hospital Bannerghatta',
          'Cardiology Consult — Manipal Hospital Old Airport Road',
        ],
      },
    ];
  }

  const isManipal = lower.includes('manipal') || lower.includes('mri');
  const hospital = isManipal ? 'Manipal Hospital Old Airport Road' : 'Apollo Hospital Bannerghatta';
  const procedure = lower.includes('mri') ? 'mri_scan' : 'angioplasty';
  const doctorLabel = isManipal ? 'Stage Dr. Meera Nair (11:15 AM)' : 'Stage Dr. Arvind Kulkarni (09:30 AM)';

  return [
    {
      id: 'STEP-1',
      order: 1,
      type: 'VERIFY_POLICY_COVERAGE',
      label: `Verify Star Health Coverage (${procedure.toUpperCase()}) at ${hospital.split(' ')[0]}`,
      targetComponentId: 'policy-checker-card',
      params: { procedure, hospital },
      requiresApproval: false,
      allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
      status: 'PENDING',
    },
    {
      id: 'STEP-2',
      order: 2,
      type: 'SEARCH_SPECIALIST_SLOTS',
      label: `Filter Earliest Cardiology Slot at ${hospital.split(' ')[0]}`,
      targetComponentId: 'slots-filter-bar',
      params: { specialty: 'Cardiology', hospital },
      requiresApproval: false,
      allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
      status: 'PENDING',
    },
    {
      id: 'STEP-3',
      order: 3,
      type: 'STAGE_APPOINTMENT_BOOKING',
      label: doctorLabel,
      targetComponentId: 'slot-booking-card',
      params: { priority: 'URGENT' },
      requiresApproval: false,
      allowedRoles: ['PRIMARY_GUARDIAN', 'CAREGIVER_VIEWER', 'EMERGENCY_RESPONDER'],
      status: 'PENDING',
    },
    {
      id: 'STEP-4',
      order: 4,
      type: 'COMMIT_APPOINTMENT_BOOKING',
      label: 'Confirm Clinical Slot & Pre-Auth Hold',
      targetComponentId: 'slot-booking-card',
      params: { confirm: 'true' },
      requiresApproval: true,
      allowedRoles: ['PRIMARY_GUARDIAN', 'EMERGENCY_RESPONDER'],
      status: 'PENDING',
    },
    {
      id: 'STEP-5',
      order: 5,
      type: 'EXPORT_MEDICAL_RECORDS',
      label: 'Bundle & Export Recent ECG + Lipid Vault PDFs',
      targetComponentId: 'vault-export-panel',
      params: { scope: 'ALL_RECENT' },
      requiresApproval: true,
      allowedRoles: ['PRIMARY_GUARDIAN', 'EMERGENCY_RESPONDER'],
      status: 'PENDING',
    },
  ];
}

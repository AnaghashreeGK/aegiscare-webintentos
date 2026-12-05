# AegisCare WebIntentOS (`SNH-WD-05`)
**Live Demo:** https://aegiscare-webintentos.vercel.app

**Intent-Native Clinical & Insurance Operating Layer** built for **SNH 26 | SpectoV National Hackathon (Track 03: Web Development)**.

Instead of forcing users to learn a multi-page UI hierarchy (*click tab -> filter -> select -> confirm -> switch tab -> export*), **AegisCare WebIntentOS** compiles natural-language goals into the **shortest valid Capability-Graph DAG**, enforces server-side RBAC + human-in-the-loop PIN authorization, mutates actual application state via Zod-validated API routes, verifies post-condition invariants, automatically compensates faults via Saga rollback, and seals every state transition in a tamper-evident **SHA-256 hash-chained audit ledger**.

---

## Key Capabilities Mapped to `SNH-WD-05`

1. **Intent Interpretation & Shortest-Path DAG Compilation** (`/api/compile-intent`, `src/kernel/capabilityRegistry.ts`)
   - Powered by Google Gemini 3.5 Flash Lite (`@google/genai`) with strict structured JSON schema + deterministic planner fallback.
   - **State-Aware Pruning:** Skips redundant steps whose preconditions are already satisfied in the live portal state.
   - **True Branching DAG:** Parallel read/comparison capabilities branch horizontally and converge before write/commit steps (`@xyflow/react`).
2. **Real Application State Manipulation (Not a Chatbot Overlay)**
   - Every capability maps to a typed state reducer (`src/kernel/actionReducer.ts`) executed server-side at `/api/actions/execute` with Zod schema validation (`zod`).
   - Controls the exact same Zustand portal state (`src/store/useIntentStore.ts`) used by manual portal controls (`ClinicalPortal.tsx`).
3. **RBAC Permission Firewall & Guardian PIN Gate**
   - Supports 3 live roles: `PRIMARY_GUARDIAN`, `CAREGIVER_VIEWER`, and `EMERGENCY_RESPONDER`.
   - Server `/api/actions/execute` returns `403` for unauthorized write/PHI actions; high-stakes commits (`COMMIT_APPOINTMENT_BOOKING`, `EXPORT_MEDICAL_RECORDS`) require Guardian PIN (`1234`).
   - `CAREGIVER_VIEWER` automatically receives PHI-masked exports (`MASKED_SUMMARY`).
4. **Post-Condition Verification, Chaos Fault Injection & Saga Recovery**
   - `verifyPostCondition` (`src/kernel/stateVerifier.ts`) validates actual state invariants after every step.
   - Toggling **Chaos: ON** simulates a `503 Upstream Hospital HIS Timeout` on booking commit, automatically triggers **Saga Compensation Rollback** of the earlier provisional slot hold, and presents 1-click **Auto-Reroute to Alternate Network Hospital** or **Retry** recovery options.
5. **SHA-256 Hash-Chained Audit Ledger & Time-Travel Rollback**
   - Every executed step and rollback links `prevEntryHash -> entryHash` via WebCrypto SHA-256, verifiable in the **4. Ledger** tab (`Verify SHA-256 Chain`) and exportable as JSON.
6. **Out-of-the-Box Differentiators**
   - **Dry-Run Pre-Flight Mode:** Preview exact `Before -> After` state diffs & RBAC checks before committing mutations.
   - **Compiled Zero-LLM Macros:** Pin any verified workflow as a reusable deterministic macro (`0ms` LLM overhead).
   - **3-Hospital Network Comparison Matrix:** Side-by-side cashless coverage, co-pay, earliest specialist, and out-of-pocket cost comparison.

---

## Tech Stack & AI/Third-Party Disclosure

* **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4
* **AI Model & SDK:** Google Gemini 3.5 Flash Lite via `@google/genai` (with deterministic fallback planner)
* **Workflow Visualization:** `@xyflow/react`
* **State & Validation:** `zustand`, `zod`
* **Optional Database Persistence:** `@supabase/supabase-js` (gracefully falls back to stateful execution when Supabase env vars are omitted)

---

## Local Setup

```bash
npm install
cp .env.example .env.local
# Add your GEMINI_API_KEY in .env.local
npm run dev
```

Open `http://localhost:3000`.

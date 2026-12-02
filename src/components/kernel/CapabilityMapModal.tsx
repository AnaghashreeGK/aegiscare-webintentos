'use client';

import React, { useMemo } from 'react';
import { Background, Edge, Node, ReactFlow } from '@xyflow/react';
import { X, Cpu, ShieldCheck, Network } from 'lucide-react';
import { CAPABILITY_GRAPH } from '@/kernel/capabilityRegistry';
import { ActionType } from '@/types/intent';

interface CapabilityMapModalProps {
  open: boolean;
  onClose: () => void;
  activeWorkflowTypes: ActionType[];
}

export function CapabilityMapModal({
  open,
  onClose,
  activeWorkflowTypes,
}: CapabilityMapModalProps) {
  const { nodes, edges } = useMemo(() => {
    const positions: Record<ActionType, { x: number; y: number }> = {
      SWITCH_PATIENT: { x: 240, y: 15 },
      NAVIGATE_VIEW: { x: 20, y: 15 },
      VERIFY_POLICY_COVERAGE: { x: 20, y: 120 },
      COMPARE_NETWORK_OPTIONS: { x: 240, y: 120 },
      SEARCH_SPECIALIST_SLOTS: { x: 460, y: 120 },
      EXPORT_MEDICAL_RECORDS: { x: 680, y: 120 },
      STAGE_APPOINTMENT_BOOKING: { x: 240, y: 240 },
      COMMIT_APPOINTMENT_BOOKING: { x: 240, y: 345 },
      REQUEST_CLARIFICATION: { x: 540, y: 345 },
    };

    const specs = Object.values(CAPABILITY_GRAPH);
    const rfNodes: Node[] = specs.map((spec) => {
      const inPath = activeWorkflowTypes.includes(spec.type);
      return {
        id: spec.type,
        position: positions[spec.type] || { x: 0, y: 0 },
        data: {
          label: (
            <div className="text-left">
              <div className="text-[9px] font-mono uppercase opacity-75">
                {spec.requiresApproval ? '🔒 PIN Gate' : '⚡ Auto'} • ~{spec.estimatedManualClicks} clicks
              </div>
              <div className="text-[11px] font-bold leading-tight mt-0.5">{spec.title}</div>
            </div>
          ),
        },
        style: {
          background: inPath ? '#164e63' : '#0f172a',
          color: '#f8fafc',
          border: `2px solid ${inPath ? '#22d3ee' : '#334155'}`,
          borderRadius: '10px',
          padding: '8px 10px',
          width: 195,
        },
      };
    });

    const rfEdges: Edge[] = [];
    specs.forEach((spec) => {
      spec.dependsOnTypes.forEach((dep) => {
        const active =
          activeWorkflowTypes.includes(spec.type) && activeWorkflowTypes.includes(dep);
        rfEdges.push({
          id: `cap-${dep}-${spec.type}`,
          source: dep,
          target: spec.type,
          animated: active,
          style: { stroke: active ? '#22d3ee' : '#475569', strokeWidth: active ? 2 : 1 },
        });
      });
    });

    return { nodes: rfNodes, edges: rfEdges };
  }, [activeWorkflowTypes]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Network className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-sm font-bold text-white">
                WebIntentOS Capability Graph & AI Architecture Disclosure
              </h2>
              <p className="text-[11px] text-slate-400">
                Highlighted cyan nodes show the active shortest-path DAG compiled over the portal&apos;s typed capabilities.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="h-80 shrink-0 bg-slate-950 border-b border-slate-800">
          <ReactFlow nodes={nodes} edges={edges} fitView>
            <Background color="#1e293b" gap={16} />
          </ReactFlow>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs overflow-y-auto">
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-cyan-300">
              <Cpu className="w-4 h-4" /> AI & Compiler Stack (SNH 26 Disclosure)
            </div>
            <p className="text-slate-400 leading-relaxed">
              • <strong>Intent Compiler:</strong> Google Gemini 3.5 Flash Lite (<code>@google/genai</code>) with strict JSON schema output + deterministic planner fallback.<br />
              • <strong>DAG & Validation:</strong> Zod schema validation, state-aware shortest-path pruning, and topological dependency layout via <code>@xyflow/react</code>.<br />
              • <strong>Persistence:</strong> Next.js 16 App Router API (<code>/api/actions/execute</code>) + optional Supabase PostgreSQL audit logging.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
              <ShieldCheck className="w-4 h-4" /> Safety, RBAC & Saga Guarantees
            </div>
            <p className="text-slate-400 leading-relaxed">
              • <strong>Not a Chatbot:</strong> Every intent compiles to typed state mutations verified by post-condition invariants.<br />
              • <strong>Server RBAC & PIN Gate:</strong> Viewer roles are blocked at API level; high-stakes commits require Guardian PIN.<br />
              • <strong>Fault Recovery:</strong> Simulated 503 timeouts trigger automatic Saga rollback + hospital rerouting, sealed in a SHA-256 hash chain.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

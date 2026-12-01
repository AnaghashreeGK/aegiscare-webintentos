'use client';

import React, { useMemo, useState } from 'react';
import { ReactFlow, Background, Controls, Node, Edge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Play,
  RotateCcw,
  Mic,
  Zap,
  Lock,
  HelpCircle,
  Download,
  Terminal,
} from 'lucide-react';
import { useIntentStore } from '@/store/useIntentStore';
import { executeWorkflowFrom } from '@/engine/workflowExecutor';
import { UserRole } from '@/types/intent';

const PRESET_INTENTS = [
  {
    label: '🚨 Apollo Angioplasty + ECG',
    prompt: 'Check if Star Health covers angioplasty at Apollo Bannerghatta, book earliest cardiology slot, and export recent ECG reports.',
  },
  {
    label: '🏥 Manipal MRI + Cardiology',
    prompt: 'Verify MRI scan coverage at Manipal Hospital Old Airport Road and book Dr. Meera Nair.',
  },
  {
    label: '❓ Ambiguous Intent',
    prompt: 'Book a doctor for my father.',
  },
];

export function IntentKernelPanel() {
  const [prompt, setPrompt] = useState(PRESET_INTENTS[0].prompt);
  const [pinInput, setPinInput] = useState('');
  const [listening, setListening] = useState(false);

  const {
    role,
    setRole,
    chaosMode,
    toggleChaosMode,
    workflow,
    setWorkflow,
    auditLogs,
    isExecuting,
    pendingApprovalStepId,
    setPendingApprovalStepId,
    pendingClarificationStepId,
    setPendingClarificationStepId,
    selectedInspectStepId,
    setSelectedInspectStepId,
    compilerTelemetry,
    setCompilerTelemetry,
    rollbackToStep,
    resetAll,
  } = useIntentStore();

  const handleCompileAndRun = async (overridePrompt?: string, forceReset = false) => {
    const activePrompt = overridePrompt ?? prompt;
    if (!activePrompt.trim()) return;
    if (isExecuting && !forceReset) return;

    if (forceReset) {
      resetAll();
    }

    const res = await fetch('/api/compile-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: activePrompt }),
    });
    const data = await res.json();
    if (data.steps) {
      setCompilerTelemetry({
        source: data.source || 'COMPILER',
        latencyMs: data.latencyMs || 0,
        prompt: activePrompt,
      });
      setWorkflow(data.steps);
      await executeWorkflowFrom(0);
    }
  };

  const handleVoiceInput = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('SpeechRecognition is supported in Chrome/Edge. Use preset buttons or type an intent!');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    setListening(true);
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setPrompt(transcript);
      setListening(false);
      handleCompileAndRun(transcript, true);
    };
    recognition.onerror = () => setListening(false);
    recognition.start();
  };

  const handleApproveStep = async () => {
    if (!pendingApprovalStepId) return;
    if (pinInput !== '1234') {
      alert('Invalid Guardian PIN! Use demo PIN: 1234');
      return;
    }
    const stepId = pendingApprovalStepId;
    const idx = workflow.findIndex((s) => s.id === stepId);
    setPendingApprovalStepId(null);
    setPinInput('');
    if (idx !== -1) {
      await executeWorkflowFrom(idx, stepId);
    }
  };

  const handleClarificationSelect = async (option: string) => {
    setPendingClarificationStepId(null);
    const refined = `Check cardiology coverage and book ${option}`;
    setPrompt(refined);
    await handleCompileAndRun(refined, true);
  };

  const handleExportAuditJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      kernel: 'AegisCare WebIntentOS v1.0',
      activeRole: role,
      compilerTelemetry,
      workflow,
      auditLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegiscare-audit-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const { nodes, edges } = useMemo(() => {
    const statusColors: Record<string, string> = {
      PENDING: '#334155',
      RUNNING: '#06b6d4',
      AWAITING_APPROVAL: '#f59e0b',
      AWAITING_CLARIFICATION: '#a855f7',
      VERIFIED: '#10b981',
      BLOCKED_PERMISSION: '#ef4444',
      FAILED: '#ef4444',
      ROLLED_BACK: '#64748b',
    };

    const rfNodes: Node[] = workflow.map((step, i) => ({
      id: step.id,
      position: { x: 35, y: i * 92 + 12 },
      data: {
        label: (
          <div className="text-left">
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
              {step.id} • {step.status}
            </div>
            <div className="text-xs font-semibold truncate max-w-[240px]">{step.label}</div>
          </div>
        ),
      },
      style: {
        background: selectedInspectStepId === step.id ? '#164e63' : '#0f172a',
        color: '#f8fafc',
        border: `2px solid ${statusColors[step.status] || '#334155'}`,
        borderRadius: '12px',
        padding: '8px 12px',
        width: 275,
        cursor: 'pointer',
      },
    }));

    const rfEdges: Edge[] = workflow.slice(1).map((step, i) => ({
      id: `e-${workflow[i].id}-${step.id}`,
      source: workflow[i].id,
      target: step.id,
      animated: step.status === 'RUNNING' || workflow[i].status === 'VERIFIED',
      style: { stroke: '#22d3ee' },
    }));

    return { nodes: rfNodes, edges: rfEdges };
  }, [workflow, selectedInspectStepId]);

  const clarificationStep = workflow.find((s) => s.id === pendingClarificationStepId);
  const inspectedStep = workflow.find((s) => s.id === selectedInspectStepId);

  return (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100 p-4 overflow-y-auto space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">WebIntentOS Kernel</span>
          {compilerTelemetry && (
            <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 font-mono">
              {compilerTelemetry.source.replace('_COMPILER', '')} • {compilerTelemetry.latencyMs}ms
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-medium text-slate-200"
          >
            <option value="PRIMARY_GUARDIAN">Role: Primary Guardian</option>
            <option value="CAREGIVER_VIEWER">Role: Caregiver Viewer</option>
            <option value="EMERGENCY_RESPONDER">Role: Emergency Responder</option>
          </select>
          <button
            onClick={toggleChaosMode}
            className={`px-2 py-1 rounded-lg text-xs font-semibold border transition ${
              chaosMode
                ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                : 'bg-slate-950 border-slate-700 text-slate-400'
            }`}
            title="Simulate 503 API Failure on Commit"
          >
            <Zap className="w-3.5 h-3.5 inline mr-1" />
            Chaos: {chaosMode ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <div id="intent-bar" className="space-y-2">
        <div className="flex gap-1.5 flex-wrap">
          {PRESET_INTENTS.map((p) => (
            <button
              key={p.label}
              onClick={() => {
                setPrompt(p.prompt);
                handleCompileAndRun(p.prompt, true);
              }}
              className="text-[11px] px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
            >
              {p.label}
            </button>
          ))}
          <button
            onClick={resetAll}
            className="text-[11px] px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 ml-auto"
          >
            Reset
          </button>
        </div>

        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe your goal (e.g. Check coverage, book cardiologist, export ECG)..."
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            onClick={handleVoiceInput}
            className={`p-2 rounded-xl border ${
              listening ? 'bg-rose-500 text-white border-rose-400 animate-pulse' : 'bg-slate-800 border-slate-700 text-slate-300'
            }`}
            title="Speak Intent"
          >
            <Mic className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleCompileAndRun(undefined, true)}
            className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" /> Execute
          </button>
        </div>
      </div>

      {pendingApprovalStepId && (
        <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/60 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
            <Lock className="w-4 h-4" /> High-Stakes Action Intercepted ({pendingApprovalStepId})
          </div>
          <p className="text-[11px] text-slate-300">
            Enter Guardian PIN (<strong>1234</strong>) to authorize clinical booking & PHI export:
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="PIN: 1234"
              className="w-28 bg-slate-950 border border-amber-500/50 rounded-lg px-2.5 py-1 text-xs"
            />
            <button
              onClick={handleApproveStep}
              className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
            >
              Authorize & Continue
            </button>
          </div>
        </div>
      )}

      {clarificationStep && (
        <div className="p-3 rounded-xl bg-purple-950/50 border border-purple-500/60 space-y-2">
          <div className="flex items-center gap-2 text-purple-300 text-xs font-bold">
            <HelpCircle className="w-4 h-4" /> Intent Ambiguity Detected — Select Workflow Path
          </div>
          <div className="flex flex-col gap-1.5">
            {clarificationStep.clarificationOptions?.map((opt) => (
              <button
                key={opt}
                onClick={() => handleClarificationSelect(opt)}
                className="text-left text-xs px-3 py-2 rounded-lg bg-slate-950 hover:bg-purple-900/40 border border-purple-500/40 text-slate-200"
              >
                → {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="h-56 rounded-xl bg-slate-950 border border-slate-800 overflow-hidden relative">
        {nodes.length > 0 ? (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodeClick={(_, node) => setSelectedInspectStepId(node.id)}
            fitView
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#1e293b" gap={16} />
            <Controls showInteractive={false} />
          </ReactFlow>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-slate-500">
            Compiled DAG Execution Graph will render here
          </div>
        )}
      </div>

      {/* Node Payload & Schema Inspector */}
      {inspectedStep && (
        <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono space-y-1">
          <div className="flex items-center justify-between text-cyan-400">
            <span className="flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5" /> Node Inspector: {inspectedStep.id} ({inspectedStep.type})
            </span>
            <span className="text-slate-400">Target: #{inspectedStep.targetComponentId}</span>
          </div>
          <div className="text-slate-300 overflow-x-auto">
            params: {JSON.stringify(inspectedStep.params)} | approval: {String(inspectedStep.requiresApproval)}
          </div>
        </div>
      )}

      {workflow.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Step Verification & Time-Travel Rollback</div>
          {workflow.map((s) => (
            <div key={s.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="truncate pr-2">
                <span className="font-mono text-cyan-400 mr-1.5">{s.id}</span>
                <span className="text-slate-300">{s.label}</span>
                {s.errorMessage && <p className="text-[10px] text-rose-400 mt-0.5">{s.errorMessage}</p>}
              </div>
              {s.status === 'VERIFIED' && (
                <button
                  onClick={() => rollbackToStep(s.id)}
                  className="shrink-0 flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-rose-950 text-[10px] text-slate-300 hover:text-rose-300 border border-slate-700"
                  title="Rewind portal state to before this step"
                >
                  <RotateCcw className="w-3 h-3" /> Rollback
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">
            Cryptographic State Audit Trail ({auditLogs.length})
          </span>
          {auditLogs.length > 0 && (
            <button
              onClick={handleExportAuditJson}
              className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
            >
              <Download className="w-3 h-3" /> Export Audit JSON
            </button>
          )}
        </div>
        <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
          {auditLogs.map((log) => (
            <div key={log.id} className="p-2 rounded-lg bg-slate-950/90 border border-slate-800 text-[11px]">
              <div className="flex justify-between text-slate-400">
                <span className="font-mono text-cyan-400">{log.actionType}</span>
                <span>{log.timestamp} • {log.actorRole}</span>
              </div>
              <p className="text-slate-200 mt-0.5">{log.summary}</p>
              <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                State Hash: {log.stateDiff.beforeHash} → {log.stateDiff.afterHash}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

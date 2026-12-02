'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Network,
  BookmarkPlus,
  Sparkles,
  Eye,
  AlertTriangle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { CapabilityMapModal } from '@/components/kernel/CapabilityMapModal';
import {
  computeDryRunPreview,
  executeRecoveryOption,
  executeWorkflowFrom,
  runCompiledMacro,
} from '@/engine/workflowExecutor';
import { useIntentStore } from '@/store/useIntentStore';
import { UserRole, WorkflowStep } from '@/types/intent';

const PRESET_INTENTS = [
  {
    label: '🚨 Apollo Angioplasty + ECG',
    prompt:
      'Check if Star Health covers angioplasty at Apollo Bannerghatta, book earliest cardiology slot, and export recent ECG reports.',
  },
  {
    label: '⚖️ Compare 3 Hospitals',
    prompt:
      'Compare Apollo, Manipal, and Fortis for angioplasty and book the lowest-cost cardiology slot.',
  },
  {
    label: '👩 Switch Ananya + MRI',
    prompt:
      'Switch to Ananya Sharma, verify MRI scan coverage at Manipal Hospital Old Airport Road, and book Cardiology.',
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
  const [showCapMap, setShowCapMap] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const {
    role,
    setRole,
    chaosMode,
    toggleChaosMode,
    dryRunMode,
    toggleDryRunMode,
    workflow,
    setWorkflow,
    dryRunPreview,
    setDryRunPreview,
    recoverySuggestion,
    compiledMacros,
    saveMacro,
    deleteMacro,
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

  // Cmd+K / Ctrl+K focuses the Intent Bar like a true OS command surface
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const compileAndRun = async (overridePrompt?: string, forceDryRunOverride?: boolean) => {
    const activePrompt = overridePrompt ?? prompt;
    if (!activePrompt.trim()) return;
    if (isExecuting) return;

    const currentPortal = useIntentStore.getState().portal;
    const res = await fetch('/api/compile-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: activePrompt, currentPortal }),
    });
    const data = await res.json();
    if (data.steps) {
      const steps: WorkflowStep[] = data.steps;
      const totalClicks = steps.reduce((acc, s) => acc + (s.estimatedManualClicks || 2), 0);
      const skipped = steps.filter((s) => s.status === 'SKIPPED_OPTIMIZED').length;

      setCompilerTelemetry({
        source: data.source || 'COMPILER',
        latencyMs: data.latencyMs || 0,
        prompt: activePrompt,
        clicksSaved: totalClicks,
        optimizedSkipped: skipped,
      });
      setWorkflow(steps);

      const useDryRun = forceDryRunOverride !== undefined ? forceDryRunOverride : dryRunMode;
      if (useDryRun) {
        setDryRunPreview(computeDryRunPreview(steps, currentPortal, role));
      } else {
        await executeWorkflowFrom(0);
      }
    }
  };

  const handleRunMacro = async (macroId: string) => {
    const macro = compiledMacros.find((m) => m.id === macroId);
    if (!macro || isExecuting) return;
    setPrompt(macro.prompt);
    await runCompiledMacro(macroId);
  };

  const handleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        start: () => void;
      };
    };
    const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('SpeechRecognition is supported in Chrome/Edge. Use preset buttons or type an intent!');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setPrompt(transcript);
      setListening(false);
      compileAndRun(transcript);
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
    const refined = `Verify cardiology coverage and book ${option}`;
    setPrompt(refined);
    await compileAndRun(refined, false);
  };

  const handlePinMacro = () => {
    if (!workflow.length) return;
    const firstVerified = workflow.every(
      (s) => s.status === 'VERIFIED' || s.status === 'SKIPPED_OPTIMIZED'
    );
    if (!firstVerified) return;
    const shortName = prompt.length > 32 ? prompt.slice(0, 29) + '...' : prompt;
    saveMacro(shortName, prompt, workflow);
  };

  const handleExportAuditJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      kernel: 'AegisCare WebIntentOS v2.0',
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

  // True topological branching layout for React Flow DAG
  const { nodes, edges } = useMemo(() => {
    const statusColors: Record<string, string> = {
      PENDING: '#334155',
      RUNNING: '#06b6d4',
      AWAITING_APPROVAL: '#f59e0b',
      AWAITING_CLARIFICATION: '#a855f7',
      VERIFIED: '#10b981',
      SKIPPED_OPTIMIZED: '#0ea5e9',
      BLOCKED_PERMISSION: '#ef4444',
      FAILED: '#ef4444',
      ROLLED_BACK: '#64748b',
    };

    const depthMap = new Map<string, number>();
    const getDepth = (step: WorkflowStep): number => {
      if (depthMap.has(step.id)) return depthMap.get(step.id)!;
      if (!step.dependsOn || step.dependsOn.length === 0) {
        depthMap.set(step.id, 0);
        return 0;
      }
      const parentDepths = step.dependsOn.map((pid) => {
        const p = workflow.find((w) => w.id === pid);
        return p ? getDepth(p) + 1 : 0;
      });
      const d = Math.max(0, ...parentDepths);
      depthMap.set(step.id, d);
      return d;
    };

    const layerBuckets = new Map<number, WorkflowStep[]>();
    workflow.forEach((s) => {
      const d = getDepth(s);
      const arr = layerBuckets.get(d) || [];
      arr.push(s);
      layerBuckets.set(d, arr);
    });

    const rfNodes: Node[] = [];
    Array.from(layerBuckets.entries()).forEach(([depth, layerSteps]) => {
      layerSteps.forEach((step, colIdx) => {
        const xOffset = colIdx * 235;
        rfNodes.push({
          id: step.id,
          position: { x: 15 + xOffset, y: depth * 96 + 12 },
          data: {
            label: (
              <div className="text-left">
                <div className="text-[9px] font-bold uppercase tracking-wider opacity-80 flex justify-between">
                  <span>
                    {step.id} • {step.status}
                  </span>
                  {step.requiresApproval && <span>🔒</span>}
                </div>
                <div className="text-[11px] font-semibold truncate max-w-[190px] mt-0.5">
                  {step.label}
                </div>
              </div>
            ),
          },
          style: {
            background: selectedInspectStepId === step.id ? '#164e63' : '#0f172a',
            color: '#f8fafc',
            border: `2px solid ${statusColors[step.status] || '#334155'}`,
            borderRadius: '10px',
            padding: '7px 10px',
            width: 215,
            cursor: 'pointer',
          },
        });
      });
    });

    const rfEdges: Edge[] = [];
    workflow.forEach((step, idx) => {
      if (step.dependsOn && step.dependsOn.length > 0) {
        step.dependsOn.forEach((parentId) => {
          rfEdges.push({
            id: `e-${parentId}-${step.id}`,
            source: parentId,
            target: step.id,
            animated: step.status === 'RUNNING' || step.status === 'VERIFIED',
            style: { stroke: '#22d3ee' },
          });
        });
      } else if (idx > 0 && workflow[idx - 1].dependsOn.length === 0 && workflow.length <= 2) {
        rfEdges.push({
          id: `e-${workflow[idx - 1].id}-${step.id}`,
          source: workflow[idx - 1].id,
          target: step.id,
          animated: step.status === 'RUNNING',
          style: { stroke: '#475569' },
        });
      }
    });

    return { nodes: rfNodes, edges: rfEdges };
  }, [workflow, selectedInspectStepId]);

  const clarificationStep = workflow.find((s) => s.id === pendingClarificationStepId);
  const inspectedStep = workflow.find((s) => s.id === selectedInspectStepId);
  const allVerified =
    workflow.length > 0 &&
    workflow.every((s) => s.status === 'VERIFIED' || s.status === 'SKIPPED_OPTIMIZED');

  return (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100 p-4 overflow-y-auto space-y-3">
      {/* Kernel Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">
            WebIntentOS Kernel
          </span>
          <button
            onClick={() => setShowCapMap(true)}
            className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1"
            title="Inspect Full Capability Graph & AI Disclosure"
          >
            <Network className="w-3 h-3 text-cyan-400" /> Cap Map
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-200"
          >
            <option value="PRIMARY_GUARDIAN">Primary Guardian</option>
            <option value="CAREGIVER_VIEWER">Caregiver Viewer</option>
            <option value="EMERGENCY_RESPONDER">Emergency Responder</option>
          </select>

          <button
            onClick={toggleDryRunMode}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
              dryRunMode
                ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                : 'bg-slate-950 border-slate-700 text-slate-400'
            }`}
            title="Preview exact state diffs & RBAC before mutating state"
          >
            <Eye className="w-3 h-3 inline mr-1" />
            Dry-Run: {dryRunMode ? 'ON' : 'OFF'}
          </button>

          <button
            onClick={toggleChaosMode}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
              chaosMode
                ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                : 'bg-slate-950 border-slate-700 text-slate-400'
            }`}
            title="Simulate 503 HIS Timeout & Auto-Saga Rollback"
          >
            <Zap className="w-3 h-3 inline mr-1" />
            Chaos: {chaosMode ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Telemetry & Efficiency Savings Strip */}
      {compilerTelemetry && (
        <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
          <span className="text-cyan-300">
            {compilerTelemetry.source} • {compilerTelemetry.latencyMs}ms
          </span>
          <span className="text-emerald-400">
            Efficiency: ~{compilerTelemetry.clicksSaved} UI clicks → 1 intent
            {compilerTelemetry.optimizedSkipped > 0
              ? ` (${compilerTelemetry.optimizedSkipped} pruned)`
              : ''}
          </span>
        </div>
      )}

      {/* Presets + Intent Bar */}
      <div id="intent-bar" className="space-y-2">
        <div className="flex gap-1.5 flex-wrap">
          {PRESET_INTENTS.map((p) => (
            <button
              key={p.label}
              onClick={() => {
                setPrompt(p.prompt);
                compileAndRun(p.prompt);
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
            ref={inputRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') compileAndRun();
            }}
            placeholder="Describe goal (Cmd+K)... e.g. Compare hospitals & book lowest cost"
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            onClick={handleVoiceInput}
            className={`p-2 rounded-xl border ${
              listening
                ? 'bg-rose-500 text-white border-rose-400 animate-pulse'
                : 'bg-slate-800 border-slate-700 text-slate-300'
            }`}
            title="Speak Intent"
          >
            <Mic className="w-4 h-4" />
          </button>
          <button
            onClick={() => compileAndRun()}
            className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" /> {dryRunMode ? 'Plan' : 'Execute'}
          </button>
        </div>
      </div>

      {/* Compiled Zero-LLM Macros Strip */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[10px] font-semibold text-slate-400 uppercase flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-amber-400" /> Macros:
        </span>
        {compiledMacros.map((macro) => (
          <div
            key={macro.id}
            className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-md pl-2 pr-1 py-0.5 text-[10px]"
          >
            <button
              onClick={() => handleRunMacro(macro.id)}
              className="text-amber-300 hover:text-amber-200 font-medium"
              title="Run deterministically with 0 LLM calls"
            >
              ⚡ {macro.name} ({macro.runCount})
            </button>
            {macro.id !== 'MACRO-TRIAGE-1' && (
              <button
                onClick={() => deleteMacro(macro.id)}
                className="text-slate-500 hover:text-rose-400 p-0.5"
              >
                <Trash2 className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        ))}
        {allVerified && (
          <button
            onClick={handlePinMacro}
            className="ml-auto text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 flex items-center gap-1"
          >
            <BookmarkPlus className="w-3 h-3" /> Pin Verified Workflow
          </button>
        )}
      </div>

      {/* Dry-Run Diff Preview Panel */}
      {dryRunPreview.length > 0 && (
        <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/50 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
              <Eye className="w-4 h-4" /> Dry-Run Pre-Flight State Diff (0 Mutations Committed)
            </span>
            <button
              onClick={() => {
                setDryRunPreview([]);
                executeWorkflowFrom(0);
              }}
              className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold"
            >
              Commit Verified Plan →
            </button>
          </div>
          <div className="space-y-1 max-h-32 overflow-y-auto text-[11px]">
            {dryRunPreview.map((item) => (
              <div key={item.stepId} className="p-1.5 rounded bg-slate-950/90 border border-slate-800">
                <div className="flex justify-between font-mono text-[10px]">
                  <span className="text-cyan-400">
                    {item.stepId} • {item.type}
                  </span>
                  <span className={item.permitted ? 'text-emerald-400' : 'text-rose-400'}>
                    {item.permitted
                      ? item.requiresApproval
                        ? 'PIN REQUIRED'
                        : 'PERMITTED'
                      : 'RBAC BLOCKED'}
                  </span>
                </div>
                <p className="text-slate-300 text-[10px] mt-0.5">
                  {item.predictedChanges.join(' | ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Guardian PIN Approval Gate */}
      {pendingApprovalStepId && (
        <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/60 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
            <Lock className="w-4 h-4" /> High-Stakes Action Intercepted ({pendingApprovalStepId})
          </div>
          <p className="text-[11px] text-slate-300">
            Enter Guardian PIN (<strong>1234</strong>) to authorize booking commit or PHI export:
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApproveStep();
              }}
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

      {/* Ambiguity Clarification Gate */}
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

      {/* Saga Compensation & Auto-Recovery Panel */}
      {recoverySuggestion && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/60 space-y-2">
          <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
            <AlertTriangle className="w-4 h-4" /> Fault Detected & Saga Compensated ({recoverySuggestion.failedStepId})
          </div>
          <p className="text-[11px] text-slate-300">{recoverySuggestion.reason}</p>
          {recoverySuggestion.rolledBackStepIds.length > 0 && (
            <p className="text-[10px] font-mono text-amber-300">
              ↺ Auto-rolled back provisional state for: {recoverySuggestion.rolledBackStepIds.join(', ')}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {recoverySuggestion.options.map((opt) => (
              <button
                key={opt.id}
                onClick={() =>
                  executeRecoveryOption(opt, async (p) => {
                    setPrompt(p);
                    await compileAndRun(p, false);
                  })
                }
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-cyan-950 border border-cyan-500/50 text-cyan-300 text-[11px] font-semibold"
              >
                ↻ {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Branching ReactFlow Execution DAG */}
      <div className="h-56 shrink-0 rounded-xl bg-slate-950 border border-slate-800 overflow-hidden relative">
        {nodes.length > 0 ? (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodeClick={(_, node) => setSelectedInspectStepId(node.id)}
            fitView
          >
            <Background color="#1e293b" gap={16} />
            <Controls showInteractive={false} />
          </ReactFlow>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-slate-500">
            Compiled Capability-Graph DAG will render here (parallel branches + shortest path)
          </div>
        )}
      </div>

      {/* Node Payload & Post-Condition Inspector */}
      {inspectedStep && (
        <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono space-y-1">
          <div className="flex items-center justify-between text-cyan-400">
            <span className="flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5" /> {inspectedStep.id}: {inspectedStep.type}
            </span>
            <span className="text-slate-400">#{inspectedStep.targetComponentId}</span>
          </div>
          <div className="text-slate-300 overflow-x-auto">
            params: {JSON.stringify(inspectedStep.params)} | deps:{' '}
            {inspectedStep.dependsOn.length ? inspectedStep.dependsOn.join(',') : 'root'}
          </div>
          <div className="text-[10px] text-emerald-400/90">
            invariant: {inspectedStep.postConditionAssertion}
          </div>
        </div>
      )}

      {/* Step Verification & Time-Travel Rollback */}
      {workflow.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold text-slate-400 uppercase">
            Post-Condition Verification & Time-Travel Rollback
          </div>
          {workflow.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-950 border border-slate-800"
            >
              <div className="truncate pr-2">
                <span className="font-mono text-cyan-400 mr-1.5">{s.id}</span>
                <span className="text-slate-200">{s.label}</span>
                {s.verificationResult && (
                  <p className="text-[10px] text-emerald-400 mt-0.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 shrink-0" /> {s.verificationResult.details}
                  </p>
                )}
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

      {/* Compact SHA-256 Audit Feed */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">
            SHA-256 Audit Trail ({auditLogs.length})
          </span>
          {auditLogs.length > 0 && (
            <button
              onClick={handleExportAuditJson}
              className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
            >
              <Download className="w-3 h-3" /> Export JSON
            </button>
          )}
        </div>
        <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
          {auditLogs.map((log) => (
            <div key={log.id} className="p-2 rounded-lg bg-slate-950/90 border border-slate-800 text-[11px]">
              <div className="flex justify-between text-slate-400">
                <span className="font-mono text-cyan-400">{log.actionType}</span>
                <span>
                  {log.timestamp} • {log.actorRole}
                </span>
              </div>
              <p className="text-slate-200 mt-0.5">{log.summary}</p>
              <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                Hash: {log.stateDiff.beforeHash} → {log.stateDiff.afterHash} • Chain: {log.entryHash}
              </p>
            </div>
          ))}
        </div>
      </div>

      <CapabilityMapModal
        open={showCapMap}
        onClose={() => setShowCapMap(false)}
        activeWorkflowTypes={workflow.map((w) => w.type)}
      />
    </div>
  );
}

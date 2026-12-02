'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  Calendar,
  FileText,
  Activity,
  CheckCircle2,
  Download,
  Cpu,
  UserCheck,
  ShieldAlert,
  Sparkles,
  Link2,
  XCircle,
} from 'lucide-react';
import { getPolicyByPatientId, MOCK_POLICIES, MOCK_RECORDS, MOCK_SLOTS } from '@/data/mockClinicalData';
import { verifyAuditChain } from '@/kernel/stateVerifier';
import { useIntentStore } from '@/store/useIntentStore';

export function ClinicalPortal() {
  const {
    role,
    portal,
    auditLogs,
    setActiveView,
    mutatePortal,
    activeFocusComponent,
    activeTelemetryMessage,
  } = useIntentStore();

  const [manualProc, setManualProc] = useState('angioplasty');
  const [manualHosp, setManualHosp] = useState('Apollo Hospital Bannerghatta');
  const [chainStatus, setChainStatus] = useState<{
    checked: boolean;
    valid: boolean;
    count: number;
    brokenAtId?: string;
  } | null>(null);

  const policy = getPolicyByPatientId(portal.activePatientId);
  const patientRecords = MOCK_RECORDS.filter((r) => r.patientId === portal.activePatientId);

  const focusClass = (id: string) =>
    activeFocusComponent === id
      ? 'ring-4 ring-cyan-400 shadow-[0_0_30px_rgba(34,211,238,0.45)] scale-[1.005] transition-all duration-300'
      : 'transition-all duration-300';

  const filteredSlots = MOCK_SLOTS.filter((slot) => {
    const matchHospital =
      portal.hospitalFilter === 'ALL' ||
      slot.hospital.toLowerCase().includes(portal.hospitalFilter.toLowerCase());
    const matchSpecialty =
      portal.specialtyFilter === 'ALL' ||
      slot.specialty.toLowerCase().includes(portal.specialtyFilter.toLowerCase());
    return matchHospital && matchSpecialty;
  });

  const handleManualVerifyCoverage = () => {
    const rule = policy.coveredProcedures[manualProc] || {
      covered: true,
      copayPercent: 10,
      preAuthRequired: true,
    };
    mutatePortal((p) => ({
      ...p,
      coverageResult: {
        procedure: manualProc.replace(/_/g, ' ').toUpperCase(),
        hospital: manualHosp,
        covered: rule.covered && policy.networkHospitals.includes(manualHosp),
        copayPercent: rule.copayPercent,
        preAuthRequired: rule.preAuthRequired,
      },
    }));
  };

  const handleManualBookSlot = (slotId: string) => {
    const slot = MOCK_SLOTS.find((s) => s.id === slotId);
    if (!slot) return;
    mutatePortal((p) => ({
      ...p,
      selectedSlotId: slot.id,
      bookedAppointments: [
        ...p.bookedAppointments.filter(
          (a) => !(a.id === slot.id && a.patientId === p.activePatientId)
        ),
        {
          id: slot.id,
          patientId: p.activePatientId,
          doctor: slot.doctor,
          specialty: slot.specialty,
          hospital: slot.hospital,
          time: slot.time,
          fee: slot.fee,
          status: role === 'CAREGIVER_VIEWER' ? 'STAGED' : 'CONFIRMED',
          preAuthCode: role === 'CAREGIVER_VIEWER' ? undefined : 'PA-MANUAL-1024',
        },
      ],
    }));
  };

  const handleCancelBooking = (slotId: string) => {
    mutatePortal((p) => ({
      ...p,
      bookedAppointments: p.bookedAppointments.filter(
        (a) => !(a.id === slotId && a.patientId === p.activePatientId)
      ),
    }));
  };

  const handleDownloadClinicalBundle = () => {
    const exported = patientRecords.filter((r) => portal.exportedRecordIds.includes(r.id));
    const list = exported.length ? exported : patientRecords;
    const isMasked = role === 'CAREGIVER_VIEWER' || portal.exportMode === 'MASKED_SUMMARY';

    const bundle = {
      generatedAt: new Date().toISOString(),
      patient: isMasked ? `${policy.memberName.slice(0, 2)}*** (PHI Masked)` : policy.memberName,
      policyId: isMasked ? 'POL-***-MASKED' : policy.id,
      exportMode: isMasked ? 'MASKED_SUMMARY' : 'FULL_PHI',
      records: list.map((r) => ({
        ...r,
        summary: isMasked && r.sensitivity === 'HIGH' ? '[REDACTED FOR VIEWER ROLE]' : r.summary,
      })),
    };

    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegiscare-clinical-bundle-${policy.patientId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerifyLedger = async () => {
    const result = await verifyAuditChain(auditLogs);
    setChainStatus({
      checked: true,
      valid: result.valid,
      count: result.checkedCount,
      brokenAtId: result.brokenAtId,
    });
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 p-5 pb-14 overflow-y-auto border-r border-slate-800">
      {/* Top Portal Header + Patient Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-6 h-6 text-cyan-400" />
            <h1 className="text-lg font-bold tracking-tight">AegisCare Clinical & Insurance Portal</h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Policy: <span className="text-slate-200 font-medium">{policy.id}</span> • Plan:{' '}
            {policy.planName} • Sum Insured: {policy.sumInsured}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            id="patient-switcher"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 ${focusClass('patient-switcher')}`}
          >
            <UserCheck className="w-3.5 h-3.5 text-cyan-400" />
            <select
              value={portal.activePatientId}
              onChange={(e) => {
                const nextPolicy = getPolicyByPatientId(e.target.value);
                mutatePortal((p) => ({
                  ...p,
                  activePatientId: nextPolicy.patientId,
                  selectedPolicyId: nextPolicy.id,
                  coverageResult: null,
                  comparisonMatrix: [],
                  exportedRecordIds: [],
                  exportMode: null,
                }));
              }}
              className="bg-transparent text-xs font-medium text-slate-200 focus:outline-none"
            >
              {MOCK_POLICIES.map((pol) => (
                <option key={pol.patientId} value={pol.patientId} className="bg-slate-900">
                  {pol.memberName} (Age {pol.age})
                </option>
              ))}
            </select>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            Intent-Native DOM
          </span>
        </div>
      </div>

      {/* Live DOM Choreography Telemetry Banner */}
      {activeTelemetryMessage && (
        <div className="mb-4 px-3.5 py-2 rounded-xl bg-cyan-950/60 border border-cyan-500/40 flex items-center gap-2.5 text-xs text-cyan-200">
          <Cpu className="w-4 h-4 text-cyan-400 shrink-0 animate-pulse" />
          <span className="font-mono truncate">{activeTelemetryMessage}</span>
        </div>
      )}

      {/* 4 Interactive Surface Tabs */}
      <div
        id="nav-tabs"
        className={`grid grid-cols-4 gap-1.5 mb-5 p-1 bg-slate-900 rounded-xl border border-slate-800 ${focusClass('nav-tabs')}`}
      >
        {[
          { id: 'POLICY', label: '1. Coverage', icon: ShieldCheck },
          { id: 'SLOTS', label: '2. Booking', icon: Calendar },
          { id: 'VAULT', label: '3. Vault', icon: FileText },
          { id: 'AUDIT', label: `4. Ledger (${auditLogs.length})`, icon: Link2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = portal.activeView === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveView(tab.id as 'POLICY' | 'SLOTS' | 'VAULT' | 'AUDIT')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition ${
                active
                  ? 'bg-cyan-500 text-slate-950 font-semibold shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* VIEW 1: POLICY COVERAGE & NETWORK COMPARISON */}
      {portal.activeView === 'POLICY' && (
        <div className="space-y-4">
          <div
            id="policy-checker-card"
            className={`bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4 ${focusClass('policy-checker-card')}`}
          >
            <div className="flex justify-between items-start gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">{policy.provider}</h2>
                <p className="text-xs text-slate-400">
                  Member: {policy.memberName} • Cashless Network Enabled
                </p>
              </div>
              <ShieldCheck className="w-7 h-7 text-cyan-400 shrink-0" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {policy.networkHospitals.map((h) => (
                <div
                  key={h}
                  className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300"
                >
                  🏥 {h}
                </div>
              ))}
            </div>

            {/* Manual Direct Controls (Proving intent engine shares exact same UI state) */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={manualProc}
                onChange={(e) => setManualProc(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="angioplasty">Procedure: Angioplasty</option>
                <option value="cardiology_consult">Procedure: Cardiology Consult</option>
                <option value="mri_scan">Procedure: MRI Scan</option>
                <option value="orthopedic_consult">Procedure: Orthopedic Consult</option>
              </select>
              <select
                value={manualHosp}
                onChange={(e) => setManualHosp(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                {policy.networkHospitals.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <button
                onClick={handleManualVerifyCoverage}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-cyan-300 border border-slate-700"
              >
                Check Manually
              </button>
            </div>

            {portal.coverageResult ? (
              <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-2">
                <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Cashless Coverage Verified: {portal.coverageResult.procedure}</span>
                </div>
                <p className="text-xs text-slate-300">
                  Hospital: <strong>{portal.coverageResult.hospital}</strong>
                </p>
                <div className="flex flex-wrap gap-3 text-xs text-slate-300 pt-1">
                  <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700">
                    Co-pay: {portal.coverageResult.copayPercent}%
                  </span>
                  <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700">
                    Pre-Auth Required:{' '}
                    {portal.coverageResult.preAuthRequired ? 'Yes (Auto-Initiated)' : 'No'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-950 border border-dashed border-slate-700 text-xs text-slate-400">
                No active eligibility check yet. Run an intent or use the manual selector above.
              </div>
            )}
          </div>

          {/* 3-Hospital Network Comparison Matrix */}
          <div
            id="comparison-matrix-card"
            className={`bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-3 ${focusClass('comparison-matrix-card')}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" /> Network Hospital Comparison Matrix
              </h3>
              <span className="text-[11px] text-slate-400">
                {portal.comparisonMatrix.length
                  ? `${portal.comparisonMatrix.length} hospitals evaluated`
                  : 'Ask intent to compare hospitals'}
              </span>
            </div>

            {portal.comparisonMatrix.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {portal.comparisonMatrix.map((item) => (
                  <div
                    key={item.hospital}
                    className={`p-3.5 rounded-xl border space-y-1.5 ${
                      item.recommended
                        ? 'bg-cyan-950/30 border-cyan-500/60'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white truncate">{item.hospital}</span>
                      {item.recommended && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500 text-slate-950 font-bold shrink-0">
                          BEST
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-emerald-400 font-medium">
                      ✓ Cashless ({item.copayPercent}% co-pay)
                    </p>
                    <p className="text-[11px] text-slate-300">{item.earliestDoctor}</p>
                    <p className="text-[11px] text-cyan-300">{item.earliestTime}</p>
                    <div className="pt-1 border-t border-slate-800 flex justify-between text-[11px]">
                      <span className="text-slate-400">Est. Out-of-Pocket</span>
                      <span className="font-mono font-bold text-white">{item.estimatedOutOfPocket}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Try preset: &ldquo;Compare Apollo, Manipal, and Fortis for angioplasty...&rdquo;
              </p>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: SPECIALIST SLOTS & BOOKING */}
      {portal.activeView === 'SLOTS' && (
        <div className="space-y-4">
          <div
            id="slots-filter-bar"
            className={`p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap gap-2 items-center justify-between ${focusClass('slots-filter-bar')}`}
          >
            <div className="flex flex-wrap gap-2 items-center text-xs">
              <select
                value={portal.specialtyFilter}
                onChange={(e) =>
                  mutatePortal((p) => ({ ...p, specialtyFilter: e.target.value }))
                }
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-cyan-300 font-medium"
              >
                <option value="ALL">Specialty: ALL</option>
                <option value="Cardiology">Cardiology</option>
                <option value="General Medicine">General Medicine</option>
                <option value="Orthopedics">Orthopedics</option>
                <option value="Radiology">Radiology & Diagnostics</option>
              </select>

              <select
                value={portal.hospitalFilter}
                onChange={(e) =>
                  mutatePortal((p) => ({ ...p, hospitalFilter: e.target.value }))
                }
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-cyan-300 font-medium"
              >
                <option value="ALL">Hospital: ALL</option>
                {policy.networkHospitals.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={() =>
                mutatePortal((p) => ({ ...p, specialtyFilter: 'ALL', hospitalFilter: 'ALL' }))
              }
              className="text-[11px] text-slate-400 hover:text-white underline"
            >
              Clear Filters
            </button>
          </div>

          <div
            id="slot-booking-card"
            className={`space-y-2.5 p-1 rounded-2xl ${focusClass('slot-booking-card')}`}
          >
            {filteredSlots.map((slot) => {
              const isSelected = portal.selectedSlotId === slot.id;
              const booked = portal.bookedAppointments.find(
                (b) => b.id === slot.id && b.patientId === portal.activePatientId
              );
              return (
                <div
                  key={slot.id}
                  className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                    isSelected ? 'bg-cyan-950/30 border-cyan-500' : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  <div>
                    <h3 className="font-semibold text-sm text-white">{slot.doctor}</h3>
                    <p className="text-xs text-slate-400">
                      {slot.specialty} • {slot.hospital}
                    </p>
                    <p className="text-xs text-cyan-400 mt-1 font-medium">
                      🕒 {slot.time} • ₹{slot.fee}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {booked ? (
                      <>
                        <span
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                            booked.status === 'CONFIRMED'
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          }`}
                        >
                          {booked.status === 'CONFIRMED'
                            ? `✓ CONFIRMED (${booked.preAuthCode || 'PRE-AUTH'})`
                            : '⏳ STAGED (AWAITING PIN)'}
                        </span>
                        <button
                          onClick={() => handleCancelBooking(slot.id)}
                          className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-[11px] text-slate-300 hover:text-rose-300 border border-slate-700"
                        >
                          Release
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => handleManualBookSlot(slot.id)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-xs font-semibold text-slate-200 border border-slate-700 transition"
                      >
                        Book Manually
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 3: CLINICAL RECORDS VAULT */}
      {portal.activeView === 'VAULT' && (
        <div
          id="vault-export-panel"
          className={`bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 ${focusClass('vault-export-panel')}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                Encrypted Clinical Records Vault — {policy.memberName}
              </h2>
              <p className="text-xs text-slate-400">
                Active Role:{' '}
                <span className="text-cyan-300 font-mono">{role}</span> •{' '}
                {role === 'CAREGIVER_VIEWER'
                  ? 'HIGH sensitivity summaries redacted for Viewer role'
                  : 'Full PHI Transfer Authorized (PIN Gated)'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {portal.exportedRecordIds.length > 0 && (
                <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {portal.exportedRecordIds.length} Bundled (
                  {portal.exportMode})
                </span>
              )}
              <button
                onClick={handleDownloadClinicalBundle}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" /> Download Bundle
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {patientRecords.map((rec) => {
              const exported = portal.exportedRecordIds.includes(rec.id);
              const masked = role === 'CAREGIVER_VIEWER' && rec.sensitivity === 'HIGH';
              return (
                <div
                  key={rec.id}
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex justify-between items-center gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm text-white">{rec.title}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded border ${
                          rec.sensitivity === 'HIGH'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {rec.sensitivity} PHI
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {rec.date} • {rec.hospital} •{' '}
                      {masked ? (
                        <span className="text-amber-400 italic">
                          [Clinical summary masked for CAREGIVER_VIEWER]
                        </span>
                      ) : (
                        rec.summary
                      )}
                    </p>
                  </div>
                  {exported && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 4: SHA-256 CRYPTOGRAPHIC AUDIT LEDGER */}
      {portal.activeView === 'AUDIT' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                Tamper-Evident SHA-256 Action Ledger
              </h2>
              <p className="text-xs text-slate-400">
                Every capability mutation links <code>prevEntryHash → entryHash</code> with exact state diffs.
              </p>
            </div>
            <button
              onClick={handleVerifyLedger}
              className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" /> Verify SHA-256 Chain
            </button>
          </div>

          {chainStatus && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                chainStatus.valid
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
              }`}
            >
              {chainStatus.valid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Cryptographic Integrity Verified: All {chainStatus.count} chained entries match SHA-256 digests.
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>Chain break detected at {chainStatus.brokenAtId}</span>
                </>
              )}
            </div>
          )}

          {auditLogs.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-950 border border-dashed border-slate-800 text-center text-xs text-slate-500">
              <ShieldAlert className="w-6 h-6 mx-auto mb-2 opacity-60" />
              No intent executions recorded yet. Execute a workflow in the Kernel Panel to populate the SHA-256 ledger.
            </div>
          ) : (
            <div className="space-y-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-mono font-bold text-cyan-400">
                      [{log.stepId}] {log.actionType} • {log.status}
                    </span>
                    <span className="text-slate-400">
                      {log.timestamp} • {log.actorRole}
                    </span>
                  </div>
                  <p className="text-slate-200">{log.summary}</p>
                  <div className="font-mono text-[10px] text-slate-500 flex flex-wrap gap-3 pt-1">
                    <span>
                      State: {log.stateDiff.beforeHash} → {log.stateDiff.afterHash}
                    </span>
                    <span>
                      Chain: {log.prevEntryHash.slice(0, 12)} → {log.entryHash}
                    </span>
                    {log.stateDiff.changedKeys.length > 0 && (
                      <span className="text-cyan-400/80">
                        Keys: {log.stateDiff.changedKeys.join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

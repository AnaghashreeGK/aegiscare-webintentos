'use client';

import React from 'react';
import { ShieldCheck, Calendar, FileText, Activity, CheckCircle2, Download, Cpu } from 'lucide-react';
import { MOCK_POLICIES, MOCK_RECORDS, MOCK_SLOTS } from '@/data/mockClinicalData';
import { useIntentStore } from '@/store/useIntentStore';

export function ClinicalPortal() {
  const { portal, setActiveView, activeFocusComponent, activeTelemetryMessage } = useIntentStore();
  const policy = MOCK_POLICIES[0];

  const focusClass = (id: string) =>
    activeFocusComponent === id
      ? 'ring-4 ring-cyan-400 shadow-[0_0_30px_rgba(34,211,238,0.45)] scale-[1.01] transition-all duration-300'
      : 'transition-all duration-300';

  const filteredSlots = MOCK_SLOTS.filter((slot) => {
    const matchHospital =
      portal.hospitalFilter === 'ALL' ||
      slot.hospital.toLowerCase().includes(portal.hospitalFilter.toLowerCase());
    return matchHospital;
  });

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 p-6 overflow-y-auto border-r border-slate-800">
      <div className="flex items-center justify-between mb-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-6 h-6 text-cyan-400" />
            <h1 className="text-xl font-bold tracking-tight">AegisCare Clinical & Insurance Portal</h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Patient: <span className="text-slate-200 font-medium">{policy.memberName}</span> • Policy ID: {policy.id}
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
          State-Driven DOM Active
        </span>
      </div>

      {/* Live DOM Choreography Telemetry Banner */}
      {activeTelemetryMessage && (
        <div className="mb-4 px-3.5 py-2 rounded-xl bg-cyan-950/60 border border-cyan-500/40 flex items-center gap-2.5 text-xs text-cyan-200">
          <Cpu className="w-4 h-4 text-cyan-400 shrink-0 animate-pulse" />
          <span className="font-mono truncate">{activeTelemetryMessage}</span>
        </div>
      )}

      <div id="nav-tabs" className={`grid grid-cols-3 gap-2 mb-6 p-1 bg-slate-900 rounded-xl border border-slate-800 ${focusClass('nav-tabs')}`}>
        {[
          { id: 'POLICY', label: '1. Insurance Coverage', icon: ShieldCheck },
          { id: 'SLOTS', label: '2. Specialist Booking', icon: Calendar },
          { id: 'VAULT', label: '3. Medical Records Vault', icon: FileText },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = portal.activeView === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveView(tab.id as any)}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-medium transition ${
                active ? 'bg-cyan-500 text-slate-950 font-semibold shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {portal.activeView === 'POLICY' && (
        <div id="policy-checker-card" className={`bg-slate-900/90 border border-slate-800 rounded-2xl p-6 space-y-5 ${focusClass('policy-checker-card')}`}>
          <div className="flex justify-between items-start">
            <div>
              <h2 className="text-lg font-semibold text-white">{policy.provider}</h2>
              <p className="text-sm text-slate-400">Sum Insured: {policy.sumInsured} • Cashless Network Enabled</p>
            </div>
            <ShieldCheck className="w-8 h-8 text-cyan-400" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {policy.networkHospitals.map((h) => (
              <div key={h} className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
                🏥 {h}
              </div>
            ))}
          </div>

          {portal.coverageResult ? (
            <div className="p-5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-2">
              <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                <span>Cashless Coverage Verified: {portal.coverageResult.procedure}</span>
              </div>
              <p className="text-sm text-slate-300">Hospital: <strong>{portal.coverageResult.hospital}</strong></p>
              <div className="flex gap-4 text-xs text-slate-300 pt-1">
                <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700">
                  Co-pay: {portal.coverageResult.copayPercent}%
                </span>
                <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700">
                  Pre-Auth Required: {portal.coverageResult.preAuthRequired ? 'Yes (Auto-Initiated)' : 'No'}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-xl bg-slate-950 border border-dashed border-slate-700 text-sm text-slate-400">
              No active procedure eligibility check executed yet. Trigger an intent to inspect coverage automatically.
            </div>
          )}
        </div>
      )}

      {portal.activeView === 'SLOTS' && (
        <div className="space-y-4">
          <div id="slots-filter-bar" className={`p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap gap-3 items-center justify-between ${focusClass('slots-filter-bar')}`}>
            <div className="text-sm">
              <span className="text-slate-400">Active Filters: </span>
              <span className="px-2.5 py-1 rounded bg-cyan-500/15 text-cyan-300 font-medium mr-2">
                Specialty: {portal.specialtyFilter}
              </span>
              <span className="px-2.5 py-1 rounded bg-cyan-500/15 text-cyan-300 font-medium">
                Hospital: {portal.hospitalFilter}
              </span>
            </div>
          </div>

          <div id="slot-booking-card" className={`space-y-3 p-1 rounded-2xl ${focusClass('slot-booking-card')}`}>
            {filteredSlots.map((slot) => {
              const isSelected = portal.selectedSlotId === slot.id;
              const booked = portal.bookedAppointments.find((b) => b.id === slot.id);
              return (
                <div
                  key={slot.id}
                  className={`p-4 rounded-xl border flex items-center justify-between ${
                    isSelected ? 'bg-cyan-950/30 border-cyan-500' : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  <div>
                    <h3 className="font-semibold text-white">{slot.doctor}</h3>
                    <p className="text-xs text-slate-400">{slot.specialty} • {slot.hospital}</p>
                    <p className="text-xs text-cyan-400 mt-1 font-medium">🕒 {slot.time} • ₹{slot.fee}</p>
                  </div>
                  <div>
                    {booked ? (
                      <span
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          booked.status === 'CONFIRMED'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        {booked.status === 'CONFIRMED' ? '✓ CONFIRMED' : '⏳ STAGED (AWAITING APPROVAL)'}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">Available</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {portal.activeView === 'VAULT' && (
        <div id="vault-export-panel" className={`bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 ${focusClass('vault-export-panel')}`}>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Encrypted Clinical Records Vault</h2>
            {portal.exportedRecordIds.length > 0 && (
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-semibold">
                <Download className="w-3.5 h-3.5" /> {portal.exportedRecordIds.length} Records Bundled & Exported
              </span>
            )}
          </div>
          <div className="space-y-3">
            {MOCK_RECORDS.map((rec) => {
              const exported = portal.exportedRecordIds.includes(rec.id);
              return (
                <div key={rec.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex justify-between items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">{rec.title}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
                        {rec.sensitivity}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{rec.date} • {rec.summary}</p>
                  </div>
                  {exported && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

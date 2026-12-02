'use client';

import React, { useSyncExternalStore } from 'react';
import { ClinicalPortal } from '@/components/portal/ClinicalPortal';
import { IntentKernelPanel } from '@/components/kernel/IntentKernelPanel';

const emptySubscribe = () => () => {};

/**
 * Prevents browser-extension attribute injection (e.g. fdprocessedid) from
 * triggering React SSR hydration mismatches while keeping zero-delay client mount.
 */
export function AppShell() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!isClient) {
    return (
      <main className="h-screen w-screen overflow-hidden grid grid-cols-1 lg:grid-cols-12 bg-slate-950">
        <section className="lg:col-span-7 h-full p-6 border-r border-slate-800">
          <div className="h-full rounded-2xl bg-slate-900/50 border border-slate-800 animate-pulse" />
        </section>
        <section className="lg:col-span-5 h-full p-6 bg-slate-900">
          <div className="h-full rounded-2xl bg-slate-950/60 border border-slate-800 animate-pulse" />
        </section>
      </main>
    );
  }

  return (
    <main className="h-screen w-screen overflow-hidden grid grid-cols-1 lg:grid-cols-12 bg-slate-950">
      <section className="lg:col-span-7 h-full overflow-hidden">
        <ClinicalPortal />
      </section>
      <section className="lg:col-span-5 h-full overflow-hidden">
        <IntentKernelPanel />
      </section>
    </main>
  );
}

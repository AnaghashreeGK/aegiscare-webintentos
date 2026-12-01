import { ClinicalPortal } from '@/components/portal/ClinicalPortal';
import { IntentKernelPanel } from '@/components/kernel/IntentKernelPanel';

export default function HomePage() {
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

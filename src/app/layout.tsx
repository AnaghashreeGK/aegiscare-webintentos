import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AegisCare WebIntentOS | Intent-Native Clinical & Insurance Kernel",
  description:
    "SNH-WD-05 Intent-Native Web OS that compiles user goals into capability-graph DAG workflows, validates RBAC, mutates verified state, recovers from faults, and maintains a SHA-256 audit ledger.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="min-h-full flex flex-col bg-slate-950 text-slate-100">
        {children}
      </body>
    </html>
  );
}

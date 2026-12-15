"use client";

import type { ReactNode } from "react";

/** Shared building blocks so every Settings section looks like one product. */

export const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/15";

// Deliberately not `bg-indigo-600` on a <button>: the workspace CSS adds a lift-on-hover gradient to that.
export const primaryButtonClass =
  "keep-white inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-indigo-500 to-indigo-600 px-5 py-2.5 text-sm font-semibold shadow-sm shadow-indigo-600/25 transition hover:from-indigo-400 hover:to-indigo-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/30 disabled:opacity-50";

export const secondaryButtonClass =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-300 hover:text-indigo-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/20 disabled:opacity-50";

/** Explanation on the left, controls on the right; stacks on smaller screens. */
export function SettingsCard({
  id,
  icon,
  title,
  description,
  meta,
  footer,
  children,
}: {
  id?: string;
  icon: ReactNode;
  title: string;
  description: ReactNode;
  /** Small status line or badge under the description. */
  meta?: ReactNode;
  /** Actions pinned to the bottom edge of the card. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-24 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:gap-10">
        <header className="min-w-0">
          <span className="grid h-10 w-10 place-items-center rounded-xl border border-indigo-100 bg-indigo-50 text-indigo-600">{icon}</span>
          <h3 className="mt-3 text-base font-semibold text-slate-900">{title}</h3>
          <p className="mt-1.5 text-[13px] leading-6 text-slate-500">{description}</p>
          {meta && <div className="mt-3">{meta}</div>}
        </header>
        <div className="min-w-0">{children}</div>
      </div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 bg-slate-50 px-5 py-4 sm:px-7">{footer}</div>}
    </section>
  );
}

export function Field({ label, htmlFor, hint, className = "", children }: { label: string; htmlFor?: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-slate-700">{label}</label>
      {children}
      {hint && <p className="text-xs leading-5 text-slate-500">{hint}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/30 disabled:opacity-50 ${checked ? "bg-indigo-500" : "bg-slate-300"}`}
    >
      <span aria-hidden="true" className={`inline-block h-5 w-5 rounded-full shadow transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} style={{ backgroundColor: "#fff" }} />
    </button>
  );
}

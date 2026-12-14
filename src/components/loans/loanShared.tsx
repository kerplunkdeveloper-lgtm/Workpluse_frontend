"use client";

import React, { useEffect, useState } from "react";
import { formatCurrency } from "@/lib/utils";

export interface LoanRow {
  id: string;
  type: "ADVANCE" | "LOAN";
  amount: number | string;
  monthlyRecovery: number | string;
  outstanding: number | string;
  reason?: string | null;
  reviewNote?: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CLOSED";
  createdAt?: string;
  employee?: { id?: string; firstName?: string; lastName?: string; employeeCode?: string; branchId?: string | null; departmentId?: string | null; branch?: { id?: string; name?: string } | null; department?: { id?: string; name?: string } | null } | null;
}

/** Totals the backend computes for any set of requests. */
export interface LoanTotals {
  requests: number;
  pending: number;
  rejected: number;
  active: number;
  closed: number;
  /** Approved and closed amounts only: pending and rejected requests never paid out. */
  taken: number;
  repaid: number;
  outstanding: number;
  nextRecovery: number;
}

export interface PeriodTotals extends LoanTotals {
  /** Deducted through payroll in that period, from the repayment ledger. */
  recovered: number;
}

export interface RequestFilters {
  search: string;
  status: string;
  type: string;
  year: string;
  month: string;
  employeeId: string;
  branchId: string;
  departmentId: string;
  /** Shown on the employee chip; not sent to the server. */
  employeeName: string;
  page: number;
  limit: number;
}

export const DEFAULT_FILTERS: RequestFilters = {
  search: "",
  status: "",
  type: "",
  year: "",
  month: "",
  employeeId: "",
  branchId: "",
  departmentId: "",
  employeeName: "",
  page: 1,
  limit: 10,
};

export const CARD = "rounded-2xl bg-white ring-1 ring-slate-900/[0.06] shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-20px_rgba(15,23,42,0.18)]";
export const INPUT =
  "h-11 w-full rounded-xl bg-white px-3 text-sm text-slate-900 ring-1 ring-slate-200 placeholder:text-slate-400 transition hover:ring-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500";
export const FILTER = "h-10 rounded-xl text-sm";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const STATUS: Record<LoanRow["status"], { label: string; tone: string }> = {
  PENDING: { label: "Pending review", tone: "bg-amber-50 text-amber-800 ring-amber-600/20" },
  APPROVED: { label: "Active", tone: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" },
  REJECTED: { label: "Rejected", tone: "bg-rose-50 text-rose-700 ring-rose-600/20" },
  CLOSED: { label: "Fully repaid", tone: "bg-slate-100 text-slate-600 ring-slate-500/15" },
};

export const money = (value: number | string | null | undefined) => formatCurrency(Number(value || 0));
export const errorOf = (err: any, fallback: string) => err?.response?.data?.message || err?.message || fallback;

/** This year and the five before it, newest first, plus any extra years the data already contains. */
export function yearChoices(extra: number[] = []): number[] {
  const thisYear = new Date().getFullYear();
  const years = new Set<number>(extra);
  for (let y = thisYear; y >= thisYear - 5; y -= 1) years.add(y);
  return [...years].sort((a, b) => b - a);
}

export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function Tile({ icon: Icon, label, value, hint }: { icon: React.ElementType; label: string; value: string; hint?: string }) {
  return (
    <div className={`${CARD} p-4`}>
      <div className="flex items-center gap-2 text-slate-400"><Icon className="h-4 w-4" /><span className="text-[11px] font-bold uppercase tracking-wider">{label}</span></div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-950">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
      <span>{message}</span>
      <button type="button" onClick={onRetry} className="font-semibold underline">Retry</button>
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3 p-5" aria-busy="true">
      {Array.from({ length: count }, (_, i) => <div key={i} className="skeleton-shimmer h-14 rounded-xl" />)}
    </div>
  );
}

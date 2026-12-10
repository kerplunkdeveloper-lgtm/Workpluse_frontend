"use client";

import React, { useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { companyRequestsApi } from "@/lib/api";
import { FundSummary, errorMessage, inr } from "./requestMeta";

export default function FundPlan({ summary, canEditBudget, onBudgetSaved }: { summary: FundSummary; canEditBudget: boolean; onBudgetSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(summary.monthlyBudget || ""));
  const [saving, setSaving] = useState(false);
  const budget = summary.monthlyBudget;
  const maxTeam = Math.max(1, ...summary.byTeam.map((item) => item.total));
  const overMonths = budget > 0 ? summary.months.filter((month) => month.total > budget).length : 0;

  const save = async () => {
    setSaving(true);
    try {
      await companyRequestsApi.setBudget(value);
      toast.success("Monthly budget updated");
      setEditing(false);
      onBudgetSaved();
    } catch (error) {
      toast.error(errorMessage(error, "The budget could not be saved."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="Monthly fund requirement">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Monthly fund requirement</h2>
            <p className="text-xs text-slate-500">By planned delivery month · <b>Committed</b> = admin has fixed the cost · <b>Likely</b> = still an estimate</p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            {editing ? (
              <>
                <div className="relative"><span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500">₹</span><input autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Monthly budget" className="w-32 rounded-lg border border-slate-300 py-1.5 pl-6 pr-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100" /></div>
                <button onClick={() => void save()} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">{saving && <Loader2 className="h-3 w-3 animate-spin" />}Save</button>
                <button onClick={() => setEditing(false)} className="text-xs text-slate-500 hover:text-slate-800">Cancel</button>
              </>
            ) : (
              <>
                <span className="text-slate-600">Monthly budget: <b className="text-slate-900">{budget > 0 ? inr(budget) : "Not set"}</b></span>
                {canEditBudget && <button onClick={() => { setValue(String(budget || "")); setEditing(true); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"><Pencil className="h-3 w-3" />{budget > 0 ? "Change" : "Set budget"}</button>}
              </>
            )}
          </div>
        </div>
        {budget <= 0 && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Set a monthly budget to see which months are over budget.</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <th className="py-2 pr-3">Month</th><th className="px-3 py-2 text-right">Requests</th><th className="px-3 py-2 text-right">Committed</th><th className="px-3 py-2 text-right">Likely</th><th className="px-3 py-2 text-right">Total need</th><th className="py-2 pl-4">Against budget</th>
              </tr>
            </thead>
            <tbody>
              {summary.months.map((month) => {
                const pct = budget > 0 ? Math.round((month.total / budget) * 100) : null;
                const over = pct !== null && pct > 100;
                return (
                  <tr key={month.key} className="border-b border-slate-50">
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{month.label}</td>
                    <td className="px-3 text-right tabular-nums">{month.requests}</td>
                    <td className="px-3 text-right tabular-nums">{inr(month.committed)}</td>
                    <td className="px-3 text-right tabular-nums text-slate-500">{inr(month.likely)}</td>
                    <td className="px-3 text-right font-semibold tabular-nums">{inr(month.total)}</td>
                    <td className="py-2.5 pl-4">
                      {pct === null ? <span className="text-xs text-slate-400">—</span> : (
                        <div className="flex items-center gap-2" title={`${pct}% of the monthly budget`}>
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.min(pct, 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${month.label} against budget`}><div className={`h-full rounded-full ${over ? "bg-rose-500" : "bg-indigo-500"}`} style={{ width: `${Math.min(pct, 100)}%` }} /></div>
                          <span className={`w-12 text-xs tabular-nums ${over ? "font-semibold text-rose-600" : "text-slate-500"}`}>{pct}%</span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-semibold">
                <td className="rounded-l-xl py-2.5 pl-2">6 months</td>
                <td className="px-3 text-right tabular-nums">{summary.months.reduce((sum, month) => sum + month.requests, 0)}</td>
                <td className="px-3 text-right tabular-nums">{inr(summary.next6Months.committed)}</td>
                <td className="px-3 text-right tabular-nums">{inr(summary.next6Months.likely)}</td>
                <td className="px-3 text-right tabular-nums">{inr(summary.next6Months.total)}</td>
                <td className="rounded-r-xl py-2.5 pl-4 text-xs font-normal text-slate-500">{budget > 0 ? `${overMonths} month${overMonths === 1 ? "" : "s"} over budget` : ""}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <aside className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="Need by team">
        <h2 className="text-base font-semibold text-slate-900">Need by team · 6 months</h2>
        {summary.byTeam.length === 0 ? <p className="mt-3 text-sm text-slate-500">No open requests need funds.</p> : (
          <ul className="mt-3 space-y-3">
            {summary.byTeam.map((item) => (
              <li key={item.team}>
                <div className="flex justify-between text-sm"><span className="text-slate-700">{item.team}</span><b className="tabular-nums">{inr(item.total)}</b></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${(item.total / maxTeam) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

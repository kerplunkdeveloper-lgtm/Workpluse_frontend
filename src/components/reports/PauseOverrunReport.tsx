"use client";

import React, { useEffect, useState } from "react";
import { reportsApi } from "@/lib/api";
import MonthYearPicker from "@/components/ui/MonthYearPicker";

type Row = { employeeId: string; name: string; employeeCode: string; days: number; extraBreakMinutes: number; extraLunchMinutes: number };

export default function PauseOverrunReport() {
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [result, setResult] = useState<{ key: string; rows: Row[]; failed: boolean } | null>(null);
  const key = `${year}-${month}`;
  const loading = result?.key !== key;

  useEffect(() => {
    let cancelled = false;
    reportsApi.pauseOverrun(month, year)
      .then((res) => { if (!cancelled) setResult({ key, rows: res?.data || [], failed: false }); })
      .catch(() => { if (!cancelled) setResult({ key, rows: [], failed: true }); });
    return () => { cancelled = true; };
  }, [key, month, year]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="pause-overrun-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="pause-overrun-heading" className="text-base font-semibold text-slate-950">Extra break &amp; lunch</h2>
          <p className="text-xs text-slate-500">Time taken beyond the shift allowance, highest first.</p>
        </div>
        <MonthYearPicker month={month} year={year} onMonthChange={setMonth} onYearChange={setYear} />
      </div>
      {loading ? (
        <p className="py-6 text-center text-sm text-slate-500">Loading…</p>
      ) : result.failed ? (
        <p className="py-6 text-center text-sm text-rose-600">Could not load this report.</p>
      ) : result.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Nobody went over their allowance this month.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr><th className="py-2">Employee</th><th className="py-2 text-right">Days over</th><th className="py-2 text-right">Extra break</th><th className="py-2 text-right">Extra lunch</th></tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.employeeId} className="border-t border-slate-100">
                  <td className="py-2 font-medium text-slate-900">{row.name} <span className="text-xs text-slate-400">{row.employeeCode}</span></td>
                  <td className="py-2 text-right tabular-nums">{row.days}</td>
                  <td className="py-2 text-right tabular-nums">{row.extraBreakMinutes} min</td>
                  <td className="py-2 text-right tabular-nums">{row.extraLunchMinutes} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

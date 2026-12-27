"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarRange, CheckCircle2, Clock, Info, ListOrdered, Plus, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { policyApi } from "@/lib/api";
import { unwrapList } from "@/lib/utils";
import SubmitButton from "@/components/ui/SubmitButton";

type Tier = { minMinutes: number; payPercent: number };
type ShortHoursPolicy = { id: string; name: string; effectiveFrom: string; effectiveTo: string | null; tiers: Tier[]; isActive: boolean };
type TierRow = { hours: string; minutes: string; pay: string };

const POLICY_NAME = "Short-hours pay policy";
const SAMPLE_DAY_PAY = 1000;

const PRESETS: { label: string; hint: string; tiers: Tier[] }[] = [
  { label: "Half-day rule", hint: "4h+ earns half a day", tiers: [{ minMinutes: 240, payPercent: 50 }] },
  { label: "Graded", hint: "6h+ 75% · 4h+ 50%", tiers: [{ minMinutes: 360, payPercent: 75 }, { minMinutes: 240, payPercent: 50 }] },
  { label: "Strict", hint: "Under a full day = no pay", tiers: [] },
];

const rowsFromTiers = (tiers: Tier[]): TierRow[] => tiers.map((tier) => ({ hours: String(Math.floor(tier.minMinutes / 60)), minutes: String(tier.minMinutes % 60), pay: String(tier.payPercent) }));
const tiersFromRows = (rows: TierRow[]): Tier[] => rows.map((row) => ({ minMinutes: Number(row.hours || 0) * 60 + Number(row.minutes || 0), payPercent: Number(row.pay) }));
const fmtHm = (minutes: number) => (minutes % 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m` : `${Math.floor(minutes / 60)}h`);
const errorMessage = (error: unknown, fallback: string) => (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const prettyDate = (value: string) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const dayCount = (from: string, to: string) => Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86_400_000) + 1;

/** Same rule the payroll uses: a full shift pays 100%, otherwise the highest tier reached, otherwise nothing. */
const payFraction = (worked: number, shift: number, tiers: Tier[]) => {
  if (shift > 0 && worked >= shift) return 1;
  const tier = [...tiers].sort((a, b) => b.minMinutes - a.minMinutes).find((item) => worked >= item.minMinutes);
  return tier ? tier.payPercent / 100 : 0;
};

function Step({ n, icon: Icon, title, hint, children }: { n: number; icon: React.ElementType; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="relative rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby={`shp-step-${n}`}>
      <div className="mb-4 flex items-start gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon className="h-4 w-4" /></span>
        <div>
          <h3 id={`shp-step-${n}`} className="text-sm font-bold text-slate-900"><span className="mr-1.5 text-indigo-600">Step {n}</span>{title}</h3>
          <p className="text-xs text-slate-500">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** Stepped chart: hours worked on the bottom, share of the day's pay on the side. */
function PayChart({ tiers, shift }: { tiers: Tier[]; shift: number }) {
  const sorted = [...tiers].filter((t) => t.minMinutes < shift).sort((a, b) => a.minMinutes - b.minMinutes);
  const steps: { from: number; to: number; pay: number }[] = [];
  let cursor = 0;
  let current = 0;
  for (const tier of sorted) {
    steps.push({ from: cursor, to: tier.minMinutes, pay: current });
    cursor = tier.minMinutes;
    current = tier.payPercent;
  }
  steps.push({ from: cursor, to: shift, pay: current });
  steps.push({ from: shift, to: shift * 1.25, pay: 100 });
  const total = shift * 1.25;
  return (
    <div>
      <div className="flex h-28 items-end gap-0.5" role="img" aria-label="Pay by hours worked">
        {steps.filter((s) => s.to > s.from).map((s, index) => (
          <div key={index} className="flex h-full flex-col justify-end" style={{ width: `${((s.to - s.from) / total) * 100}%` }}>
            <div className={`relative rounded-t-md transition-all duration-500 ${s.pay >= 100 ? "bg-emerald-400" : s.pay === 0 ? "bg-rose-200" : "bg-indigo-400"}`} style={{ height: `${Math.max(s.pay, 3)}%` }}>
              <span className="policy-tier-percent absolute -top-5 left-0 right-0 z-10 rounded bg-slate-900 px-1 text-center text-[10px] font-bold text-white shadow-sm">{s.pay}%</span>
            </div>
          </div>
        ))}
      </div>
      <div className="relative mt-1 h-4 text-[10px] text-slate-400">
        <span className="absolute left-0">0h</span>
        {sorted.map((t) => <span key={t.minMinutes} className="absolute -translate-x-1/2" style={{ left: `${(t.minMinutes / total) * 100}%` }}>{fmtHm(t.minMinutes)}</span>)}
        <span className="absolute -translate-x-1/2 font-semibold text-emerald-600" style={{ left: `${(shift / total) * 100}%` }}>{fmtHm(shift)}</span>
      </div>
    </div>
  );
}

export default function ShortHoursPolicyCard({ canEdit = true }: { canEdit?: boolean }) {
  const [existing, setExisting] = useState<ShortHoursPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [rows, setRows] = useState<TierRow[]>(rowsFromTiers(PRESETS[0].tiers));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [shiftHours, setShiftHours] = useState("8");
  const [tryHours, setTryHours] = useState("5");
  const [tryMinutes, setTryMinutes] = useState("0");

  const snapshotOf = (policy: ShortHoursPolicy | null) => JSON.stringify(policy ? [policy.isActive, policy.effectiveFrom, policy.effectiveTo || "", tiersFromRows(rowsFromTiers(policy.tiers))] : null);
  const [baseline, setBaseline] = useState<string>(JSON.stringify(null));

  const apply = useCallback((policy: ShortHoursPolicy | null) => {
    setExisting(policy);
    setBaseline(snapshotOf(policy));
    if (policy) {
      setEnabled(policy.isActive);
      setStart(policy.effectiveFrom);
      setEnd(policy.effectiveTo || "");
      setRows(rowsFromTiers(policy.tiers));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    policyApi.listShortHours()
      .then((response) => {
        if (cancelled) return;
        const list = unwrapList<ShortHoursPolicy>(response);
        apply(list.find((item) => item.isActive) || list[0] || null);
      })
      .catch((error) => toast.error(errorMessage(error, "Could not load the short-hours policy")))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [apply]);

  const tiers = useMemo(() => tiersFromRows(rows), [rows]);
  const shift = Math.max(60, Math.round(Number(shiftHours || 8) * 60));
  const problem = useMemo(() => {
    if (!start) return "Choose the calculation start date.";
    if (end && end < start) return "The end date cannot be before the start date.";
    if (tiers.some((tier) => !Number.isFinite(tier.minMinutes) || tier.minMinutes < 0 || tier.minMinutes > 1440 || !Number.isFinite(tier.payPercent) || tier.payPercent < 0 || tier.payPercent > 100)) return "Check the hours (0–24h) and pay (0–100%) in every tier.";
    const minutes = tiers.map((tier) => tier.minMinutes);
    if (new Set(minutes).size !== minutes.length) return "Two tiers have the same hours worked.";
    const sorted = [...tiers].sort((a, b) => b.minMinutes - a.minMinutes);
    for (let i = 1; i < sorted.length; i += 1) if (sorted[i].payPercent > sorted[i - 1].payPercent) return "More hours worked cannot pay less than fewer hours.";
    return null;
  }, [start, end, tiers]);

  const dirty = snapshotOf(existing ? { ...existing, isActive: enabled, effectiveFrom: start, effectiveTo: end || null, tiers } : null) !== baseline || (!existing && Boolean(start));
  const valid = problem ? [] : tiers;
  const tryMinutesTotal = Number(tryHours || 0) * 60 + Number(tryMinutes || 0);
  const tryFraction = payFraction(tryMinutesTotal, shift, valid);

  const save = async () => {
    if (problem) return toast.error(problem);
    setSaving(true);
    try {
      const payload = { name: existing?.name || POLICY_NAME, effectiveFrom: start, effectiveTo: end || null, tiers, isActive: enabled };
      const response = existing ? await policyApi.updateShortHours(existing.id, payload) : await policyApi.createShortHours(payload);
      apply((response?.policy ?? response?.data) as ShortHoursPolicy);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
      toast.success("Short-hours policy saved");
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the policy"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!existing || !window.confirm("Remove the short-hours policy? Salary goes back to being paid by hours worked.")) return;
    try {
      await policyApi.deleteShortHours(existing.id);
      setExisting(null); setBaseline(JSON.stringify(null)); setEnabled(false); setStart(""); setEnd(""); setRows(rowsFromTiers(PRESETS[0].tiers));
      toast.success("Policy removed");
    } catch (error) {
      toast.error(errorMessage(error, "Could not remove the policy"));
    }
  };

  const setRow = (index: number, patch: Partial<TierRow>) => setRows((previous) => previous.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const range = (from: Date, to: Date | null) => { setStart(key(from)); setEnd(to ? key(to) : ""); };
  const now = new Date();
  const disabled = !canEdit || saving;

  const status = !existing ? { label: "Not set up", tone: "bg-slate-100 text-slate-600" }
    : !existing.isActive ? { label: "Off", tone: "bg-slate-100 text-slate-600" }
    : existing.effectiveFrom > key(now) ? { label: "Starts " + prettyDate(existing.effectiveFrom), tone: "bg-sky-50 text-sky-700" }
    : existing.effectiveTo && existing.effectiveTo < key(now) ? { label: "Ended", tone: "bg-slate-100 text-slate-600" }
    : { label: "Active now", tone: "bg-emerald-50 text-emerald-700" };

  return (
    <section id="short-hours-policy" className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-50/60 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_18px_40px_-28px_rgba(15,23,42,0.28)]" aria-labelledby="short-hours-heading">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/30"><Clock className="h-5 w-5" /></span>
          <div>
            <h2 id="short-hours-heading" className="flex flex-wrap items-center gap-2 text-lg font-bold text-slate-950">Short-hours pay <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${status.tone}`}>{status.label}</span></h2>
            <p className="text-xs text-slate-500">Decide what a day pays when someone works fewer hours than the shift.</p>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={enabled} disabled={disabled} onClick={() => setEnabled((value) => !value)} className="group flex items-center gap-3 disabled:opacity-60">
          <span className="text-sm font-semibold text-slate-700">{enabled ? "Policy on" : "Policy off"}</span>
          <span className={`relative h-7 w-12 rounded-full transition-colors duration-300 ${enabled ? "bg-indigo-600" : "bg-slate-300"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all duration-300 ${enabled ? "left-[22px]" : "left-0.5"}`} />
          </span>
        </button>
      </header>

      {loading ? (
        <div className="space-y-4 p-6" aria-busy="true"><div className="skeleton-shimmer h-28 rounded-2xl" /><div className="skeleton-shimmer h-48 rounded-2xl" /></div>
      ) : (
        <div className={`grid gap-5 p-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)] ${enabled ? "" : "opacity-80"}`}>
          <div className="space-y-5">
            <Step n={1} icon={CalendarRange} title="When does it apply?" hint="Days outside these dates are paid by the hours worked, as before.">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5"><span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Calculation start date</span><input type="date" value={start} max={end || undefined} disabled={disabled} onChange={(e) => setStart(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100" /></label>
                <label className="block space-y-1.5"><span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Calculation end date</span><input type="date" value={end} min={start || undefined} disabled={disabled} onChange={(e) => setEnd(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100" /></label>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {[
                  ["This month", () => range(new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 0))],
                  ["Next month", () => range(new Date(now.getFullYear(), now.getMonth() + 1, 1), new Date(now.getFullYear(), now.getMonth() + 2, 0))],
                  ["From today, no end", () => range(now, null)],
                ].map(([label, action]) => (
                  <button key={label as string} type="button" disabled={disabled} onClick={action as () => void} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-60">{label as string}</button>
                ))}
                {start && <span className="ml-auto text-xs font-medium text-slate-500">{end ? `${dayCount(start, end)} days · ${prettyDate(start)} → ${prettyDate(end)}` : `From ${prettyDate(start)}, no end date`}</span>}
              </div>
            </Step>

            <Step n={2} icon={ListOrdered} title="How much does a short day pay?" hint="Pick a starting point, then adjust the hours and percentages.">
              <div className="grid gap-2 sm:grid-cols-3">
                {PRESETS.map((preset) => {
                  const active = JSON.stringify(tiers) === JSON.stringify(preset.tiers);
                  return (
                    <button key={preset.label} type="button" disabled={disabled} onClick={() => setRows(rowsFromTiers(preset.tiers))} aria-pressed={active} className={`rounded-xl border p-3 text-left transition hover:-translate-y-px ${active ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100" : "border-slate-200 bg-white hover:border-indigo-200"}`}>
                      <span className="flex items-center justify-between text-xs font-bold text-slate-900">{preset.label}{active && <CheckCircle2 className="h-4 w-4 text-indigo-600" />}</span>
                      <span className="mt-0.5 block text-[11px] text-slate-500">{preset.hint}</span>
                    </button>
                  );
                })}
              </div>

              <ol className="relative mt-5 space-y-2 border-l-2 border-dashed border-slate-200 pl-5">
                <li className="relative rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800"><span className="absolute -left-[27px] top-3.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />Full shift or more <span className="policy-full-pay-badge float-right rounded-md bg-white px-2 py-0.5 text-emerald-700">100%</span></li>
                {rows.map((row, index) => {
                  return (
                    <li key={index} className="relative flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                      <span className="absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-white bg-indigo-500" />
                      <span className="text-xs text-slate-500">Worked at least</span>
                      <input aria-label="Hours" type="number" min="0" max="24" value={row.hours} disabled={disabled} onChange={(e) => setRow(index, { hours: e.target.value })} className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-center text-sm outline-none focus:border-indigo-400 focus:bg-white" /><span className="text-xs text-slate-400">h</span>
                      <input aria-label="Minutes" type="number" min="0" max="59" value={row.minutes} disabled={disabled} onChange={(e) => setRow(index, { minutes: e.target.value })} className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-center text-sm outline-none focus:border-indigo-400 focus:bg-white" /><span className="text-xs text-slate-400">m</span>
                      <span className="text-xs text-slate-500">→ pays</span>
                      <input aria-label="Pay percent" type="number" min="0" max="100" value={row.pay} disabled={disabled} onChange={(e) => setRow(index, { pay: e.target.value })} className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-center text-sm font-semibold outline-none focus:border-indigo-400 focus:bg-white" /><span className="text-xs text-slate-400">%</span>
                      <button type="button" disabled={disabled} onClick={() => setRows((previous) => previous.filter((_, i) => i !== index))} aria-label="Remove tier" className="ml-auto rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
                    </li>
                  );
                })}
                <li className="relative"><span className="absolute -left-[27px] top-2 h-3 w-3 rounded-full border-2 border-white bg-slate-300" />
                  <button type="button" disabled={disabled} onClick={() => setRows((previous) => [...previous, { hours: "0", minutes: "0", pay: "0" }])} className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-white hover:text-indigo-700"><Plus className="h-3.5 w-3.5" /> Add a tier</button>
                </li>
                <li className="relative rounded-xl bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800"><span className="absolute -left-[27px] top-3.5 h-3 w-3 rounded-full border-2 border-white bg-rose-400" />Below the lowest tier <span className="float-right rounded-md bg-white px-2 py-0.5 text-rose-700">0% · no pay</span></li>
              </ol>
            </Step>
          </div>

          <aside className="space-y-5 xl:sticky xl:top-4 xl:self-start" aria-label="Live preview">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-5 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Wallet className="h-4 w-4 text-indigo-600" /> Pay by hours worked</h3>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500">Shift <input aria-label="Shift hours" type="number" min="1" max="24" step="0.5" value={shiftHours} onChange={(e) => setShiftHours(e.target.value)} className="w-14 rounded-md border border-slate-200 px-1.5 py-1 text-center text-xs" /> h</label>
              </div>
              <PayChart tiers={valid} shift={shift} />
            </div>

            <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-5">
              <h3 className="text-sm font-bold text-slate-900">Try it</h3>
              <p className="mt-0.5 text-xs text-slate-500">See what one day pays for a given time worked.</p>
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
                Worked <input aria-label="Hours worked" type="number" min="0" max="24" value={tryHours} onChange={(e) => setTryHours(e.target.value)} className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-sm" /> h
                <input aria-label="Minutes worked" type="number" min="0" max="59" value={tryMinutes} onChange={(e) => setTryMinutes(e.target.value)} className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-sm" /> m
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div><p className="text-3xl font-extrabold tracking-tight text-slate-900">{Math.round(tryFraction * 100)}%</p><p className="text-xs text-slate-500">of the day is paid</p></div>
                <div className="text-right text-xs text-slate-500">On a ₹{SAMPLE_DAY_PAY.toLocaleString("en-IN")} day<p className="text-sm font-bold text-slate-900">₹{Math.round(SAMPLE_DAY_PAY * tryFraction).toLocaleString("en-IN")} paid</p></div>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500" style={{ width: `${tryFraction * 100}%` }} /></div>
            </div>

            <p className="flex gap-2 rounded-xl bg-white px-3 py-2.5 text-[11px] leading-5 text-slate-500 ring-1 ring-slate-200"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />Attendance records are never changed. The tiers are used only when a payslip is generated, for days inside the dates above. Approved permission minutes count as worked.</p>
          </aside>
        </div>
      )}

      {!loading && canEdit && (
        <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-6 py-4 backdrop-blur">
          <p className={`flex items-center gap-2 text-xs font-medium ${problem ? "text-rose-600" : dirty ? "text-amber-600" : "text-slate-500"}`} role={problem ? "alert" : "status"}>
            <span className={`h-2 w-2 rounded-full ${problem ? "bg-rose-500" : dirty ? "bg-amber-500" : "bg-emerald-500"}`} />
            {problem || (dirty ? "You have unsaved changes" : existing ? "All changes saved" : "Set the dates and tiers, then save")}
          </p>
          <div className="flex items-center gap-2">
            {existing && <button type="button" onClick={() => void remove()} className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50">Remove policy</button>}
            <SubmitButton type="button" loading={saving} success={saved} loadingText="Saving…" successText="Saved" disabled={Boolean(problem) || (!dirty && Boolean(existing))} onClick={() => void save()}>Save policy</SubmitButton>
          </div>
        </footer>
      )}
    </section>
  );
}

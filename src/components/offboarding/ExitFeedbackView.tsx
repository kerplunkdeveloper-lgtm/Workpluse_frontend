"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MessageSquare, RefreshCw, Search, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { offboardingApi } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";

type Row = {
  id: string;
  status: string;
  exitType: string;
  employee: any;
  interview: any;
  approvedLastWorkingDate?: string | null;
  preferredLastWorkingDate?: string | null;
};

const RATINGS: Array<[string, string]> = [
  ["managementRating", "Management"],
  ["cultureRating", "Culture"],
  ["payRating", "Pay"],
  ["workLifeRating", "Work-life"],
];

const human = (value?: string | null) => (value ? value.toLowerCase().split("_").map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1))).join(" ") : "Not given");
const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

export default function ExitFeedbackView() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("ALL");
  const [relievedOnly, setRelievedOnly] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await offboardingApi.list();
      setRows((res?.data || []).filter((item: Row) => item.interview));
    } catch {
      toast.error("Could not load exit feedback.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const reasons = useMemo(() => [...new Set(rows.map((r) => r.interview.reasonCategory).filter(Boolean))] as string[], [rows]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (relievedOnly && !["SETTLED", "TERMINATED"].includes(r.status)) return false;
      if (reason !== "ALL" && r.interview.reasonCategory !== reason) return false;
      if (!q) return true;
      const e = r.employee || {};
      return `${e.firstName || ""} ${e.lastName || ""} ${e.employeeCode || ""} ${e.department?.name || ""}`.toLowerCase().includes(q);
    });
  }, [rows, search, reason, relievedOnly]);

  const summary = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of visible) counts[r.interview.reasonCategory || "NOT_GIVEN"] = (counts[r.interview.reasonCategory || "NOT_GIVEN"] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const avgs = RATINGS.map(([key, label]) => ({ label, value: average(visible.map((r) => Number(r.interview.feedbackRatings?.[key])).filter((n) => n > 0)) }));
    const recommend = visible.length ? Math.round((visible.filter((r) => r.interview.wouldRecommendCompany).length / visible.length) * 100) : 0;
    return { top, avgs, recommend };
  }, [visible]);

  return (
    <div className="space-y-6">
      <header className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <Link href="/offboarding" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"><ArrowLeft className="h-3.5 w-3.5" /> Offboarding</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-950">Exit interview feedback</h1>
            <p className="mt-1 text-xs text-slate-500">What employees said when leaving, and why they left.</p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />Refresh</button>
        </div>
      </header>

      {!loading && rows.length > 0 && (
        <section className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Responses</p>
            <p className="mt-1 text-3xl font-semibold text-slate-900">{visible.length}</p>
            <p className="mt-1 text-xs text-slate-500">{summary.recommend}% would recommend the company</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Average score (out of 5)</p>
            <div className="mt-3 space-y-2">
              {summary.avgs.map((a) => (
                <div key={a.label} className="flex items-center gap-3 text-xs">
                  <span className="w-20 text-slate-600">{a.label}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-indigo-500" style={{ width: `${(a.value / 5) * 100}%` }} /></span>
                  <span className="w-8 text-right font-semibold tabular-nums text-slate-800">{a.value ? a.value.toFixed(1) : "–"}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Why people leave</p>
            <div className="mt-3 space-y-2">
              {summary.top.slice(0, 5).map(([key, count]) => (
                <div key={key} className="flex items-center justify-between text-xs"><span className="text-slate-700">{human(key === "NOT_GIVEN" ? null : key)}</span><span className="font-semibold tabular-nums text-slate-900">{count}</span></div>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, code or department" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs outline-none focus:border-indigo-500" />
          </label>
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700">
            <option value="ALL">All reasons</option>
            {reasons.map((r) => <option key={r} value={r}>{human(r)}</option>)}
          </select>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={relievedOnly} onChange={(e) => setRelievedOnly(e.target.checked)} className="h-4 w-4 accent-indigo-600" /> Relieved employees only</label>
        </div>

        <div className="mt-5 space-y-3">
          {loading ? (
            [0, 1, 2].map((i) => <div key={i} className="skeleton-shimmer h-28 rounded-2xl" />)
          ) : visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-12 text-center text-xs text-slate-500">
              <MessageSquare className="mx-auto mb-2 h-6 w-6 text-slate-300" />
              {rows.length === 0 ? "No exit interviews have been recorded yet. Save one from an exit case's Exit Interview tab." : "No feedback matches these filters."}
            </div>
          ) : visible.map((r) => {
            const e = r.employee || {};
            const name = `${e.firstName || ""} ${e.lastName || ""}`.trim() || "Employee";
            const i = r.interview;
            return (
              <article key={r.id} className="rounded-2xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AuthenticatedImage src={e.avatarUrl} alt="" className="h-10 w-10 rounded-xl object-cover" fallback={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-xs font-bold text-indigo-700">{name.split(/\s+/).map((p: string) => p[0]).join("").slice(0, 2).toUpperCase()}</span>} />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{name} <span className="ml-1 text-[11px] font-medium text-slate-500">{e.employeeCode}</span></p>
                      <p className="text-[11px] text-slate-500">{[e.department?.name, e.branch?.name].filter(Boolean).join(" · ")} · {human(r.status)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">{human(i.reasonCategory)}</span>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${i.wouldRecommendCompany ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{i.wouldRecommendCompany ? <ThumbsUp className="h-3 w-3" /> : <ThumbsDown className="h-3 w-3" />}{i.wouldRecommendCompany ? "Would recommend" : "Would not recommend"}</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-600">
                  {RATINGS.filter(([k]) => i.feedbackRatings?.[k]).map(([k, label]) => <span key={k}>{label}: <strong className="text-slate-900">{i.feedbackRatings[k]}/5</strong></span>)}
                </div>
                <div className="mt-3 grid gap-3 text-xs leading-5 sm:grid-cols-2">
                  {i.whatWeDidWell && <p className="rounded-xl bg-emerald-50/60 p-3"><span className="block text-[10px] font-bold uppercase tracking-wide text-emerald-700">Did well</span>{i.whatWeDidWell}</p>}
                  {i.whatCanWeImprove && <p className="rounded-xl bg-amber-50/70 p-3"><span className="block text-[10px] font-bold uppercase tracking-wide text-amber-700">Can improve</span>{i.whatCanWeImprove}</p>}
                </div>
                {i.notes && <p className="mt-3 text-xs leading-5 text-slate-600"><strong className="text-slate-800">HR notes:</strong> {i.notes}</p>}
                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Recorded {formatDate(i.conductedAt)}{i.conductedBy ? ` by ${i.conductedBy}` : ""}</span>
                  <Link href={`/offboarding/${r.id}?tab=INTERVIEW`} className="font-semibold text-indigo-600 hover:underline">Open exit case</Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

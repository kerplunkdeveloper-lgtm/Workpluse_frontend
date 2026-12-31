import { useState } from "react";
import { ChevronDown, Download, RotateCcw, Search } from "lucide-react";
import { callGroup, callsToCsv, purposeTitle, type CallGroup, type CallRecord } from "@/lib/yazhiniAnalytics";
import type { CallHistoryView } from "@/lib/yazhiniLoadState";

const FILTERS: { value: CallGroup | "all"; label: string }[] = [{ value: "all", label: "All" }, { value: "connected", label: "Completed" }, { value: "missed", label: "Not reached" }, { value: "open", label: "In progress" }];
const TONE: Record<CallGroup, string> = { connected: "bg-emerald-50 text-emerald-800 ring-emerald-600/20", missed: "bg-rose-50 text-rose-800 ring-rose-600/20", open: "bg-amber-50 text-amber-800 ring-amber-600/20" };

export default function CallHistory({ calls, view, error, onCallAgain }: { calls: CallRecord[]; view: CallHistoryView; error?: string; onCallAgain: (call: CallRecord) => void }) {
  const [filter, setFilter] = useState<CallGroup | "all">("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const nameOf = (call: CallRecord) => [call.employee?.firstName, call.employee?.lastName].filter(Boolean).join(" ") || "Unknown employee";
  const shown = calls.filter((call) => (filter === "all" || callGroup(call.status) === filter)
    && `${nameOf(call)} ${call.employee?.employeeCode || ""} ${purposeTitle(call.purpose)}`.toLowerCase().includes(query.trim().toLowerCase()));

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + callsToCsv(shown)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "voice-calls.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section aria-label="Call history" className="rounded-3xl border border-slate-200/90 bg-white shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)]">
      <div className="space-y-3 border-b border-slate-100 p-5">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-semibold tracking-tight text-slate-950">Call history</h2><p className="text-xs text-slate-500">Most recent 100 calls in this workspace</p></div>
          <button type="button" onClick={exportCsv} disabled={shown.length === 0} className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"><Download className="h-3.5 w-3.5" /> CSV</button>
        </div>
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input type="search" aria-label="Search call history" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, code or purpose" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-400 focus:bg-white" />
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter calls">
          {FILTERS.map((item) => <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => setFilter(item.value)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filter === item.value ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{item.label}</button>)}
        </div>
      </div>
      <div className="max-h-[640px] overflow-y-auto p-3">
        {view === "error" ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800"><strong>Call history unavailable.</strong> {error}</p>
          : view === "loading" ? <div className="skeleton-shimmer h-40 rounded-xl" aria-label="Loading call history" />
          : shown.length === 0 ? <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">{calls.length === 0 ? "No calls yet. Your first call will appear here." : "No calls match this search or filter."}</p>
          : <ul className="space-y-1.5">
            {shown.map((call) => {
              const open = openId === call.id;
              const hasReport = call.hrQueryCategory != null || call.resolutionStatus != null || call.reportedVerificationStatus != null || call.hrEscalation != null || call.conversationLanguage != null || call.callSummary != null;
              return (
                <li key={call.id} className={`rounded-2xl ring-1 ${open ? "bg-slate-50 ring-slate-200" : "ring-transparent hover:bg-slate-50"}`}>
                  <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : call.id)} className="flex w-full items-center gap-3 p-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{nameOf(call)}</span>
                      <span className="block truncate text-xs text-slate-500">{purposeTitle(call.purpose)} · {new Date(call.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                    </span>
                    <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ${TONE[callGroup(call.status)]}`}>{call.status.replaceAll("_", " ").toLowerCase()}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
                  </button>
                  {open && <div className="space-y-2 px-3 pb-3 text-xs text-slate-700">
                    <p><strong>Outcome:</strong> {call.outcomeCode?.replaceAll("_", " ").toLowerCase() || "Not recorded"}</p>
                    <p className="break-words"><strong>Employee response:</strong> {call.capturedReason || "Not recorded"}</p>
                    {hasReport && <section aria-label="Exotel session report" className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                      <h3 className="font-semibold text-slate-900">Session report</h3>
                      <dl className="grid gap-2 sm:grid-cols-2">
                        <div><dt className="font-medium text-slate-500">HR query category</dt><dd>{call.hrQueryCategory || "Not reported"}</dd></div>
                        <div><dt className="font-medium text-slate-500">Resolution status</dt><dd>{call.resolutionStatus || "Not reported"}</dd></div>
                        <div><dt className="font-medium text-slate-500">Reported verification status</dt><dd>{call.reportedVerificationStatus || "Not reported"}</dd></div>
                        <div><dt className="font-medium text-slate-500">HR escalation</dt><dd>{call.hrEscalation == null ? "Not reported" : call.hrEscalation ? "Yes" : "No"}</dd></div>
                        <div><dt className="font-medium text-slate-500">Conversation language</dt><dd>{call.conversationLanguage || "Not reported"}</dd></div>
                        <div className="sm:col-span-2"><dt className="font-medium text-slate-500">Call summary</dt><dd className="break-words">{call.callSummary || "Not reported"}</dd></div>
                      </dl>
                      <p className="text-[11px] text-slate-500">Reported verification status is call-report data and does not grant Clocked employee authorization.</p>
                    </section>}
                    <button type="button" onClick={() => onCallAgain(call)} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"><RotateCcw className="h-3.5 w-3.5" /> Set up this call again</button>
                  </div>}
                </li>
              );
            })}
          </ul>}
      </div>
    </section>
  );
}

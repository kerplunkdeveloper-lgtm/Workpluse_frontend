"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Inbox, Loader2, PackagePlus, Plus, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { companyRequestsApi } from "@/lib/api";
import RaiseRequestModal from "./RaiseRequestModal";
import RequestDetailModal, { StatusPill } from "./RequestDetailModal";
import MyRequestCard from "./MyRequestCard";
import FundPlan from "./FundPlan";
import { CompanyRequest, FundSummary, categoryLabel, errorMessage, fmtShortDay, inr } from "./requestMeta";

type MineFilter = "ALL" | "ACTIVE" | "DELIVERED" | "CLOSED";
const MINE_FILTERS: { id: MineFilter; label: string; match: (r: CompanyRequest) => boolean }[] = [
  { id: "ALL", label: "All", match: () => true },
  { id: "ACTIVE", label: "In progress", match: (r) => !["DELIVERED", "REJECTED", "CANCELLED"].includes(r.status) },
  { id: "DELIVERED", label: "Delivered", match: (r) => r.status === "DELIVERED" },
  { id: "CLOSED", label: "Rejected / cancelled", match: (r) => r.status === "REJECTED" || r.status === "CANCELLED" },
];

type Tab = "action" | "mine" | "all" | "fund";

const needsMyAction = (r: CompanyRequest) => r.canDecide || r.canPlan && r.status === "APPROVED" || r.canMarkOrdered || (r.canMarkDelivered && r.status === "ORDERED");
const actionLabel = (r: CompanyRequest) =>
  r.canDecide ? "Approve or reject" : r.status === "APPROVED" ? "Add cost & date" : r.status === "SCHEDULED" ? "Place order" : "Confirm delivery";

function StatCard({ label, value, note, tone = "default" }: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: "default" | "warn" | "accent" }) {
  return (
    <div className={`rounded-2xl border p-4 ${tone === "accent" ? "border-indigo-200 bg-indigo-50/60" : "border-slate-200 bg-white"}`}>
      <p className={`text-xs ${tone === "accent" ? "text-indigo-700" : "text-slate-500"}`}>{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      {note && <p className={`mt-0.5 text-xs ${tone === "warn" ? "text-rose-600" : "text-slate-500"}`}>{note}</p>}
    </div>
  );
}

function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <Inbox className="mx-auto h-8 w-8 text-slate-300" />
      <p className="mt-3 text-sm font-semibold text-slate-900">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export default function CompanyRequestsView() {
  const [meta, setMeta] = useState<{ canReview: boolean; canManageProcurement: boolean } | null>(null);
  const [requests, setRequests] = useState<CompanyRequest[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [summary, setSummary] = useState<FundSummary | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("OPEN");
  const [teamFilter, setTeamFilter] = useState("ALL");
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [mineFilter, setMineFilter] = useState<MineFilter>("ALL");

  const load = useCallback(async () => {
    try {
      const metaResponse = await companyRequestsApi.meta();
      setMeta(metaResponse.data);
      const listResponse = await companyRequestsApi.list();
      setRequests(listResponse.data.requests || []);
      setTruncated(Boolean(listResponse.data.truncated));
      if (metaResponse.data.canReview) {
        companyRequestsApi.summary().then((response) => setSummary(response.data)).catch(() => setSummary(null));
      }
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessage(error, "Requests could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const canReview = Boolean(meta?.canReview);
  const mine = useMemo(() => requests.filter((r) => r.isOwner), [requests]);
  const mineShown = useMemo(() => mine.filter(MINE_FILTERS.find((item) => item.id === mineFilter)!.match), [mine, mineFilter]);
  const actionable = useMemo(() => requests.filter(needsMyAction), [requests]);
  const activeTab: Tab = tab ?? (canReview && actionable.length > 0 ? "action" : "mine");

  const teams = useMemo(() => ["ALL", ...Array.from(new Set(requests.map((r) => r.team))).sort()], [requests]);
  const filteredAll = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter === "OPEN" && ["DELIVERED", "REJECTED", "CANCELLED"].includes(r.status)) return false;
      if (statusFilter !== "OPEN" && statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (teamFilter !== "ALL" && r.team !== teamFilter) return false;
      return !q || `${r.particulars} ${r.requesterName} ${r.reference}`.toLowerCase().includes(q);
    });
  }, [requests, search, statusFilter, teamFilter]);

  const quickApprove = async (r: CompanyRequest) => {
    setQuickBusy(r.id);
    try {
      await companyRequestsApi.decide(r.id, { decision: "APPROVE" });
      toast.success(`${r.reference} approved`);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Could not approve this request."));
    } finally {
      setQuickBusy(null);
    }
  };

  if (loading) return <div className="space-y-4" aria-busy="true" aria-label="Loading requests">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />)}</div>;
  if (loadError) {
    return (
      <div role="alert" className="mx-auto max-w-lg rounded-2xl bg-rose-50 p-6 text-center text-sm text-rose-800 ring-1 ring-rose-200">
        <p className="font-semibold">{loadError}</p>
        <button onClick={() => { setLoading(true); void load(); }} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 font-medium text-rose-700 ring-1 ring-rose-200"><RefreshCw className="h-4 w-4" />Try again</button>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    ...(canReview ? [{ id: "action" as Tab, label: "Needs my action", count: actionable.length }] : []),
    { id: "mine", label: "My requests", count: mine.length },
    ...(canReview ? [{ id: "all" as Tab, label: "All requests" }, { id: "fund" as Tab, label: "Fund plan" }] : []),
  ];
  const raiseButton = (
    <button onClick={() => setRaiseOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"><Plus className="h-4 w-4" />Raise a request</button>
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Equipment &amp; purchase requests</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Need equipment, software or furniture? Raise a request. Your team lead approves it, then admin adds the cost and delivery date and orders it.
          </p>
        </div>
        {raiseButton}
      </header>

      {canReview && summary && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Waiting for approval" value={summary.waitingForApproval} note={summary.urgentWaiting > 0 ? `${summary.urgentWaiting} urgent · oldest ${summary.oldestWaitingDays} day${summary.oldestWaitingDays === 1 ? "" : "s"}` : summary.waitingForApproval ? `Oldest ${summary.oldestWaitingDays} day${summary.oldestWaitingDays === 1 ? "" : "s"}` : "All caught up"} tone={summary.urgentWaiting > 0 ? "warn" : "default"} />
          <StatCard label="Approved, cost not yet fixed" value={summary.approvedNeedingCost} note={summary.approvedNeedingCost ? "Add cost and delivery date" : "Nothing pending"} />
          <StatCard label={`Fund needed · ${summary.thisMonth.label}`} value={inr(summary.thisMonth.total)} note={summary.monthlyBudget > 0 ? (summary.thisMonth.total > summary.monthlyBudget ? `${inr(summary.thisMonth.total - summary.monthlyBudget)} over monthly budget` : `Within ${inr(summary.monthlyBudget)} budget`) : "Set a monthly budget in Fund plan"} tone={summary.monthlyBudget > 0 && summary.thisMonth.total > summary.monthlyBudget ? "warn" : "default"} />
          <StatCard label="Fund needed · next 6 months" value={inr(summary.next6Months.total)} note={`${inr(summary.next6Months.committed)} committed + ${inr(summary.next6Months.likely)} likely`} tone="accent" />
        </div>
      )}

      {tabs.length > 1 && <div role="tablist" aria-label="Request views" className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1">
        {tabs.map((item) => (
          <button key={item.id} role="tab" aria-selected={activeTab === item.id} onClick={() => setTab(item.id)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${activeTab === item.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
            {item.label}
            {item.count !== undefined && item.count > 0 && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${item.id === "action" ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-600"}`}>{item.count}</span>}
          </button>
        ))}
      </div>}

      {truncated && <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800"><AlertTriangle className="h-4 w-4" />Showing the latest 500 requests. Use the filters to narrow down.</p>}

      {activeTab === "mine" && (
        mine.length === 0
          ? <EmptyState title="You haven't raised any requests" text="Raise one when you need a device, software or furniture. You'll see every step here." action={<button onClick={() => setRaiseOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"><PackagePlus className="h-4 w-4" />Raise your first request</button>} />
          : (
            <div className="space-y-4">
              <div role="group" aria-label="Filter my requests" className="flex gap-2 overflow-x-auto pb-1">
                {MINE_FILTERS.map((item) => {
                  const count = mine.filter(item.match).length;
                  if (item.id !== "ALL" && count === 0) return null;
                  const on = mineFilter === item.id;
                  return (
                    <button key={item.id} type="button" aria-pressed={on} onClick={() => setMineFilter(item.id)} className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${on ? "border-indigo-600 bg-indigo-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-slate-900"}`}>
                      {item.label}
                      <span className={`rounded-full px-1.5 text-[11px] font-semibold ${on ? "bg-white/25 text-white" : "bg-slate-100 text-slate-600"}`}>{count}</span>
                    </button>
                  );
                })}
              </div>
              {mineShown.length === 0
                ? <EmptyState title="No requests here" text="Nothing matches this filter yet." />
                : <div className="grid gap-4 xl:grid-cols-2">{mineShown.map((r) => <MyRequestCard key={r.id} r={r} onOpen={() => setOpenId(r.id)} />)}</div>}
            </div>
          )
      )}

      {activeTab === "action" && canReview && (
        actionable.length === 0
          ? <EmptyState title="Nothing needs your action" text="New requests that need approval, costing, ordering or delivery confirmation will appear here." />
          : (
            <ul className="space-y-3">
              {actionable.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <button onClick={() => setOpenId(r.id)} className="min-w-0 flex-1 text-left">
                    <p className="break-words font-semibold text-slate-900">{r.particulars} <span className="font-normal text-slate-400">× {r.quantity}</span>{r.priority === "URGENT" && <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">Urgent</span>}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{r.reference} · {r.requesterName} · {r.team} · needed by {fmtShortDay(r.requiredBy)}{r.indicativePrice ? ` · est. ${inr(r.indicativePrice)}` : ""}</p>
                    <p className="mt-1 text-xs font-medium text-indigo-700">{actionLabel(r)}</p>
                  </button>
                  <div className="flex items-center gap-2">
                    {r.canDecide && <button onClick={() => void quickApprove(r)} disabled={quickBusy === r.id} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60">{quickBusy === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Approve</button>}
                    <button onClick={() => setOpenId(r.id)} className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{r.canDecide ? "Review" : "Open"}</button>
                  </div>
                </li>
              ))}
            </ul>
          )
      )}

      {activeTab === "all" && canReview && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search item or person" aria-label="Search requests" className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100" /></div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="OPEN">All open</option><option value="ALL">Everything</option><option value="SUBMITTED">Waiting for approval</option><option value="UNDER_REVIEW">Under review</option><option value="APPROVED">Approved · awaiting cost</option><option value="SCHEDULED">Costed &amp; scheduled</option><option value="ORDERED">Ordered</option><option value="DELIVERED">Delivered</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option>
            </select>
            <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} aria-label="Filter by team" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
              {teams.map((team) => <option key={team} value={team}>{team === "ALL" ? "All teams" : team}</option>)}
            </select>
            <span className="ml-auto text-xs text-slate-500">{filteredAll.length} request{filteredAll.length === 1 ? "" : "s"}</span>
          </div>
          {filteredAll.length === 0 ? <EmptyState title="No requests match" text="Try a different status, team or search." /> : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr><th className="px-4 py-2.5">Request</th><th className="px-3 py-2.5">Requested by</th><th className="px-3 py-2.5">Item</th><th className="px-3 py-2.5 text-right">Qty</th><th className="px-3 py-2.5">Needed by</th><th className="px-3 py-2.5 text-right">Cost</th><th className="px-3 py-2.5">Delivery</th><th className="px-3 py-2.5">Status</th></tr>
                </thead>
                <tbody>
                  {filteredAll.map((r) => (
                    <tr key={r.id} onClick={() => setOpenId(r.id)} className="cursor-pointer border-t border-slate-100 hover:bg-indigo-50/40">
                      <td className="px-4 py-3 text-slate-500"><button className="font-medium text-indigo-700 hover:underline" onClick={(e) => { e.stopPropagation(); setOpenId(r.id); }}>{r.reference}</button></td>
                      <td className="px-3 py-3"><p className="font-medium text-slate-900">{r.requesterName}</p><p className="text-xs text-slate-500">{r.team}</p></td>
                      <td className="px-3 py-3"><p className="text-slate-900">{r.particulars}</p><p className="text-xs text-slate-500">{categoryLabel(r.category)}</p></td>
                      <td className="px-3 py-3 text-right tabular-nums">{r.quantity}</td>
                      <td className={`px-3 py-3 ${r.priority === "URGENT" ? "font-semibold text-rose-700" : ""}`}>{fmtShortDay(r.requiredBy)}{r.priority === "URGENT" && <span className="block text-[11px]">Urgent</span>}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{r.finalCost !== null ? inr(r.finalCost) : <span className="text-slate-400">{r.indicativePrice ? `~${inr(r.indicativePrice)}` : "—"}</span>}</td>
                      <td className="px-3 py-3">{fmtShortDay(r.deliveryDate)}</td>
                      <td className="px-3 py-3"><StatusPill status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "fund" && canReview && (summary
        ? <FundPlan key={summary.monthlyBudget} summary={summary} canEditBudget={Boolean(meta?.canManageProcurement)} onBudgetSaved={() => void load()} />
        : <EmptyState title="Fund plan unavailable" text="The fund summary could not be loaded. Refresh to try again." />)}

      {raiseOpen && <RaiseRequestModal onClose={() => setRaiseOpen(false)} onCreated={() => { setTab("mine"); void load(); }} />}
      {openId && <RequestDetailModal id={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} />}
    </div>
  );
}

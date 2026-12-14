"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Download, IndianRupee, Inbox, LayoutGrid, List, Plus, RefreshCw, Search, Wallet } from "lucide-react";
import { toast } from "sonner";
import { companyRequestsApi } from "@/lib/api";
import { confirmDialog } from "@/components/ui/confirmDialog";
import RaiseRequestModal from "./RaiseRequestModal";
import RequestDetailModal from "./RequestDetailModal";
import FundPlan from "./FundPlan";
import { BoardCard, ListRow } from "./RequestCards";
import { STAGES, StageId, TurnAction, myAction, requestsCsv, stageAmount, stageOf } from "./requestBoard";
import { CompanyRequest, FundSummary, errorMessage, inr } from "./requestMeta";

type Scope = "turn" | "mine" | "all";
type View = "board" | "list" | "fund";

/** Older delivered requests stay reachable in the list view. */
const DELIVERED_ON_BOARD = 8;

function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; text: string; icon?: React.ReactNode; count?: number }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${value === option.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
          {option.icon}{option.text}
          {Boolean(option.count) && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${option.id === "turn" ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-600"}`}>{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <Inbox className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
      <p className="mt-3 text-sm font-semibold text-slate-900">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** This month's need against the budget, and the six-month figure, in one line. */
function FundStrip({ summary, onOpen }: { summary: FundSummary; onOpen: () => void }) {
  const budget = summary.monthlyBudget;
  const need = summary.thisMonth.total;
  const over = budget > 0 && need > budget;
  return (
    <section aria-label="Funds needed" className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl border border-slate-200 bg-white px-5 py-4">
      <span className="hidden h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 sm:flex"><Wallet className="h-5 w-5" aria-hidden="true" /></span>
      <div className="grow basis-56">
        <p className="text-xs text-slate-500">Needed in {summary.thisMonth.label}</p>
        <p className="text-lg font-bold text-slate-900">{inr(need)}{budget > 0 && <span className="ml-1.5 text-sm font-medium text-slate-400">of {inr(budget)} budget</span>}</p>
        {budget > 0 && (
          <div className="mt-1.5 h-1.5 max-w-md overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Share of monthly budget" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((need / budget) * 100))}>
            <div className={`h-full rounded-full ${over ? "bg-rose-500" : "bg-indigo-500"}`} style={{ width: `${Math.min(100, (need / budget) * 100)}%` }} />
          </div>
        )}
        {over && <p className="mt-1 text-xs font-semibold text-rose-600">{inr(need - budget)} over budget</p>}
      </div>
      <div>
        <p className="text-xs text-slate-500">Next 6 months</p>
        <p className="text-lg font-bold text-slate-900">{inr(summary.next6Months.total)}</p>
        <p className="text-xs text-slate-500">{inr(summary.next6Months.committed)} committed · {inr(summary.next6Months.likely)} likely</p>
      </div>
      <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:text-indigo-800">Fund plan<ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
    </section>
  );
}

export default function CompanyRequestsView() {
  const [meta, setMeta] = useState<{ canReview: boolean; canManageProcurement: boolean } | null>(null);
  const [requests, setRequests] = useState<CompanyRequest[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [summary, setSummary] = useState<FundSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [view, setView] = useState<View>("board");
  const [stage, setStage] = useState<StageId | "open" | "any">("open");
  const [search, setSearch] = useState("");
  const [team, setTeam] = useState("ALL");
  const [raise, setRaise] = useState<{ from: CompanyRequest | null } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const today = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  const load = useCallback(async () => {
    try {
      const metaResponse = await companyRequestsApi.meta();
      const listResponse = await companyRequestsApi.list();
      const rows: CompanyRequest[] = listResponse.data.requests || [];
      setMeta(metaResponse.data);
      setRequests(rows);
      setTruncated(Boolean(listResponse.data.truncated));
      // Decided once, so finishing the last task does not move the person to another tab under their feet.
      setScope((current) => current ?? (rows.some(myAction) ? "turn" : metaResponse.data.canReview && !rows.some((r) => r.isOwner) ? "all" : "mine"));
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
  const activeScope: Scope = canReview ? scope ?? "mine" : "mine";
  const activeView: View = view === "fund" && !canReview ? "board" : view;
  const teams = useMemo(() => Array.from(new Set(requests.map((r) => r.team))).sort(), [requests]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (activeScope === "turn" && !myAction(r)) return false;
      if (activeScope === "mine" && !r.isOwner) return false;
      if (team !== "ALL" && r.team !== team) return false;
      return !q || `${r.particulars} ${r.requesterName} ${r.reference}`.toLowerCase().includes(q);
    });
  }, [requests, activeScope, team, search]);

  const listed = useMemo(() => shown.filter((r) => {
    const id = stageOf(r.status);
    if (stage === "any") return true;
    if (stage === "open") return activeScope === "turn" || (id !== "delivered" && id !== "closed");
    return id === stage;
  }), [shown, stage, activeScope]);

  const act = async (r: CompanyRequest, action: TurnAction) => {
    if (action.kind === "cost") { setOpenId(r.id); return; }
    const confirm = action.kind === "order"
      ? { title: `Mark ${r.reference} as ordered?`, message: `${r.requesterName} will be told that ${r.particulars} is on the way.`, confirmLabel: "Mark ordered" }
      : action.kind === "deliver"
        ? { title: `Confirm delivery of ${r.reference}?`, message: `This closes the request for ${r.particulars}.`, confirmLabel: "Confirm delivery" }
        : null;
    if (confirm && !(await confirmDialog({ ...confirm, tone: "primary" }))) return;
    setBusyId(r.id);
    try {
      if (action.kind === "approve") await companyRequestsApi.decide(r.id, { decision: "APPROVE" });
      else await companyRequestsApi.advance(r.id, { to: action.kind === "order" ? "ORDERED" : "DELIVERED" });
      toast.success(`${r.reference} ${action.kind === "approve" ? "approved" : action.kind === "order" ? "marked as ordered" : "delivered"}`);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "That did not work. Please try again."));
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["﻿", requestsCsv(activeView === "list" ? listed : shown)], { type: "text/csv;charset=utf-8" }));
    link.download = `Clocked_requests_${today}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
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

  const card = (r: CompanyRequest) => ({ r, today, busy: busyId === r.id, onOpen: () => setOpenId(r.id), onAct: act });
  const raiseButton = (
    <button onClick={() => setRaise({ from: null })} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"><Plus className="h-4 w-4" />Raise a request</button>
  );
  const columns = STAGES.filter((s) => s.id !== "closed" && !(activeScope === "turn" && s.id === "delivered"));
  const closedCount = shown.filter((r) => stageOf(r.status) === "closed").length;
  const openList = (next: StageId) => { setStage(next); setView("list"); };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Equipment &amp; purchase requests</h2>
          <p className="mt-1 text-sm text-slate-500">Raise → team lead approves → admin adds cost and date → order → delivery.</p>
        </div>
        {raiseButton}
      </header>

      {canReview && summary && activeView !== "fund" && <FundStrip summary={summary} onOpen={() => setView("fund")} />}

      <div className="flex flex-wrap items-center gap-2">
        {canReview && activeView !== "fund" && (
          <Segmented<Scope>
            label="Whose requests"
            value={activeScope}
            onChange={setScope}
            options={[
              { id: "turn", text: "My turn", count: requests.filter(myAction).length },
              { id: "mine", text: "Raised by me", count: requests.filter((r) => r.isOwner).length },
              { id: "all", text: "All requests" },
            ]}
          />
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {activeView !== "fund" && (
            <>
              <div className="relative w-52"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search item or person" aria-label="Search requests" className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100" /></div>
              {canReview && teams.length > 1 && (
                <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Filter by team" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
                  <option value="ALL">All teams</option>
                  {teams.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              )}
              {canReview && <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><Download className="h-4 w-4" />Export</button>}
            </>
          )}
          <Segmented<View>
            label="Layout"
            value={activeView}
            onChange={setView}
            options={[
              { id: "board", text: "Board", icon: <LayoutGrid className="h-4 w-4" /> },
              { id: "list", text: "List", icon: <List className="h-4 w-4" /> },
              ...(canReview ? [{ id: "fund" as View, text: "Fund plan", icon: <IndianRupee className="h-4 w-4" /> }] : []),
            ]}
          />
        </div>
      </div>

      {truncated && <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800"><AlertTriangle className="h-4 w-4" />Showing the latest 500 requests.</p>}

      {activeView === "fund" ? (
        summary
          ? <FundPlan key={summary.monthlyBudget} summary={summary} canEditBudget={Boolean(meta?.canManageProcurement)} onBudgetSaved={() => void load()} />
          : <Empty title="Fund plan unavailable" text="The fund summary could not be loaded. Refresh to try again." />
      ) : activeScope === "turn" && !requests.some(myAction) ? (
        <Empty title="You're all caught up" text="Requests waiting for your approval, costing, ordering or delivery confirmation appear here." />
      ) : activeScope === "mine" && !requests.some((r) => r.isOwner) ? (
        <Empty title="You haven't raised any requests" text="Raise one when you need a device, software or furniture, and follow every step here." action={raiseButton} />
      ) : activeView === "board" ? (
        <>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {columns.map((column) => {
              const rows = shown.filter((r) => stageOf(r.status) === column.id)
                // Urgent first, then whatever is needed soonest.
                .sort((a, b) => Number(b.priority === "URGENT") - Number(a.priority === "URGENT") || (a.requiredBy || "9999").localeCompare(b.requiredBy || "9999"));
              const visible = column.id === "delivered" ? rows.slice(0, DELIVERED_ON_BOARD) : rows;
              const amount = stageAmount(rows);
              return (
                <section key={column.id} aria-label={column.title} className="w-[216px] grow rounded-2xl bg-slate-100/80 p-2">
                  <div className={`mx-1 h-1 rounded-full ${column.bar}`} aria-hidden="true" />
                  <header className="px-1.5 pb-2 pt-2">
                    <h3 className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900">{column.title}<span className="rounded-full bg-white px-2 text-xs text-slate-600">{rows.length}</span></h3>
                    <p className="text-[11px] text-slate-500">{column.owner}{amount.total > 0 && ` · ${amount.estimated ? "~" : ""}${inr(amount.total)}`}</p>
                  </header>
                  {rows.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">Nothing here</p>
                  ) : (
                    <ul className="space-y-2">{visible.map((r) => <BoardCard key={r.id} {...card(r)} />)}</ul>
                  )}
                  {rows.length > visible.length && <button type="button" onClick={() => openList(column.id)} className="mt-2 w-full text-xs font-semibold text-indigo-600">{rows.length - visible.length} more in list</button>}
                </section>
              );
            })}
          </div>
          {closedCount > 0 && <button type="button" onClick={() => openList("closed")} className="text-sm font-medium text-slate-500 hover:text-slate-800">{closedCount} rejected or cancelled · view</button>}
        </>
      ) : (
        <>
          <div role="group" aria-label="Filter by stage" className="flex flex-wrap gap-2">
            {[{ id: "open" as const, title: activeScope === "turn" ? "All waiting on me" : "All open" }, ...(activeScope === "turn" ? [] : STAGES), { id: "any" as const, title: "Everything" }].map((item) => {
              if (activeScope === "turn" && item.id === "any") return null;
              const count = item.id === "any" ? shown.length
                : item.id === "open" ? shown.filter((r) => activeScope === "turn" || !["delivered", "closed"].includes(stageOf(r.status))).length
                  : shown.filter((r) => stageOf(r.status) === item.id).length;
              const on = stage === item.id;
              return (
                <button key={item.id} type="button" aria-pressed={on} onClick={() => setStage(item.id)} className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300"}`}>
                  {item.title}<span className={on ? "text-white/80" : "text-slate-400"}>{count}</span>
                </button>
              );
            })}
          </div>
          {listed.length === 0
            ? <Empty title="No requests match" text="Try another stage, team or search." />
            : <ul className="overflow-hidden rounded-2xl border border-slate-200 bg-white">{listed.map((r) => <ListRow key={r.id} {...card(r)} />)}</ul>}
        </>
      )}

      {raise && <RaiseRequestModal initial={raise.from} onClose={() => setRaise(null)} onCreated={() => { setScope("mine"); setView("board"); void load(); }} />}
      {openId && <RequestDetailModal id={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} onRaiseAgain={(from) => { setOpenId(null); setRaise({ from }); }} />}
    </div>
  );
}

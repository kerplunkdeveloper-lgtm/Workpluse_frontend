"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowRight, BookOpen, CalendarDays, Check, CheckCircle2, Clock, ShieldCheck, X, XCircle } from "lucide-react";

export type Insight = { tool: string; data: Record<string, any> };
export type PendingAction = { token: string; tool: string; title: string; details: { label: string; value: string }[]; expiresAt: string; status?: "OPEN" | "CLOSED" };
export type ActionResult = { status: "DONE" | "FAILED" | "CANCELLED" | "EXPIRED"; title: string; error?: string };

const label = (value: string) => String(value || "").replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const day = (value?: string) => (value ? String(value).slice(0, 10) : "");
const Card = ({ title, tone = "indigo", icon, children }: { title: string; tone?: "indigo" | "amber" | "emerald" | "rose" | "slate"; icon?: ReactNode; children: ReactNode }) => {
  const tones = { indigo: "border-indigo-100 bg-indigo-50/60 text-indigo-900", amber: "border-amber-100 bg-amber-50/70 text-amber-900", emerald: "border-emerald-100 bg-emerald-50/70 text-emerald-900", rose: "border-rose-100 bg-rose-50/70 text-rose-900", slate: "border-slate-200 bg-slate-50 text-slate-900" };
  return <div className={`mt-2 rounded-xl border p-2.5 text-xs ${tones[tone]}`}><p className="mb-1.5 flex items-center gap-1.5 font-semibold">{icon}{title}</p><div className="text-slate-700">{children}</div></div>;
};
const Tiles = ({ items }: { items: [string, unknown][] }) => (
  <div className="grid grid-cols-2 gap-1.5">{items.filter(([, value]) => value !== null && value !== undefined && value !== "").map(([name, value]) => <div key={name} className="rounded-lg bg-white px-2 py-1"><span className="text-slate-400">{name}</span><span className="ml-1 font-semibold text-slate-700">{String(value)}</span></div>)}</div>
);

type ApprovalHandler = (args: { type: string; requestId: string; status: "APPROVED" | "REJECTED"; reviewNote?: string }) => Promise<void>;

function ApprovalRow({ item, onPrepare }: { item: any; onPrepare: ApprovalHandler }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const request = item.request || {};
  const when = day(request.startDate || request.date || request.plannedDate || request.shootDate);
  const run = async (status: "APPROVED" | "REJECTED") => {
    setBusy(true);
    try { await onPrepare({ type: item.type, requestId: item.id, status, reviewNote: status === "REJECTED" ? note.trim() : undefined }); setRejecting(false); }
    finally { setBusy(false); }
  };
  return <li className="rounded-lg bg-white px-2 py-1.5">
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0"><p className="truncate font-semibold text-slate-800">{item.employee?.name || "Employee"} <span className="font-normal text-slate-400">{item.employee?.code}</span></p><p className="truncate text-[11px] text-slate-500">{label(item.type)}{when ? ` · ${when}` : ""}{request.leaveType?.name ? ` · ${request.leaveType.name}` : ""}{request.amount != null ? ` · ${request.amount}` : ""}</p></div>
      {!rejecting && <div className="flex shrink-0 gap-1"><button disabled={busy} onClick={() => void run("APPROVED")} className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50">Approve</button><button disabled={busy} onClick={() => setRejecting(true)} className="rounded-md border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 disabled:opacity-50">Reject</button></div>}
    </div>
    {rejecting && <div className="mt-1.5 flex gap-1"><input autoFocus value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} placeholder="Reason for rejecting (required)" className="min-w-0 flex-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] outline-none focus:border-rose-300" /><button disabled={busy || note.trim().length < 3} onClick={() => void run("REJECTED")} className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40">Reject</button><button onClick={() => setRejecting(false)} className="rounded-md px-1.5 text-slate-400" aria-label="Back"><X className="h-3.5 w-3.5" /></button></div>}
  </li>;
}

export function InsightCard({ insight, onPrepareApproval }: { insight: Insight; onPrepareApproval?: ApprovalHandler }) {
  const data = insight.data || {};
  switch (insight.tool) {
    case "getDailyExceptionBriefing": {
      const counts = data.counts || {};
      return <Card title="Human review queue" tone="amber" icon={<AlertTriangle className="h-3.5 w-3.5" />}><p>{counts.total || 0} item(s): {counts.missingPunches || 0} missing punch-out(s), {counts.lateArrivals || 0} late arrival(s), {counts.pendingCorrections || 0} correction(s), {counts.securityReviews || 0} security review(s).</p>{counts.pendingCorrections ? <Link href="/approvals" className="mt-1.5 inline-flex items-center gap-1 font-semibold text-amber-800">Open approvals <ArrowRight className="h-3 w-3" /></Link> : null}</Card>;
    }
    case "getMyLeaveBalance": {
      const balances = data.balances || [];
      if (!balances.length) return null;
      return <Card title={`Leave balance ${data.year || ""}`} icon={<CalendarDays className="h-3.5 w-3.5" />}><div className="grid grid-cols-2 gap-1.5">{balances.map((row: any) => <div key={row.code || row.type} className="rounded-lg bg-white px-2 py-1"><p className="truncate text-slate-400">{row.type}</p><p className="font-semibold text-slate-800">{row.available} <span className="font-normal text-slate-400">of {row.allocated} left</span></p></div>)}</div>{data.pendingRequests?.length ? <p className="mt-1.5 text-[11px] text-slate-500">{data.pendingRequests.length} request(s) waiting for approval.</p> : null}</Card>;
    }
    case "getPendingApprovals": {
      const items = data.items || [];
      if (!items.length) return <Card title="Pending approvals" tone="emerald" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>Nothing is waiting for your review.</Card>;
      return <Card title={`Pending approvals (${data.total})`} icon={<ShieldCheck className="h-3.5 w-3.5" />}>
        <ul className="space-y-1">{items.slice(0, 6).map((item: any) => onPrepareApproval ? <ApprovalRow key={`${item.type}-${item.id}`} item={item} onPrepare={onPrepareApproval} /> : null)}</ul>
        <p className="mt-1.5 text-[11px] text-slate-500">Each decision asks you to confirm before anything changes.{items.length > 6 ? ` ${items.length - 6} more in ` : " "}<Link href="/approvals" className="font-semibold text-indigo-700">Approvals</Link>.</p>
      </Card>;
    }
    case "getApplicationNavigation":
      if (!data.href || data.available === false) return null;
      return <Link href={data.href} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">Open {String(data.menu?.[0] || data.title || "page")} <ArrowRight className="h-3.5 w-3.5" /></Link>;
    case "searchCompanyKnowledge":
    case "getCompanyPolicies": {
      const sources = data.sources || data.policies || [];
      if (!sources.length) return null;
      return <Card title="Sources" tone="slate" icon={<BookOpen className="h-3.5 w-3.5" />}><ul className="space-y-0.5">{sources.slice(0, 4).map((source: any) => <li key={source.id}>• {source.title}{source.category ? <span className="text-slate-400"> · {label(source.category)}</span> : null}</li>)}</ul>{insight.tool === "getCompanyPolicies" && <Link href="/company-policies" className="mt-1 inline-flex items-center gap-1 font-semibold text-indigo-700">Open policies <ArrowRight className="h-3 w-3" /></Link>}</Card>;
    }
    case "getHolidayCalendar": {
      const today = new Date().toISOString().slice(0, 10);
      const upcoming = (data.holidays || []).filter((row: any) => day(row.date) >= today).slice(0, 4);
      if (!upcoming.length) return null;
      return <Card title="Upcoming holidays" tone="emerald" icon={<CalendarDays className="h-3.5 w-3.5" />}><ul className="space-y-0.5">{upcoming.map((row: any) => <li key={`${row.name}-${row.date}`}>• {day(row.date)} — {row.name}{row.isOptional ? " (optional)" : ""}</li>)}</ul></Card>;
    }
    case "getPayrollPreCheck": {
      const counts = data.counts || {};
      return <Card title={`Payroll pre-check ${data.period?.month}/${data.period?.year}`} tone={counts.high ? "rose" : counts.total ? "amber" : "emerald"} icon={<ShieldCheck className="h-3.5 w-3.5" />}>
        <Tiles items={[["High", counts.high], ["Medium", counts.medium], ["Low", counts.low], ["Payslips", `${data.payslipsGenerated}/${data.activeEmployees}`]]} />
        {(data.issues || []).slice(0, 4).map((issue: any, index: number) => <p key={index} className="mt-1">• <span className="font-semibold">{label(issue.type)}</span>{issue.employee ? ` — ${issue.employee}` : ""}</p>)}
        <Link href="/payroll" className="mt-1.5 inline-flex items-center gap-1 font-semibold text-indigo-700">Open payroll <ArrowRight className="h-3 w-3" /></Link>
      </Card>;
    }
    case "getWorkforceKpiReport": {
      const totals = data.totals || {};
      return <Card title={`KPIs ${data.range?.from} → ${data.range?.to}`} icon={<Clock className="h-3.5 w-3.5" />}><Tiles items={[["Attendance", totals.averageAttendanceRate == null ? "—" : `${totals.averageAttendanceRate}%`], ["Late rate", totals.lateRate == null ? "—" : `${totals.lateRate}%`], ["Missing punch-out", totals.missingPunchOut], ["Overtime", `${totals.overtimeHours ?? 0} h`]]} /></Card>;
    }
    case "getAttendanceTrend": {
      const months = data.months || [];
      if (!months.length) return null;
      return <Card title="Attendance trend" icon={<Clock className="h-3.5 w-3.5" />}><div className="overflow-x-auto"><table className="w-full text-left text-[11px]"><thead className="text-slate-400"><tr><th className="pr-2 font-medium">Month</th><th className="pr-2 font-medium">Attendance</th><th className="pr-2 font-medium">Late</th><th className="pr-2 font-medium">Absent</th><th className="font-medium">OT h</th></tr></thead><tbody>{months.map((row: any) => <tr key={row.month}><td className="pr-2 font-semibold text-slate-700">{row.month}{row.partialMonth ? "*" : ""}</td><td className="pr-2">{row.averageAttendanceRate ?? "—"}%</td><td className="pr-2">{row.lateRate ?? "—"}%</td><td className="pr-2">{row.absentRecords}</td><td>{row.overtimeHours}</td></tr>)}</tbody></table></div>{months.some((row: any) => row.partialMonth) && <p className="mt-1 text-[10px] text-slate-400">* month in progress</p>}</Card>;
    }
    case "getOvertimeByDepartment": {
      const rows = (data.departments || []).slice(0, 6);
      if (!rows.length) return null;
      return <Card title={`Overtime by department (${data.totalOvertimeHours} h)`} icon={<Clock className="h-3.5 w-3.5" />}><ul className="space-y-0.5">{rows.map((row: any) => <li key={row.department}>• {row.department}: <span className="font-semibold">{row.overtimeHours} h</span>{row.overtimePay != null ? ` · ${row.overtimePay}` : ""}</li>)}</ul></Card>;
    }
    default: {
      const employee = data.employee;
      const payroll = data.payslip;
      const fields: [string, unknown][] = payroll ? [["Gross", payroll.grossSalary], ["Deductions", payroll.deductionsTotal], ["Net", payroll.netSalary], ["Status", payroll.status]]
        : insight.tool === "getMyPayrollSummary" && data.netSalary != null ? [["Gross", data.grossSalary], ["Deductions", data.deductionsTotal], ["Net", data.netSalary], ["Month", `${data.month}/${data.year}`]]
          : employee && insight.tool !== "getAttendancePunchDetails" ? [["Code", employee.employeeCode || employee.code], ["Department", employee.department], ["Branch", employee.branch], ["Status", employee.status]] : [];
      if (!fields.some(([, value]) => value !== null && value !== undefined)) return null;
      return <Card title={label(insight.tool.replace(/^get|^search/, "").replace(/([A-Z])/g, " $1").trim())}>{employee?.name && <p className="mb-1 text-slate-600">{employee.name}</p>}<Tiles items={fields} /></Card>;
    }
  }
}

export function PendingActionCard({ action, onConfirm, onCancel }: { action: PendingAction; onConfirm: () => Promise<void>; onCancel: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const closed = action.status === "CLOSED";
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    // Flip to "expired" when the server-side confirmation window closes.
    const timer = setTimeout(() => setExpired(true), Math.max(0, new Date(action.expiresAt).getTime() - Date.now()));
    return () => clearTimeout(timer);
  }, [action.expiresAt]);
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  return <div className={`mt-2 rounded-xl border p-3 text-xs ${closed ? "border-slate-200 bg-slate-50" : "border-indigo-200 bg-white shadow-sm"}`}>
    <p className="mb-2 font-semibold text-slate-900">{action.title}</p>
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">{action.details.map((row) => <div key={row.label} className="contents"><dt className="text-slate-400">{row.label}</dt><dd className="break-words font-medium text-slate-700">{row.value}</dd></div>)}</dl>
    {closed ? <p className="mt-2 text-[11px] text-slate-400">This confirmation is closed.</p>
      : expired ? <p className="mt-2 text-[11px] text-amber-700">This confirmation expired. Ask again to prepare it.</p>
        : <div className="mt-3 flex gap-2"><button disabled={busy} onClick={() => void run(onConfirm)} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"><Check className="h-3.5 w-3.5" /> Confirm</button><button disabled={busy} onClick={() => void run(onCancel)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Cancel</button></div>}
  </div>;
}

export function ActionResultBadge({ result }: { result: ActionResult }) {
  const good = result.status === "DONE";
  return <div className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold ${good ? "bg-emerald-50 text-emerald-700" : result.status === "CANCELLED" ? "bg-slate-100 text-slate-600" : "bg-rose-50 text-rose-700"}`}>{good ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}{label(result.status)}</div>;
}

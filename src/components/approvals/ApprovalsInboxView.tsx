"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import Pagination from "@/components/ui/Pagination";
import {
  correctionsApi,
  leavesApi,
  permissionsApi,
  overtimeApi,
  overtimeAllocationApi,
  expensesApi,
  compOffApi,
  dayOffWorkApi,
  shootRequestsApi,
  shootSettlementsApi,
  workFromHomeApi,
  loansApi,
  branchesApi,
  employeesApi,
} from "@/lib/api";
import {
  formatDate,
  formatTime,
  formatCurrency,
  formatDurationMinutes,
  unwrapList,
} from "@/lib/utils";
import {
  ShieldCheck,
  Clock,
  CalendarDays,
  Layers,
  Wallet,
  CheckCircle2,
  XCircle,
  Loader2,
  Search,
  Filter,
  Sparkles,
  CalendarOff,
  Clapperboard,
  Home,
  Download,
  FileDown,
  MessageSquareText,
  AlertCircle,
  HandCoins,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { confetti } from "@/lib/confetti";
import Modal from "@/components/ui/Modal";

type ApprovalCategory =
  | "CORRECTIONS"
  | "LEAVES"
  | "PERMISSIONS"
  | "OVERTIME"
  | "OT_ALLOCATIONS"
  | "EXPENSES"
  | "COMPOFF"
  | "DAYOFF"
  | "SHOOTS"
  | "SHOOT_SETTLEMENTS"
  | "WORK_FROM_HOME"
  | "LOANS";

const DAY_KIND_LABEL: Record<string, string> = {
  WEEK_OFF: "Weekly off",
  HOLIDAY: "Holiday",
  COMPANY_LEAVE: "Company leave",
};
const DAY_REASON_LABEL: Record<string, string> = {
  SHOOT: "Shoot",
  TRAVEL: "Travel",
  CLIENT_VISIT: "Client visit",
  OTHER: "Other company work",
};
type CorrectionFilter = "PENDING" | "APPROVED" | "REJECTED" | "ALL";
type RequestFilter = "PENDING" | "APPROVED" | "REJECTED" | "ALL";
type WorkflowStatus = RequestFilter;

const CORRECTION_FILTERS: { value: CorrectionFilter; label: string }[] = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "ALL", label: "All" },
];

const dayOf = (value?: string | null) =>
  value ? formatDate(String(value).slice(0, 10)) : "—";

const minutesLabel = (minutes?: number | null) => {
  return formatDurationMinutes(Number(minutes || 0));
};

const personName = (emp: any) =>
  `${emp?.firstName || ""} ${emp?.lastName || ""}`.trim() || "Unknown employee";

function OvertimeMinuteInput({
  valueMinutes,
  maxMinutes,
  onChange,
  label,
}: {
  valueMinutes: number;
  maxMinutes: number;
  onChange: (minutes: number) => void;
  label: string;
}) {
  const hours = Math.floor(Math.max(0, valueMinutes) / 60);
  const minutes = Math.max(0, valueMinutes) % 60;
  const minuteMax = Math.min(59, Math.max(0, maxMinutes - hours * 60));
  return (
    <div className="inline-flex items-center gap-1.5" aria-label={label}>
      <input
        type="number"
        min={0}
        max={Math.floor(maxMinutes / 60)}
        step={1}
        value={hours}
        onChange={(event) => {
          const nextHours = Math.max(0, Number(event.target.value) || 0);
          onChange(Math.min(maxMinutes, nextHours * 60 + minutes));
        }}
        className="w-14 rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        aria-label={`${label} hours`}
      />
      <span className="text-xs text-slate-500">hr</span>
      <input
        type="number"
        min={0}
        max={minuteMax}
        step={1}
        value={minutes}
        onChange={(event) => {
          const nextMinutes = Math.max(0, Number(event.target.value) || 0);
          onChange(Math.min(maxMinutes, hours * 60 + nextMinutes));
        }}
        className="w-14 rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        aria-label={`${label} minutes`}
      />
      <span className="text-xs text-slate-500">min</span>
    </div>
  );
}

const isShootCorrection = (correction: any) =>
  String(correction?.attendance?.wfhNote || "")
    .toUpperCase()
    .startsWith("SHOOT:");

const isPauseCorrection = (correction: any) =>
  correction?.requestedBreakMinutes != null || correction?.requestedLunchMinutes != null;

const workflowDate = (row: any, category: ApprovalCategory) => {
  const value =
    category === "CORRECTIONS"
      ? row.date || row.attendance?.date
      : category === "LEAVES"
        ? row.startDate || row.date
        : category === "PERMISSIONS"
          ? row.date
          : category === "OVERTIME"
            ? row.plannedDate || row.attendance?.date || row.date || row.createdAt
            : category === "EXPENSES"
              ? row.date || row.expenseDate || row.createdAt
              : category === "COMPOFF"
                ? row.referenceDate || row.createdAt
                : category === "SHOOT_SETTLEMENTS"
                  ? row.shootDate || row.createdAt
                  : row.date || row.createdAt;
  return String(value || "").slice(0, 10);
};

const workflowEmployee = (row: any) =>
  row.employee || row.compOffBalance?.employee || row.attendance?.employee;

const workflowSearchText = (row: any) =>
  [
    personName(workflowEmployee(row)),
    workflowEmployee(row)?.employeeCode,
    row.reason,
    row.note,
    row.title,
    row.category,
    row.shootName,
    row.location,
    row.leaveType?.name,
    row.reasonType,
    row.shootRequest?.shootName,
    row.shootRequest?.location,
    row.employeeNote,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

const matchesWorkflowStatus = (row: any, status: WorkflowStatus) => {
  if (status === "ALL") return true;
  const rowStatus = String(row.status || "PENDING").toUpperCase();
  return status === "PENDING"
    ? ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(rowStatus)
    : rowStatus === status;
};

const APPROVAL_LABELS: Record<ApprovalCategory, string> = {
  CORRECTIONS: "Attendance correction",
  LEAVES: "Leave request",
  PERMISSIONS: "Permission request",
  OVERTIME: "Overtime request",
  OT_ALLOCATIONS: "Monthly overtime choice",
  EXPENSES: "Expense claim",
  COMPOFF: "Comp-off request",
  DAYOFF: "Day-off work",
  SHOOTS: "Shoot request",
  SHOOT_SETTLEMENTS: "Shoot settlement",
  WORK_FROM_HOME: "Work-from-home request",
  LOANS: "Loan / advance request",
};

const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const leaveTypeLabel = (row: any) =>
  row.leaveType?.name || row.leaveType?.code || row.leaveTypeName || "Leave type unavailable";
const leavePeriodLabel = (row: any) =>
  row.halfDayPeriod
    ? `${row.halfDayPeriod === "MORNING" ? "Morning" : "Afternoon"} half day`
    : `${Number(row.totalDays || 1)} day${Number(row.totalDays || 1) === 1 ? "" : "s"}`;
const leaveBalanceDays = (row: any, key: "paidRemainingDays" | "unpaidRemainingDays" | "unpaidTakenDays") => {
  const directKey = key === "paidRemainingDays" ? "paidLeaveRemainingDays" : key === "unpaidTakenDays" ? "unpaidLeaveTakenDays" : "unpaidLeaveRemainingDays";
  const value = Number(row.leaveBalance?.[key] ?? row[directKey]);
  return Number.isFinite(value) ? value : 0;
};

/** Date and time a request was filed or decided, in India time. */
const stampOf = (value?: string) =>
  value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "";

function LeaveBalanceCell({ leave }: { leave: any }) {
  return (
    <td className="px-4 py-4">
      <div className="grid min-w-[132px] grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-lg bg-emerald-50 px-2 py-1.5 text-emerald-700">
          <span className="block text-[9px] font-bold uppercase tracking-wide text-emerald-600/80">Paid</span>
          <span className="font-bold tabular-nums">{leaveBalanceDays(leave, "paidRemainingDays")} d</span>
        </div>
        <div className="rounded-lg bg-slate-100 px-2 py-1.5 text-slate-700">
          <span className="block text-[9px] font-bold uppercase tracking-wide text-slate-500">Unpaid taken</span>
          <span className="font-bold tabular-nums">{leaveBalanceDays(leave, "unpaidTakenDays")} d</span>
        </div>
      </div>
    </td>
  );
}
const approvalDetail = (row: any, category: ApprovalCategory) => {
  if (category === "LEAVES") return `${leaveTypeLabel(row)} · ${leavePeriodLabel(row)} · ${row.reason || "No reason"}`;
  if (category === "PERMISSIONS") return `${Number(row.hours || 0)}h · ${row.reason || "No reason"}`;
  if (category === "OVERTIME") return `${minutesLabel(row.requestedMinutes)} · ${row.reason || "No reason"}`;
  if (category === "EXPENSES") return `${row.title || "Claim"} · ${formatCurrency(Number(row.amount || 0))}`;
  if (category === "COMPOFF") return `${Number(row.days || 0)} day(s) · ${row.reason || "No reason"}`;
  if (category === "SHOOTS") return `${row.shootName || "Shoot"} · ${row.location || "No location"} · ${Number(row.travelHours || 0)}h Travel OT on approval`;
  if (category === "SHOOT_SETTLEMENTS") return `${row.shootRequest?.shootName || "Shoot settlement"} · ${minutesLabel(row.shootMinutes)} shoot · ${minutesLabel(row.travelMinutes)} travel · ${row.employeeNote || "No note"}`;
  if (category === "WORK_FROM_HOME") return `${row.reason || "No reason"}`;
  if (category === "LOANS") return `${row.type === "LOAN" ? "Loan" : "Advance"} - ${formatCurrency(Number(row.amount || 0))} - recovery ${formatCurrency(Number(row.monthlyRecovery || 0))}/month`;
  if (category === "DAYOFF") return `${DAY_KIND_LABEL[row.dayKind] || "Day off"} · ${DAY_REASON_LABEL[row.reasonType] || row.reasonType || ""} · ${row.note || "No details"}`;
  if (isPauseCorrection(row)) {
    const pauses = [
      row.requestedBreakMinutes != null ? `Break ${row.requestedBreakMinutes} min` : null,
      row.requestedLunchMinutes != null ? `Lunch ${row.requestedLunchMinutes} min` : null,
    ].filter(Boolean).join(" · ");
    const punches = row.requestedCheckIn || row.requestedCheckOut
      ? ` · In ${row.requestedCheckIn ? formatTime(row.requestedCheckIn) : "—"} / Out ${row.requestedCheckOut ? formatTime(row.requestedCheckOut) : "—"}`
      : "";
    return `${pauses}${punches} · ${row.reason || "No reason"}`;
  }
  return `${row.requestedCheckIn ? formatTime(row.requestedCheckIn) : "—"} / ${row.requestedCheckOut ? formatTime(row.requestedCheckOut) : "—"} · ${row.reason || "No reason"}`;
};

const downloadApprovalCsv = (rows: any[], category: ApprovalCategory) => {
  const lines = [
    ["Employee", "Employee Code", "Workflow", "Date", "Status", "Paid leave remaining", "Unpaid leave taken", "Details"].map(csvCell).join(","),
    ...rows.map((row) => [
      personName(workflowEmployee(row)),
      workflowEmployee(row)?.employeeCode || "—",
      APPROVAL_LABELS[category],
      workflowDate(row, category) || "—",
      row.status || "PENDING",
      category === "LEAVES" ? leaveBalanceDays(row, "paidRemainingDays") : "",
      category === "LEAVES" ? leaveBalanceDays(row, "unpaidTakenDays") : "",
      approvalDetail(row, category),
    ].map(csvCell).join(",")),
  ];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", lines.join("\n")], { type: "text/csv;charset=utf-8" }));
  link.download = `Clocked_Approvals_${category.toLowerCase()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
};

const printApprovalPdf = (rows: any[], category: ApprovalCategory) => {
  const esc = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const body = rows.length
    ? rows.map((row, index) => `<tr><td>${index + 1}</td><td><b>${esc(personName(workflowEmployee(row)))}</b><br><span>${esc(workflowEmployee(row)?.employeeCode || "—")}</span></td><td>${esc(workflowDate(row, category) || "—")}</td><td>${esc(row.status || "PENDING")}</td><td>${esc(approvalDetail(row, category))}</td></tr>`).join("")
    : `<tr><td colspan="5" class="empty">No approval requests match these filters.</td></tr>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(APPROVAL_LABELS[category])}</title><style>@page{size:A4 landscape;margin:12mm}body{font:12px Arial;color:#0f172a}header{border-bottom:2px solid #4f46e5;margin-bottom:16px;padding-bottom:10px}h1{margin:0 0 4px;font-size:20px}p{margin:0;color:#64748b}table{width:100%;border-collapse:collapse}th{background:#eef2ff;text-align:left;font-size:10px;text-transform:uppercase}th,td{padding:7px;border-bottom:1px solid #e2e8f0;vertical-align:top}td span{color:#64748b;font-size:10px}.empty{text-align:center;color:#94a3b8;padding:18px}</style></head><body><header><h1>${esc(APPROVAL_LABELS[category])}</h1><p>Clocked approvals · Generated ${esc(new Date().toLocaleString("en-IN"))} · ${rows.length} request(s)</p></header><table><thead><tr><th>#</th><th>Employee</th><th>Date</th><th>Status</th><th>Details</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) { frame.remove(); throw new Error("Could not prepare the PDF."); }
  doc.open(); doc.write(html); doc.close();
  win.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 1000));
  setTimeout(() => { win.focus(); win.print(); }, 250);
};

function StatusBadge({ status }: { status?: string }) {
  const tone =
    status === "APPROVED"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : status === "REJECTED"
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-amber-200 bg-amber-50 text-amber-700";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${tone}`}
    >
      {status ? status.charAt(0) + status.slice(1).toLowerCase() : "Pending"}
    </span>
  );
}

function PersonCell({ emp }: { emp: any }) {
  return (
    <td className="px-4 py-4">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-xs font-bold text-indigo-700">
          {personName(emp).split(" ").filter(Boolean).slice(0, 2).map((part: string) => part[0]).join("").toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{personName(emp)}</p>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {emp?.department?.name || emp?.employeeCode || "—"}
          </p>
        </div>
      </div>
    </td>
  );
}

function ReasonCell({ text }: { text?: string | null }) {
  const reason = String(text || "No reason provided");
  return (
    <td className="px-4 py-4">
      <div className="group relative max-w-[260px]">
        <p className="truncate text-xs leading-5 text-slate-700" title={reason}>
          {reason}
        </p>
        <div
          role="tooltip"
          className="pointer-events-none invisible absolute bottom-full left-0 z-30 mb-2 w-[min(360px,calc(100vw-3rem))] rounded-xl bg-slate-950 px-3 py-2 text-xs leading-5 text-white opacity-0 shadow-xl transition-all duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
        >
          {reason}
          <span className="absolute -bottom-1 left-5 h-2 w-2 rotate-45 bg-slate-950" />
        </div>
      </div>
    </td>
  );
}

function ActionCell({
  onApprove,
  onReject,
}: {
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <td className="whitespace-nowrap px-4 py-4 text-right">
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onApprove}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:-translate-y-px hover:bg-emerald-500 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
        </button>
        <button
          type="button"
          onClick={onReject}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:-translate-y-px hover:bg-rose-100 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30"
        >
          <XCircle className="h-3.5 w-3.5" /> Reject
        </button>
      </div>
    </td>
  );
}

function TableShell({
  heads,
  children,
}: {
  heads: string[];
  children: React.ReactNode;
}) {
  return (
    <div
      className="wp-cards overflow-x-auto rounded-2xl lg:border lg:border-slate-200/80"
      style={Object.fromEntries(heads.map((head, i) => [`--h${i + 1}`, JSON.stringify(head)])) as React.CSSProperties}
    >
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="bg-slate-50/90 text-[10px] uppercase tracking-[0.14em] text-slate-500">
          <tr>
            {heads.map((head, i) => (
              <th
                key={head}
                className={`px-4 py-3 font-semibold ${i === heads.length - 1 ? "text-right" : ""}`}
              >
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">{children}</tbody>
      </table>
    </div>
  );
}

const rowClass = "align-middle transition-colors hover:bg-indigo-50/[0.32]";

export default function ApprovalsInboxView() {
  const searchParams = useSearchParams();
  const requestedTab = String(
    searchParams?.get("tab") || "",
  ).toUpperCase() as ApprovalCategory;
  const requestedStatus = String(
    searchParams?.get("status") || "",
  ).toUpperCase() as RequestFilter;
  const [activeTab, setActiveTab] = useState<ApprovalCategory>(() =>
    [
      "CORRECTIONS",
      "LEAVES",
      "PERMISSIONS",
      "OVERTIME",
      "EXPENSES",
      "COMPOFF",
      "DAYOFF",
      "SHOOTS",
      "WORK_FROM_HOME",
      "LOANS",
    ].includes(requestedTab)
      ? requestedTab
      : "CORRECTIONS",
  );
  const [corrFilter, setCorrFilter] = useState<CorrectionFilter>("PENDING");
  const [requestFilter, setRequestFilter] = useState<RequestFilter>(() =>
    ["PENDING", "APPROVED", "REJECTED", "ALL"].includes(requestedStatus)
      ? requestedStatus
      : "ALL",
  );
  const [corrRows, setCorrRows] = useState<any[]>([]);
  const [corrCounts, setCorrCounts] = useState<Record<string, number>>({});
  const [corrLoading, setCorrLoading] = useState(false);
  const [corrSearch, setCorrSearch] = useState("");
  const [workflowSearch, setWorkflowSearch] = useState("");
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus>("ALL");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [branchOptions, setBranchOptions] = useState<any[]>([]);
  const [employeeBranchMap, setEmployeeBranchMap] = useState<Record<string, string | null>>({});
  const [workflowFrom, setWorkflowFrom] = useState("");
  const [workflowTo, setWorkflowTo] = useState("");
  const [approvalPage, setApprovalPage] = useState(1);
  const [approvalPageSize, setApprovalPageSize] = useState(10);

  // Always return to the first page when the employee list changes context.
  // This keeps the leave table from opening on an empty later page after a
  // status, search, branch, or date filter is changed.
  useEffect(() => {
    setApprovalPage(1);
  }, [activeTab, requestFilter, workflowSearch, workflowStatus, branchFilter, workflowFrom, workflowTo]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [permissions, setPermissions] = useState<any[]>([]);
  const [overtimes, setOvertimes] = useState<any[]>([]);
  const [overtimeAllocations, setOvertimeAllocations] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [compOffs, setCompOffs] = useState<any[]>([]);
  const [dayOffWork, setDayOffWork] = useState<any[]>([]);
  const [shoots, setShoots] = useState<any[]>([]);
  const [shootSettlements, setShootSettlements] = useState<any[]>([]);
  const [workFromHomeRequests, setWorkFromHomeRequests] = useState<any[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [approvedOvertimeMinutes, setApprovedOvertimeMinutes] = useState<
    Record<string, string>
  >({});
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"CSV" | "PDF" | null>(null);
  const [leaveToReject, setLeaveToReject] = useState<any | null>(null);
  const [leaveRejectReason, setLeaveRejectReason] = useState("");
  const [submittingLeaveRejection, setSubmittingLeaveRejection] = useState(false);
  const [overtimeToCorrect, setOvertimeToCorrect] = useState<any | null>(null);
  const [correctedOvertimeMinutes, setCorrectedOvertimeMinutes] = useState("");
  const [overtimeCorrectionNote, setOvertimeCorrectionNote] = useState("");
  const [submittingOvertimeCorrection, setSubmittingOvertimeCorrection] = useState(false);
  const { role } = useAuth();
  const isReviewer =
    role === "SUPER_ADMIN" ||
    role === "COMPANY_ADMIN" ||
    role === "FINANCE_PAYROLL_ADMIN" ||
    role === "MANAGER" ||
    role === "HR";

  useEffect(() => {
    if (
      [
        "CORRECTIONS",
        "LEAVES",
        "PERMISSIONS",
        "OVERTIME",
        "OT_ALLOCATIONS",
        "EXPENSES",
        "COMPOFF",
        "DAYOFF",
        "SHOOTS",
        "WORK_FROM_HOME",
        "LOANS",
      ].includes(requestedTab)
    )
      setActiveTab(requestedTab);
    if (["PENDING", "APPROVED", "REJECTED", "ALL"].includes(requestedStatus))
      setRequestFilter(requestedStatus);
  }, [requestedStatus, requestedTab]);

  const pendingCorrections = corrCounts.PENDING ?? 0;

  /** Regularization requests for the chosen status, with per-status counts for the filter chips. */
  const loadCorrections = async (filter: CorrectionFilter = corrFilter) => {
    setCorrLoading(true);
    try {
      const res = await correctionsApi.getCorrections({
        status: filter,
        limit: 500,
      });
      setCorrRows(unwrapList(res));
      if (res?.counts) setCorrCounts(res.counts);
    } catch {
      toast.error("Could not load regularization requests.");
    } finally {
      setCorrLoading(false);
    }
  };

  const loadAllPending = async () => {
    setLoading(true);
    try {
      const [
        ,
        leaveRes,
        permissionRes,
        otRes,
        otAllocationRes,
        expRes,
        compRes,
        dayOffRes,
        shootRes,
        shootSettlementRes,
        wfhRes,
        loanRes,
        branchRes,
        employeeRes,
      ] = await Promise.allSettled([
        loadCorrections(),
        leavesApi.getAllLeaves({ status: "ALL", limit: 200 }),
        isReviewer
          ? permissionsApi.list({ status: "ALL" })
          : permissionsApi.my(),
        isReviewer ? overtimeApi.getAll({ status: "ALL" }) : overtimeApi.getMy(),
        isReviewer ? overtimeAllocationApi.getAll({ status: "ALL" }) : Promise.resolve(null),
        expensesApi.getAllClaims(),
        isReviewer ? compOffApi.getAll() : compOffApi.getHistory(),
        dayOffWorkApi.getRequests({ status: "ALL" }),
        isReviewer
          ? shootRequestsApi.getAll({ status: "ALL" })
          : shootRequestsApi.getMine(),
        isReviewer
          ? shootSettlementsApi.getAll("ALL")
          : shootSettlementsApi.getMine(),
        isReviewer
          ? workFromHomeApi.getAll({ status: "ALL" })
          : Promise.resolve(null),
        isReviewer ? loansApi.list() : Promise.resolve(null),
        isReviewer ? branchesApi.list() : Promise.resolve(null),
        isReviewer ? employeesApi.list({ limit: 500 }) : Promise.resolve(null),
      ]);

      if (leaveRes.status === "fulfilled") {
        setLeaves(unwrapList(leaveRes.value));
      }
      if (permissionRes.status === "fulfilled")
        setPermissions(unwrapList(permissionRes.value));
      if (otRes.status === "fulfilled") {
        setOvertimes(unwrapList(otRes.value));
      }
      if (otAllocationRes.status === "fulfilled" && otAllocationRes.value)
        setOvertimeAllocations(unwrapList(otAllocationRes.value));
      if (expRes.status === "fulfilled") {
        setExpenses(unwrapList(expRes.value));
      }
      if (compRes.status === "fulfilled")
        setCompOffs(unwrapList(compRes.value));
      if (dayOffRes.status === "fulfilled")
        setDayOffWork(unwrapList(dayOffRes.value));
      if (shootRes.status === "fulfilled")
        setShoots(unwrapList(shootRes.value));
      if (shootSettlementRes.status === "fulfilled")
        setShootSettlements(unwrapList(shootSettlementRes.value));
      if (wfhRes.status === "fulfilled" && wfhRes.value)
        setWorkFromHomeRequests(unwrapList(wfhRes.value));
      if (loanRes.status === "fulfilled" && loanRes.value)
        setLoans(unwrapList(loanRes.value));
      if (branchRes.status === "fulfilled" && branchRes.value)
        setBranchOptions(unwrapList(branchRes.value));
      if (employeeRes.status === "fulfilled" && employeeRes.value) {
        const branchMap: Record<string, string | null> = {};
        unwrapList(employeeRes.value).forEach((employee: any) => {
          branchMap[employee.id] = employee.branchId || employee.branch?.id || null;
        });
        setEmployeeBranchMap(branchMap);
      }
    } catch (err) {
      console.error("Failed to load approvals inbox:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReviewer]);

  const changeCorrectionFilter = (filter: CorrectionFilter) => {
    setCorrFilter(filter);
    loadCorrections(filter);
  };

  const workflowBranchId = (row: any) => {
    const employee = workflowEmployee(row);
    return employee?.branchId || employee?.branch?.id || employeeBranchMap[employee?.id] || "UNASSIGNED";
  };

  const filterWorkflowRows = (rows: any[], category: ApprovalCategory) =>
    rows.filter((row) => {
      const date = workflowDate(row, category);
      const search = workflowSearch.trim().toLowerCase();
      return (
        matchesWorkflowStatus(row, workflowStatus) &&
        (branchFilter === "ALL" || workflowBranchId(row) === branchFilter) &&
        (!search || workflowSearchText(row).includes(search)) &&
        (!workflowFrom || !date || date >= workflowFrom) &&
        (!workflowTo || !date || date <= workflowTo)
      );
    });

  const visibleCorrections = useMemo(() => {
    const q = corrSearch.trim().toLowerCase();
    return filterWorkflowRows(corrRows, "CORRECTIONS").filter((c) =>
      !q || `${personName(c.employee)} ${c.employee?.employeeCode || ""} ${c.reason || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [corrRows, corrSearch, workflowSearch, workflowStatus, branchFilter, employeeBranchMap, workflowFrom, workflowTo]);

  const review = async (
    toastId: string,
    loadingText: string,
    successText: (status: string) => string,
    run: () => Promise<any>,
    status: "APPROVED" | "REJECTED",
    after: () => Promise<unknown> | void = loadAllPending,
    celebrate = false,
  ) => {
    toast.loading(loadingText, { id: toastId });
    try {
      const res = await run();
      toast.dismiss(toastId);
      if (res?.success) {
        toast.success(successText(status));
        if (celebrate) confetti({ particleCount: 50, spread: 50 });
        await after();
      } else {
        toast.error(res?.message || "Action failed");
      }
    } catch (err: any) {
      toast.dismiss(toastId);
      toast.error(
        err.response?.data?.message || err.message || "Action failed",
      );
      // Another reviewer may have changed the request after this inbox loaded.
      // A 409 means our cached row is stale, so reload it and show its real status.
      if (Number(err?.response?.status || err?.status) === 409) await after();
    }
  };

  const handleReviewCorrection = (
    id: string,
    status: "APPROVED" | "REJECTED",
  ) =>
    review(
      "corr-act",
      "Processing regularization decision...",
      (s) => `Attendance record updated and marked as ${s}!`,
      () =>
        correctionsApi.review(id, {
          status,
          reviewNote: `Decision by HR or admin (${status})`,
        }),
      status,
      () => loadCorrections(),
      true,
    );

  const handleReviewPermission = (
    id: string,
    status: "APPROVED" | "REJECTED",
  ) =>
    review(
      "permission-act",
      "Processing permission approval...",
      (s) => `Permission request ${s.toLowerCase()}!`,
      () =>
        permissionsApi.review(id, {
          status,
          note: "Reviewed in approvals inbox",
        }),
      status,
    );

  const handleReviewLeave = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "leave-act",
      "Processing leave review...",
      (s) => `Leave request ${s}!`,
      () =>
        leavesApi.review(id, {
          status,
          reviewNote: status === "APPROVED" ? "Approved by HR or admin." : undefined,
        }),
      status,
      loadAllPending,
      true,
    );

  const openLeaveRejection = (leave: any) => {
    setLeaveToReject(leave);
    setLeaveRejectReason("");
  };

  const submitLeaveRejection = async (event: React.FormEvent) => {
    event.preventDefault();
    const reason = leaveRejectReason.trim();
    if (!leaveToReject || !reason) return;
    setSubmittingLeaveRejection(true);
    try {
      const res = await leavesApi.review(leaveToReject.id, {
        status: "REJECTED",
        reviewNote: reason,
      });
      if (!res?.success) throw new Error(res?.message || "Could not reject leave request");
      toast.success("Leave rejected and reason sent to the employee.");
      setLeaveToReject(null);
      setLeaveRejectReason("");
      await loadAllPending();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not reject leave request");
    } finally {
      setSubmittingLeaveRejection(false);
    }
  };

  const handleReviewOvertime = (
    id: string,
    status: "APPROVED" | "REJECTED",
    requestedMinutes?: number,
  ) =>
    review(
      "ot-act",
      "Processing overtime approval...",
      (s) => `Overtime request ${s}!`,
      () => {
        const requested = Number(requestedMinutes || 0);
        const numericApprovedMinutes = Number(approvedOvertimeMinutes[id] ?? requested);
        if (
          status === "APPROVED" &&
          (!Number.isInteger(numericApprovedMinutes) ||
            numericApprovedMinutes < 0 ||
            numericApprovedMinutes > requested)
        ) {
          throw new Error(
            `Approved time must be between 0 min and ${minutesLabel(requested)}.`,
          );
        }
        const approvedMinutes =
          status === "APPROVED" ? numericApprovedMinutes : undefined;
        return overtimeApi.review(id, {
          status,
          approvedMinutes,
          reviewNote: "Reviewed by HR or admin",
        });
      },
      status,
    );

  const openOvertimeCorrection = (request: any) => {
    setOvertimeToCorrect(request);
    setCorrectedOvertimeMinutes(String(Number(request.approvedMinutes ?? request.requestedMinutes ?? 0)));
    setOvertimeCorrectionNote("");
  };

  const submitOvertimeCorrection = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!overtimeToCorrect) return;
    const requestedMinutes = Number(overtimeToCorrect.requestedMinutes || 0);
    const minutes = Number(correctedOvertimeMinutes);
    const note = overtimeCorrectionNote.trim();
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > requestedMinutes) {
      toast.error(`Corrected time must be between 0 min and ${minutesLabel(requestedMinutes)}.`);
      return;
    }
    if (minutes === Number(overtimeToCorrect.approvedMinutes ?? overtimeToCorrect.requestedMinutes ?? 0)) {
      toast.error("Enter a different approved time to save a correction.");
      return;
    }
    if (note.length < 3) {
      toast.error("Enter a reason for this correction.");
      return;
    }
    setSubmittingOvertimeCorrection(true);
    try {
      const response = await overtimeApi.correctApproved(overtimeToCorrect.id, { approvedMinutes: minutes, reviewNote: note });
      if (!response?.success) throw new Error(response?.message || "Could not correct approved overtime");
      toast.success("Approved overtime corrected. The employee was notified.");
      setOvertimeToCorrect(null);
      await loadAllPending();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || "Could not correct approved overtime");
    } finally {
      setSubmittingOvertimeCorrection(false);
    }
  };

  const handleReviewExpense = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "exp-act",
      "Reviewing expense claim...",
      (s) => `Expense claim ${s}!`,
      () =>
        expensesApi.review(id, {
          status,
          reviewNote: "Finance review completed",
        }),
      status,
    );

  const handleReviewCompOff = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "compoff-act",
      "Reviewing comp-off request...",
      (s) => `Comp-off request ${s}!`,
      () =>
        compOffApi.review(id, {
          status,
          reviewNote: "Reviewed in approvals inbox",
        }),
      status,
    );

  const handleReviewShoot = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "shoot-act",
      "Saving shoot decision...",
      (st) => `Shoot request ${st.toLowerCase()}!`,
      () =>
        shootRequestsApi.review(id, {
          status,
          reviewNote: "Reviewed in approvals inbox",
        }),
      status,
    );

  const handleReviewShootSettlement = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "shoot-settlement-act",
      "Saving shoot settlement decision...",
      (st) => `Shoot settlement ${st.toLowerCase()}!`,
      () => shootSettlementsApi.review(id, { status, reviewNote: "Reviewed in approvals inbox" }),
      status,
    );

  const handleReviewShootSettlementOvertime = (
    id: string,
    kind: "SHOOT",
    status: "APPROVED" | "REJECTED",
    minutes: number,
  ) => {
    const reviewNote = status === "REJECTED"
      ? window.prompt(`Reason for rejecting ${kind.toLowerCase()} overtime`)
      : undefined;
    if (status === "REJECTED" && !reviewNote?.trim()) return;
    return review(
      `shoot-${kind.toLowerCase()}-ot-act`,
      `Saving ${kind.toLowerCase()} overtime decision...`,
      (st) => `Shoot overtime ${st.toLowerCase()}!`,
      () => shootSettlementsApi.reviewOvertime(id, {
        kind,
        status,
        reviewNote,
        approvedShootOtMinutes: minutes,
      }),
      status,
    );
  };

  const handleReviewWorkFromHome = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "wfh-act",
      "Saving WFH decision...",
      (st) => `Work-from-home request ${st.toLowerCase()}!`,
      () => workFromHomeApi.review(id, { status, reviewNote: "Reviewed in approvals inbox" }),
      status,
    );

  const handleReviewLoan = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "loan-act",
      "Saving loan decision...",
      (st) => `Loan / advance request ${st.toLowerCase()}!`,
      () => loansApi.review(id, { status, reviewNote: "Reviewed in approvals inbox" }),
      status,
    );

  const handleReviewDayOff = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "dayoff-act",
      "Saving your decision...",
      (st) =>
        st === "APPROVED"
          ? "Approved. The employee can punch in today."
          : "Request not approved.",
      () => dayOffWorkApi.review(id, { status }),
      status,
    );

  const totalPending =
    pendingCorrections +
    leaves.filter((row) => row.status === "PENDING").length +
    permissions.filter((row) => row.status === "PENDING").length +
    overtimes.filter((row) => row.status === "PENDING").length +
    overtimeAllocations.filter((row) => row.status === "PENDING").length +
    expenses.filter((row) => ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(String(row.status))).length +
    compOffs.filter((row) => row.status === "PENDING").length +
    dayOffWork.filter((row) => row.status === "PENDING").length +
    shoots.filter((row) => row.status === "PENDING").length +
    workFromHomeRequests.filter((row) => row.status === "PENDING").length +
    loans.filter((row) => row.status === "PENDING").length;

  const filterRequests = (rows: any[]) =>
    requestFilter === "ALL"
      ? rows
      : rows.filter((row) => String(row.status || "PENDING").toUpperCase() === requestFilter);
  const visibleLeaves = filterWorkflowRows(filterRequests(leaves), "LEAVES");
  const visiblePermissions = filterWorkflowRows(filterRequests(permissions), "PERMISSIONS");
  const visibleShoots = filterWorkflowRows(filterRequests(shoots), "SHOOTS");
  const visibleShootSettlements = filterWorkflowRows(filterRequests(shootSettlements), "SHOOT_SETTLEMENTS");
  const visibleWorkFromHome = filterWorkflowRows(filterRequests(workFromHomeRequests), "WORK_FROM_HOME");
  const visibleLoans = filterWorkflowRows(filterRequests(loans), "LOANS");
  const visibleOvertimes = filterWorkflowRows(filterRequests(overtimes), "OVERTIME");
  const visibleOvertimeAllocations = filterWorkflowRows(filterRequests(overtimeAllocations), "OT_ALLOCATIONS");
  const visibleExpenses = filterWorkflowRows(filterRequests(expenses), "EXPENSES");
  const visibleCompOffs = filterWorkflowRows(filterRequests(compOffs), "COMPOFF");
  const visibleDayOffWork = filterWorkflowRows(filterRequests(dayOffWork), "DAYOFF");
  const visibleApprovalRows = activeTab === "CORRECTIONS"
    ? visibleCorrections
    : activeTab === "LEAVES"
      ? visibleLeaves
      : activeTab === "PERMISSIONS"
        ? visiblePermissions
        : activeTab === "OVERTIME"
          ? visibleOvertimes
      : activeTab === "OT_ALLOCATIONS"
        ? visibleOvertimeAllocations
          : activeTab === "EXPENSES"
            ? visibleExpenses
            : activeTab === "COMPOFF"
              ? visibleCompOffs
              : activeTab === "DAYOFF"
                ? visibleDayOffWork
                : activeTab === "SHOOTS"
                  ? visibleShoots
                  : activeTab === "SHOOT_SETTLEMENTS"
                    ? visibleShootSettlements
                  : activeTab === "WORK_FROM_HOME"
                    ? visibleWorkFromHome
                    : visibleLoans;

  // Pagination is intentionally client-side for the inbox: the workflows are
  // already loaded together for cross-tab counts and the existing review
  // actions. Filtering happens first, then the selected workflow is paged.
  const approvalTotalPages = Math.max(1, Math.ceil(visibleApprovalRows.length / approvalPageSize));
  const safeApprovalPage = Math.min(approvalPage, approvalTotalPages);
  const approvalStart = (safeApprovalPage - 1) * approvalPageSize;
  const pageRows = <T,>(rows: T[]) => rows.slice(approvalStart, approvalStart + approvalPageSize);
  const pagedCorrections = pageRows(visibleCorrections);
  const pagedLeaves = pageRows(visibleLeaves);
  const pagedPermissions = pageRows(visiblePermissions);
  const pagedOvertimes = pageRows(visibleOvertimes);
  const pagedOvertimeAllocations = pageRows(visibleOvertimeAllocations);
  const pagedExpenses = pageRows(visibleExpenses);
  const pagedCompOffs = pageRows(visibleCompOffs);
  const pagedDayOffWork = pageRows(visibleDayOffWork);
  const pagedShoots = pageRows(visibleShoots);
  const pagedShootSettlements = pageRows(visibleShootSettlements);
  const pagedWorkFromHome = pageRows(visibleWorkFromHome);
  const pagedLoans = pageRows(visibleLoans);

  const exportApprovals = (kind: "CSV" | "PDF") => {
    setExporting(kind);
    try {
      if (kind === "CSV") downloadApprovalCsv(visibleApprovalRows, activeTab);
      else printApprovalPdf(visibleApprovalRows, activeTab);
      toast.success(kind === "CSV" ? "Approval list CSV downloaded." : "PDF print dialog opened. Choose Save as PDF.");
    } catch (error: any) {
      toast.error(error?.message || "Could not export approval list.");
    } finally {
      setExporting(null);
    }
  };
  const requestFilters: { value: RequestFilter; label: string }[] = [
    { value: "ALL", label: "All" },
    { value: "PENDING", label: "Pending" },
    { value: "APPROVED", label: "Approved" },
    { value: "REJECTED", label: "Rejected" },
  ];

  const tabs: {
    key: ApprovalCategory;
    label: string;
    icon: React.ElementType;
    count: number;
  }[] = [
    {
      key: "CORRECTIONS",
      label: "Punch & Correction Time",
      icon: Clock,
      count: pendingCorrections,
    },
    {
      key: "SHOOTS",
      label: "Shoot requests",
      icon: Clapperboard,
      count: shoots.filter((row) => row.status === "PENDING").length,
    },
    {
      key: "WORK_FROM_HOME",
      label: "Work from home",
      icon: Home,
      count: workFromHomeRequests.filter((row) => row.status === "PENDING").length,
    },
    {
      key: "LOANS",
      label: "Loans / advances",
      icon: HandCoins,
      count: loans.filter((row) => row.status === "PENDING").length,
    },
    {
      key: "LEAVES",
      label: "Leave Requests",
      icon: CalendarDays,
      count: leaves.filter((row) => row.status === "PENDING").length,
    },
    {
      key: "PERMISSIONS",
      label: "Permission approvals",
      icon: Clock,
      count: permissions.filter((row) => row.status === "PENDING").length,
    },
    {
      key: "OVERTIME",
      label: "Overtime Credits",
      icon: Layers,
      count: overtimes.filter((row) => row.status === "PENDING").length,
    },
    {
      key: "OT_ALLOCATIONS",
      label: "Monthly OT choices",
      icon: Wallet,
      count: overtimeAllocations.filter((row) => row.status === "PENDING").length,
    },
    {
      key: "EXPENSES",
      label: "Expense Claims",
      icon: Wallet,
      count: expenses.filter((row) => ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(String(row.status))).length,
    },
    {
      key: "COMPOFF",
      label: "Comp-Off",
      icon: Sparkles,
      count: compOffs.filter((row) => row.status === "PENDING").length,
    },
    {
      key: "DAYOFF",
      label: "Day-off work",
      icon: CalendarOff,
      count: dayOffWork.filter((row) => row.status === "PENDING").length,
    },
  ];

  const emptyNote = (text: string) => (
    <div className="py-12 text-center text-xs text-slate-500">{text}</div>
  );

  const handleReviewOvertimeAllocation = (id: string, status: "APPROVED" | "REJECTED") =>
    review(
      "overtime-allocation-act",
      "Saving monthly overtime choice...",
      (st) => `Monthly overtime choice ${st.toLowerCase()}!`,
      () => overtimeAllocationApi.review(id, { status, reviewNote: "Reviewed in approvals inbox" }),
      status,
    );

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="wp-dark-surface flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-5 sm:p-7">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white">
            <ShieldCheck className="h-7 w-7 text-indigo-300" />
            Approvals inbox
          </h1>
          <p className="mt-1.5 max-w-xl text-xs leading-5 text-slate-300">
            Centralized decision hub for employee regularization, shoot-time
            corrections, leave, overtime, and reimbursement requests
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isReviewer && (
            <>
              <button type="button" onClick={() => exportApprovals("CSV")} disabled={Boolean(exporting)} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50">
                <Download className="h-3.5 w-3.5" /> {exporting === "CSV" ? "Preparing…" : "Download CSV"}
              </button>
              <button type="button" onClick={() => exportApprovals("PDF")} disabled={Boolean(exporting)} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50">
                <FileDown className="h-3.5 w-3.5" /> Download PDF
              </button>
            </>
          )}
          <div className="rounded-full bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-300/30">
            <span>{totalPending} Total Requests Awaiting Review</span>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 pb-2 lg:flex-wrap lg:overflow-visible">
        {tabs.map(({ key, label, icon: Icon, count }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === key
                ? "bg-indigo-600 text-white shadow"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
            {count > 0 && (
              <span className="rounded-full bg-indigo-100 px-1.5 text-xs font-bold text-indigo-700">
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {isReviewer && (
        <section className="rounded-2xl border border-indigo-100 bg-indigo-50/45 p-4" aria-label="Approval workflow filters">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Filter className="h-4 w-4 text-indigo-600" />
              Find approval work
            </div>
            {(workflowSearch || workflowStatus !== "ALL" || branchFilter !== "ALL" || workflowFrom || workflowTo) && (
              <button
                type="button"
                onClick={() => { setWorkflowSearch(""); setWorkflowStatus("ALL"); setBranchFilter("ALL"); setWorkflowFrom(""); setWorkflowTo(""); }}
                className="text-xs font-semibold text-indigo-700 hover:text-indigo-900"
              >
                Clear filters
              </button>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-[minmax(220px,1.5fr)_minmax(150px,.8fr)_minmax(150px,.8fr)_minmax(145px,.65fr)_minmax(145px,.65fr)]">
            <label className="relative block">
              <span className="sr-only">Search approvals</span>
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" value={workflowSearch} onChange={(event) => setWorkflowSearch(event.target.value)} placeholder="Search employee, reason, request..." className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
            </label>
            <label className="block">
              <span className="sr-only">Workflow status</span>
              <select value={workflowStatus} onChange={(event) => setWorkflowStatus(event.target.value as WorkflowStatus)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100">
                <option value="ALL">All statuses</option>
                <option value="PENDING">Needs action</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </label>
            <label className="block">
              <span className="sr-only">Branch</span>
              <select value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)} aria-label="Filter approvals by branch" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100">
                <option value="ALL">All branches</option>
                {branchOptions.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
                <option value="UNASSIGNED">No branch assigned</option>
              </select>
            </label>
            <label className="block">
              <span className="sr-only">From date</span>
              <input type="date" value={workflowFrom} onChange={(event) => setWorkflowFrom(event.target.value)} aria-label="Filter approvals from date" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
            </label>
            <label className="block">
              <span className="sr-only">To date</span>
              <input type="date" value={workflowTo} onChange={(event) => setWorkflowTo(event.target.value)} aria-label="Filter approvals to date" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
            </label>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Filters apply to the selected approval workflow tab and keep your role-based approval actions unchanged.</p>
        </section>
      )}

      {/* Tab Panels */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-3 shadow-sm sm:p-6">
        {activeTab !== "CORRECTIONS" && (
            <div
              className="mb-4 flex flex-wrap items-center gap-2"
              role="tablist"
              aria-label="Request status filter"
            >
              {requestFilters.map((filter) => (
                <button
                  key={filter.value}
                  type="button"
                  role="tab"
                  aria-selected={requestFilter === filter.value}
                  onClick={() => setRequestFilter(filter.value)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${requestFilter === filter.value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          )}
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading approval items">{Array.from({ length: 5 }, (_, index) => <div key={index} className="skeleton-shimmer h-20 rounded-2xl" />)}</div>
        ) : activeTab === "CORRECTIONS" ? (
          <div className="space-y-4">
            {/* Status filter and search: every employee's requests, not only the pending ones */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Request status"
                className="flex flex-wrap gap-1.5"
              >
                {CORRECTION_FILTERS.map(({ value, label }) => {
                  const active = corrFilter === value;
                  const count =
                    value === "ALL"
                      ? Object.values(corrCounts).reduce((a, b) => a + b, 0)
                      : (corrCounts[value] ?? 0);
                  return (
                    <button
                      key={value}
                      role="tab"
                      aria-selected={active}
                      onClick={() => changeCorrectionFilter(value)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {label}
                      <span
                        className={`rounded-full px-1.5 text-[11px] ${active ? "bg-white/20" : "bg-white text-slate-500"}`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="relative w-full sm:w-64">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={corrSearch}
                  onChange={(e) => setCorrSearch(e.target.value)}
                  placeholder="Search name, code or reason"
                  aria-label="Search regularization requests"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            {corrLoading ? (
              <div className="space-y-3" aria-busy="true" aria-label="Loading correction requests">{Array.from({ length: 4 }, (_, index) => <div key={index} className="skeleton-shimmer h-16 rounded-xl" />)}</div>
            ) : visibleCorrections.length === 0 ? (
              emptyNote(
                corrSearch.trim()
                  ? "No requests match your search."
                  : corrFilter === "PENDING"
                    ? "All attendance regularization requests are clear! No pending items."
                    : "No requests found for this filter.",
              )
            ) : (
              <>
              <section className="space-y-3 lg:hidden" aria-label="Attendance correction requests">
                {pagedCorrections.map((corr) => (
                  <article key={corr.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-slate-900">{personName(corr.employee)}</h3>
                        <p className="mt-0.5 text-xs text-slate-500">{corr.employee?.employeeCode || corr.employee?.department?.name || "Employee"} · {dayOf(corr.date || corr.attendance?.date)}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${isPauseCorrection(corr) ? "bg-orange-50 text-orange-800" : isShootCorrection(corr) ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600"}`}>
                        {isShootCorrection(corr) ? "Shoot time" : isPauseCorrection(corr) ? "Break correction" : "Attendance"}
                      </span>
                    </div>
                    <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-700">
                      {isPauseCorrection(corr) ? <div className="space-y-0.5">
                        {corr.requestedBreakMinutes != null && <p><span className="font-semibold text-slate-900">Break:</span> {corr.status === "APPROVED" ? `${corr.requestedBreakMinutes} min approved` : `${corr.attendance?.breakMinutes ?? 0} → ${corr.requestedBreakMinutes} min`}</p>}
                        {corr.requestedLunchMinutes != null && <p><span className="font-semibold text-slate-900">Lunch:</span> {corr.status === "APPROVED" ? `${corr.requestedLunchMinutes} min approved` : `${corr.attendance?.lunchMinutes ?? 0} → ${corr.requestedLunchMinutes} min`}</p>}
                        {(corr.requestedCheckIn || corr.requestedCheckOut) && <p>In {corr.requestedCheckIn ? formatTime(corr.requestedCheckIn) : "—"} / Out {corr.requestedCheckOut ? formatTime(corr.requestedCheckOut) : "—"}</p>}
                      </div> : <p>In {corr.requestedCheckIn ? formatTime(corr.requestedCheckIn) : "—"} / Out {corr.requestedCheckOut ? formatTime(corr.requestedCheckOut) : "—"}</p>}
                    </div>
                    <p className="mt-3 break-words text-xs leading-5 text-slate-600">{corr.reason || "No reason provided"}</p>
                    <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                      {corr.status === "PENDING" ? <div className="flex w-full gap-2">
                        <button type="button" onClick={() => handleReviewCorrection(corr.id, "APPROVED")} className="min-h-11 flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40">Approve</button>
                        <button type="button" onClick={() => handleReviewCorrection(corr.id, "REJECTED")} className="min-h-11 flex-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30">Reject</button>
                      </div> : <StatusBadge status={corr.status} />}
                    </div>
                  </article>
                ))}
              </section>
              <div className="hidden lg:block">
              <TableShell
                heads={[
                  "Employee",
                  "Date",
                  "Request type",
                  "Requested change",
                  "Reason",
                  corrFilter === "PENDING" ? "Action" : "Status",
                ]}
              >
                {pagedCorrections.map((corr) => (
                  <tr key={corr.id} className={rowClass}>
                    <PersonCell emp={corr.employee} />
                    {/* The day being corrected, not the day the request was filed */}
                    <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">
                      {dayOf(corr.date || corr.attendance?.date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold ${isShootCorrection(corr) ? "bg-violet-50 text-violet-700 ring-1 ring-violet-200" : isPauseCorrection(corr) ? "bg-orange-50 text-orange-800 ring-1 ring-orange-200" : "bg-slate-100 text-slate-600 ring-1 ring-slate-200"}`}
                      >
                        {isShootCorrection(corr) ? "Shoot time" : isPauseCorrection(corr) ? "Break correction" : "Attendance"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">
                      {isPauseCorrection(corr) ? <>
                        {corr.requestedBreakMinutes != null && <span className="mr-2"><span className="font-medium text-slate-900">Break</span> {corr.status === "APPROVED" ? `${corr.requestedBreakMinutes} min approved` : `${corr.attendance?.breakMinutes ?? 0} → ${corr.requestedBreakMinutes} min`}</span>}
                        {corr.requestedLunchMinutes != null && <span className="mr-2"><span className="font-medium text-slate-900">Lunch</span> {corr.status === "APPROVED" ? `${corr.requestedLunchMinutes} min approved` : `${corr.attendance?.lunchMinutes ?? 0} → ${corr.requestedLunchMinutes} min`}</span>}
                        {(corr.requestedCheckIn || corr.requestedCheckOut) && <span className="block"><span className="font-medium text-slate-900">In</span> {corr.requestedCheckIn ? formatTime(corr.requestedCheckIn) : "—"} / <span className="font-medium text-slate-900">Out</span> {corr.requestedCheckOut ? formatTime(corr.requestedCheckOut) : "—"}</span>}
                      </> : <>
                      <span className="font-medium text-slate-900">In</span>{" "}
                      {corr.requestedCheckIn
                        ? formatTime(corr.requestedCheckIn)
                        : "—"}
                      <span className="mx-1 text-slate-300">/</span>
                      <span className="font-medium text-slate-900">
                        Out
                      </span>{" "}
                      {corr.requestedCheckOut
                        ? formatTime(corr.requestedCheckOut)
                        : "—"}
                      </>}
                    </td>
                    <ReasonCell text={corr.reason} />
                    {corr.status === "PENDING" ? (
                      <ActionCell
                        onApprove={() =>
                          handleReviewCorrection(corr.id, "APPROVED")
                        }
                        onReject={() =>
                          handleReviewCorrection(corr.id, "REJECTED")
                        }
                      />
                    ) : (
                      <td className="whitespace-nowrap px-4 py-4 text-right">
                        <StatusBadge status={corr.status} />
                      </td>
                    )}
                  </tr>
                ))}
              </TableShell>
              </div>
              </>
            )}
          </div>
        ) : activeTab === "LEAVES" ? (
          visibleLeaves.length === 0 ? (
            emptyNote(
              requestFilter === "PENDING"
                ? "No pending leave requests awaiting your decision."
                : "No leave requests found for this filter.",
            )
          ) : (
            <TableShell
              heads={[
                "Employee",
                "Leave type",
                "Dates",
                "Balance now",
                "Reason",
                requestFilter === "PENDING" ? "Action" : "Status",
              ]}
            >
              {pagedLeaves.map((leave) => (
                <tr key={leave.id} className={rowClass}>
                  <PersonCell emp={leave.employee} />
                  <td className="px-4 py-4 text-xs font-medium text-slate-700">
                    <span className="block whitespace-nowrap">{leaveTypeLabel(leave)}</span>
                    {leave.leaveType?.code && leave.leaveType.code !== leave.leaveType.name && (
                      <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        {leave.leaveType.code}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">
                    {dayOf(leave.startDate)}
                    {String(leave.endDate).slice(0, 10) !==
                      String(leave.startDate).slice(0, 10) && (
                      <> to {dayOf(leave.endDate)}</>
                    )}
                    <span className="ml-1.5 font-semibold text-slate-900">
                      ({leavePeriodLabel(leave)})
                    </span>
                    {leave.createdAt && <span className="mt-1 block text-[11px] text-slate-400">Applied {stampOf(leave.createdAt)}</span>}
                  </td>
                  <LeaveBalanceCell leave={leave} />
                  <ReasonCell text={leave.reason} />
                  {leave.status === "PENDING" ? (
                    <ActionCell
                      onApprove={() => handleReviewLeave(leave.id, "APPROVED")}
                      onReject={() => openLeaveRejection(leave)}
                    />
                  ) : (
                    <td className="whitespace-nowrap px-4 py-4 text-right">
                      <StatusBadge status={leave.status} />
                      {["APPROVED", "REJECTED"].includes(leave.status) && leave.updatedAt && (
                        <span className="mt-1 block text-[11px] text-slate-400">on {stampOf(leave.updatedAt)}</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "OVERTIME" ? (
          visibleOvertimes.length === 0 ? (
            emptyNote("No pending overtime accumulation claims.")
          ) : (
            <TableShell
              heads={[
                "Employee",
                "Date",
                "Planned OT window (IST)",
                "Overtime requested",
                "Approve hours",
                "Reason",
                requestFilter === "PENDING" ? "Action" : "Status",
              ]}
            >
              {pagedOvertimes.map((ot) => (
                <tr key={ot.id} className={rowClass}>
                  <PersonCell emp={ot.employee} />
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">
                    {dayOf(ot.plannedDate || ot.attendance?.date || ot.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-indigo-700">
                    {ot.plannedStartTime && ot.plannedEndTime
                      ? `${formatTime(ot.plannedStartTime)} – ${formatTime(ot.plannedEndTime)}`
                      : "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-900">
                    {minutesLabel(ot.requestedMinutes)}
                  </td>
                  {String(ot.status || "PENDING").toUpperCase() === "PENDING" ? (
                    <td className="px-4 py-4">
                      <OvertimeMinuteInput
                        valueMinutes={Number(approvedOvertimeMinutes[ot.id] ?? ot.requestedMinutes ?? 0)}
                        maxMinutes={Number(ot.requestedMinutes || 0)}
                        onChange={(minutes) =>
                          setApprovedOvertimeMinutes((current) => ({
                            ...current,
                            [ot.id]: String(minutes),
                          }))
                        }
                        label={`Approved overtime for ${ot.employee?.firstName || "employee"}`}
                      />
                    </td>
                  ) : (
                    <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-emerald-700">
                      {String(ot.status || "").toUpperCase() === "APPROVED"
                        ? minutesLabel(ot.approvedMinutes ?? ot.requestedMinutes)
                        : "—"}
                    </td>
                  )}
                  <ReasonCell text={ot.reason} />
                  {String(ot.status || "PENDING").toUpperCase() === "PENDING" ? (
                    <ActionCell
                      onApprove={() =>
                        handleReviewOvertime(
                          ot.id,
                          "APPROVED",
                          Number(ot.requestedMinutes || 0),
                        )
                      }
                      onReject={() =>
                        handleReviewOvertime(
                          ot.id,
                          "REJECTED",
                          Number(ot.requestedMinutes || 0),
                        )
                      }
                    />
                  ) : (
                    <td className="whitespace-nowrap px-4 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <StatusBadge status={ot.status} />
                        {String(ot.status || "").toUpperCase() === "APPROVED" && (
                          <button
                            type="button"
                            onClick={() => openOvertimeCorrection(ot)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                            aria-label={`Correct approved overtime for ${personName(ot.employee)}`}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Correct
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "OT_ALLOCATIONS" ? (
          visibleOvertimeAllocations.length === 0 ? (
            emptyNote("No monthly overtime choices for this filter.")
          ) : (
            <TableShell heads={["Employee", "Month", "Approved OT", "Permission", "Leave", "Comp-off", "Cash payroll", "Action"]}>
              {pagedOvertimeAllocations.map((allocation) => (
                <tr key={allocation.id} className={rowClass}>
                  <PersonCell emp={allocation.employee} />
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">{allocation.month}/{allocation.year}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-indigo-700">{minutesLabel(allocation.approvedMinutes)}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">{minutesLabel(allocation.permissionMinutes)}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">{minutesLabel(allocation.leaveMinutes)}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">{minutesLabel(allocation.compOffMinutes)}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-bold text-emerald-700">{minutesLabel(allocation.cashMinutes)}</td>
                  {allocation.status === "PENDING" ? <ActionCell onApprove={() => handleReviewOvertimeAllocation(allocation.id, "APPROVED")} onReject={() => handleReviewOvertimeAllocation(allocation.id, "REJECTED")} /> : <td className="px-4 py-4 text-right"><StatusBadge status={allocation.status} /></td>}
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "EXPENSES" ? (
          visibleExpenses.length === 0 ? (
            emptyNote("No reimbursement claims pending review.")
          ) : (
            <TableShell
              heads={["Employee", "Date", "Claim", "Amount", "Action"]}
            >
              {pagedExpenses.map((claim) => (
                <tr key={claim.id} className={rowClass}>
                  <PersonCell emp={claim.employee} />
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">
                    {dayOf(claim.date || claim.createdAt)}
                  </td>
                  <td className="px-4 py-4">
                    <p
                      className="truncate text-xs font-semibold text-slate-900"
                      title={claim.title}
                    >
                      {claim.title}
                    </p>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {String(claim.category || "")
                        .replace(/_/g, " ")
                        .toLowerCase()}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-bold text-slate-900">
                    {formatCurrency(Number(claim.amount || 0))}
                  </td>
                  <ActionCell
                    onApprove={() => handleReviewExpense(claim.id, "APPROVED")}
                    onReject={() => handleReviewExpense(claim.id, "REJECTED")}
                  />
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "PERMISSIONS" ? (
          visiblePermissions.length === 0 ? (
            emptyNote(
              requestFilter === "PENDING"
                ? "No pending permission approvals."
                : "No permission requests found for this filter.",
            )
          ) : (
            <TableShell
              heads={[
                "Employee",
                "Date",
                "Time",
                "Total",
                "Reason",
                requestFilter === "PENDING" ? "Action" : "Status",
              ]}
            >
              {pagedPermissions.map((request) => (
                <tr key={request.id} className={rowClass}>
                  <PersonCell emp={request.employee} />
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">
                    {dayOf(request.date)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-900">
                    {request.startTime && request.endTime
                      ? `${request.startTime} - ${request.endTime}`
                      : "Legacy hours-only"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-900">
                    {Number(request.hours || 0)}h
                  </td>
                  <ReasonCell text={request.reason} />
                  {request.status === "PENDING" ? (
                    <ActionCell
                      onApprove={() =>
                        handleReviewPermission(request.id, "APPROVED")
                      }
                      onReject={() =>
                        handleReviewPermission(request.id, "REJECTED")
                      }
                    />
                  ) : (
                    <td className="whitespace-nowrap px-4 py-4 text-right">
                      <StatusBadge status={request.status} />
                    </td>
                  )}
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "SHOOTS" ? (
          visibleShoots.length === 0 ? (
            emptyNote(
              requestFilter === "PENDING"
                ? "No pending shoot requests."
                : "No shoot requests found for this filter.",
            )
          ) : (
            <TableShell
              heads={[
                "Employee",
                "Shoot",
                "Date",
                "Location",
                "Travel OT",
                "People",
                requestFilter === "PENDING" ? "Action" : "Status",
              ]}
            >
              {pagedShoots.map((req) => (
                <tr key={req.id} className={rowClass}>
                  <PersonCell emp={req.employee} />
                  <td className="px-4 py-4 text-xs font-semibold text-slate-900">
                    {req.shootName}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">
                    {dayOf(req.date)}
                  </td>
                  <td className="px-4 py-4 text-xs text-slate-600">
                    {req.location}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-bold text-sky-700">
                    {Number(req.travelHours || 0)}h
                  </td>
                  <td className="px-4 py-4 text-xs text-slate-600">
                    {(req.participants || [])
                      .map((p: any) => personName(p.employee))
                      .join(", ") || personName(req.employee)}
                  </td>
                  {req.status === "PENDING" ? (
                    <ActionCell
                      onApprove={() => handleReviewShoot(req.id, "APPROVED")}
                      onReject={() => handleReviewShoot(req.id, "REJECTED")}
                    />
                  ) : (
                    <td className="whitespace-nowrap px-4 py-4 text-right">
                      <StatusBadge status={req.status} />
                    </td>
                  )}
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "SHOOT_SETTLEMENTS" ? (
          visibleShootSettlements.length === 0 ? (
            emptyNote(
              requestFilter === "PENDING"
                ? "No pending shoot settlements."
                : "No shoot settlements found for this filter.",
            )
          ) : (
            <TableShell heads={["Employee", "Shoot", "Date", "Shoot time", "Travel", "Claims", "Status / action"]}>
              {pagedShootSettlements.map((settlement) => (
                <tr key={settlement.id} className={rowClass}>
                  <PersonCell emp={settlement.employee} />
                  <td className="px-4 py-4 text-xs font-semibold text-slate-900">
                    <p>{settlement.shootRequest?.shootName || "Shoot settlement"}</p>
                    <p className="mt-1 font-normal text-slate-500">{settlement.shootRequest?.location || "No location"}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">{dayOf(settlement.shootDate)}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">
                    {settlement.shootStart && settlement.shootEnd ? `${formatTime(settlement.shootStart)} - ${formatTime(settlement.shootEnd)}` : minutesLabel(settlement.shootMinutes)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">{minutesLabel(settlement.travelMinutes)}{settlement.returnedNextDay ? " · next day" : ""}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">
                    {formatCurrency(Number(settlement.approvedAllowanceAmount ?? 0) + Number(settlement.approvedExpenseAmount ?? 0))}
                    {Number(settlement.travelAllowanceAmount || 0) > 0 && <p className="mt-1 text-[11px] font-semibold text-sky-700">{settlement.travelLocationName} · {Number(settlement.travelHoursSnapshot)}h · travel {formatCurrency(Number(settlement.travelAllowanceAmount))}</p>}
                    {settlement.employeeNote && <p className="mt-1 max-w-40 truncate text-[11px] text-slate-400" title={settlement.employeeNote}>{settlement.employeeNote}</p>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right">
                    <div className="flex min-w-56 flex-col items-end gap-2">
                      {settlement.status === "PENDING" && <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => handleReviewShootSettlement(settlement.id, "APPROVED")} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"><CheckCircle2 className="h-3.5 w-3.5" />Approve settlement</button>
                        <button type="button" onClick={() => handleReviewShootSettlement(settlement.id, "REJECTED")} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"><XCircle className="h-3.5 w-3.5" />Reject settlement</button>
                      </div>}
                      {settlement.shootOvertimeStatus === "PENDING" && <div className="flex items-center justify-end gap-2 text-[11px]">
                        <span className="font-semibold text-violet-700">Shoot OT {minutesLabel(settlement.shootOvertimeMinutes)}</span>
                        <button type="button" onClick={() => handleReviewShootSettlementOvertime(settlement.id, "SHOOT", "APPROVED", Number(settlement.shootOvertimeMinutes || 0))} className="font-bold text-emerald-700 hover:underline">Approve</button>
                        <button type="button" onClick={() => handleReviewShootSettlementOvertime(settlement.id, "SHOOT", "REJECTED", 0)} className="font-bold text-rose-700 hover:underline">Reject</button>
                      </div>}
                      {settlement.status !== "PENDING" && settlement.shootOvertimeStatus !== "PENDING" && <StatusBadge status={settlement.status} />}
                    </div>
                  </td>
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "WORK_FROM_HOME" ? (
          visibleWorkFromHome.length === 0 ? (
            emptyNote(
              requestFilter === "PENDING"
                ? "No pending work-from-home requests."
                : "No work-from-home requests found for this filter.",
            )
          ) : (
            <TableShell heads={["Employee", "Dates", "Reason", "Status / action"]}>
              {pagedWorkFromHome.map((request) => (
                <tr key={request.id} className={rowClass}>
                  <PersonCell emp={request.employee} />
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">
                    {dayOf(request.startDate)}{String(request.endDate).slice(0, 10) !== String(request.startDate).slice(0, 10) && <> to {dayOf(request.endDate)}</>}
                  </td>
                  <ReasonCell text={request.reason} />
                  {request.status === "PENDING" ? (
                    <ActionCell
                      onApprove={() => handleReviewWorkFromHome(request.id, "APPROVED")}
                      onReject={() => handleReviewWorkFromHome(request.id, "REJECTED")}
                    />
                  ) : (
                    <td className="whitespace-nowrap px-4 py-4 text-right"><StatusBadge status={request.status} /></td>
                  )}
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "LOANS" ? (
          visibleLoans.length === 0 ? (
            emptyNote(
              requestFilter === "PENDING"
                ? "No pending loan or advance requests."
                : "No loan or advance requests found for this filter.",
            )
          ) : (
            <TableShell heads={["Employee", "Type", "Amount", "Monthly recovery", "Reason", "Status / action"]}>
              {pagedLoans.map((loan) => (
                <tr key={loan.id} className={rowClass}>
                  <PersonCell emp={loan.employee} />
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-700">{loan.type === "LOAN" ? "Loan" : "Advance"}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-900">{formatCurrency(Number(loan.amount || 0))}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">{formatCurrency(Number(loan.monthlyRecovery || 0))}</td>
                  <ReasonCell text={loan.reason || "No reason"} />
                  {loan.status === "PENDING" ? (
                    <ActionCell
                      onApprove={() => handleReviewLoan(loan.id, "APPROVED")}
                      onReject={() => handleReviewLoan(loan.id, "REJECTED")}
                    />
                  ) : (
                    <td className="whitespace-nowrap px-4 py-4 text-right"><StatusBadge status={loan.status} /></td>
                  )}
                </tr>
              ))}
            </TableShell>
          )
        ) : activeTab === "DAYOFF" ? (
          visibleDayOffWork.length === 0 ? (
            emptyNote(
              "No one is waiting to work on a weekly off, holiday or company leave.",
            )
          ) : (
            <TableShell
              heads={["Employee", "Day", "Working on", "Details", "Actual hours", "Action"]}
            >
              {pagedDayOffWork.map((req) => (
                <tr key={req.id} className={rowClass}>
                  <PersonCell emp={req.employee} />
                  <td className="whitespace-nowrap px-4 py-4 text-xs">
                    <p className="font-medium text-slate-700">
                      {dayOf(req.date)}
                    </p>
                    <p className="mt-1 text-slate-500">
                      {DAY_KIND_LABEL[req.dayKind] || "Day off"}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-900">
                    {req.approvalAfterWork ? `Review hours · ${DAY_REASON_LABEL[req.reasonType] || req.reasonType}` : DAY_REASON_LABEL[req.reasonType] || req.reasonType}
                  </td>
                  <ReasonCell text={req.note} />
                  <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-700">
                    {req.approvalAfterWork
                      ? req.approvalReady
                        ? `${Math.floor(Number(req.actualWorkedMinutes || 0) / 60)}h ${Number(req.actualWorkedMinutes || 0) % 60}m`
                        : "Pending punch-out"
                      : "—"}
                  </td>
                  {String(req.status || "PENDING").toUpperCase() !== "PENDING" ? (
                    <td className="px-4 py-4 text-right">
                      <StatusBadge status={String(req.status).toUpperCase()} />
                    </td>
                  ) : req.approvalAfterWork && !req.approvalReady ? (
                    <td className="px-4 py-4 text-right">
                      <span className="text-[11px] font-semibold text-amber-700">
                        Completed punch-out is required; review opens the next day.
                      </span>
                    </td>
                  ) : req.approvalWindowClosed ? (
                    <td className="px-4 py-4 text-right">
                      <div className="flex flex-col items-end gap-1.5">
                        <span className="text-[11px] font-semibold text-amber-700">Workday ended</span>
                        <button
                          type="button"
                          onClick={() => handleReviewDayOff(req.id, "REJECTED")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Close request
                        </button>
                      </div>
                    </td>
                  ) : (
                    <ActionCell
                      onApprove={() => handleReviewDayOff(req.id, "APPROVED")}
                      onReject={() => handleReviewDayOff(req.id, "REJECTED")}
                    />
                  )}
                </tr>
              ))}
            </TableShell>
          )
        ) : visibleCompOffs.length === 0 ? (
          emptyNote("No comp-off requests pending review.")
        ) : (
          <TableShell heads={["Employee", "Date", "Days", "Reason", "Action"]}>
            {pagedCompOffs.map((tx) => (
              <tr key={tx.id} className={rowClass}>
                <PersonCell emp={tx.compOffBalance?.employee} />
                <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-700">
                  {dayOf(tx.referenceDate || tx.createdAt)}
                </td>
                <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-900">
                  {Number(tx.days || 0)}
                </td>
                <ReasonCell text={tx.reason} />
                <ActionCell
                  onApprove={() => handleReviewCompOff(tx.id, "APPROVED")}
                  onReject={() => handleReviewCompOff(tx.id, "REJECTED")}
                />
              </tr>
            ))}
          </TableShell>
        )}
        {!loading && visibleApprovalRows.length > 0 && (
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
            <Pagination
              page={safeApprovalPage}
              totalPages={approvalTotalPages}
              total={visibleApprovalRows.length}
              pageSize={approvalPageSize}
              onPageChange={setApprovalPage}
              onPageSizeChange={(size) => { setApprovalPageSize(size); setApprovalPage(1); }}
              pageSizeOptions={[10, 20, 50]}
              noun={`${(APPROVAL_LABELS[activeTab] || "Approval").toLowerCase()} requests`}
            />
          </div>
        )}
      </div>
      {overtimeToCorrect && (
        <Modal
          title="Correct approved overtime"
          description="Update the approved time. The employee will be notified and the change will be recorded in the audit log."
          onClose={() => setOvertimeToCorrect(null)}
          busy={submittingOvertimeCorrection}
          onSubmit={submitOvertimeCorrection}
          footer={(
            <div className="flex justify-end gap-2">
              <button type="button" disabled={submittingOvertimeCorrection} onClick={() => setOvertimeToCorrect(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600">Cancel</button>
              <button type="submit" disabled={submittingOvertimeCorrection} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{submittingOvertimeCorrection ? "Saving…" : "Save correction"}</button>
            </div>
          )}
        >
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
              {personName(overtimeToCorrect.employee)} · {dayOf(overtimeToCorrect.attendance?.date || overtimeToCorrect.createdAt)} · Requested {minutesLabel(overtimeToCorrect.requestedMinutes)}
            </div>
            <label className="block text-sm font-semibold text-slate-700">
              Correct approved time
              <div className="mt-1.5">
                <OvertimeMinuteInput
                  valueMinutes={Number(correctedOvertimeMinutes || 0)}
                  maxMinutes={Number(overtimeToCorrect.requestedMinutes || 0)}
                  onChange={(minutes) => setCorrectedOvertimeMinutes(String(minutes))}
                  label="Corrected approved overtime"
                />
              </div>
              <span className="mt-1 block text-xs font-normal text-slate-500">Maximum: {minutesLabel(overtimeToCorrect.requestedMinutes)}. Values are saved to the nearest minute.</span>
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Reason for correction
              <textarea required minLength={3} maxLength={1000} value={overtimeCorrectionNote} onChange={(event) => setOvertimeCorrectionNote(event.target.value)} rows={3} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" placeholder="Explain why the approved time is being changed" />
            </label>
          </div>
        </Modal>
      )}
      {leaveToReject && (
        <Modal>
          <div className="w-full max-w-lg overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-2xl">
            <div className="border-b border-slate-100 bg-gradient-to-br from-rose-50 via-white to-white px-6 py-5 sm:px-7">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 ring-1 ring-rose-200">
                  <MessageSquareText className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-rose-600">Leave decision</p>
                  <h2 className="mt-1 text-lg font-bold tracking-tight text-slate-950">Tell the employee why</h2>
                  <p className="mt-1 text-sm leading-5 text-slate-500">A clear reason helps them understand the decision and submit a better request if needed.</p>
                </div>
              </div>
            </div>
            <form onSubmit={submitLeaveRejection} className="space-y-5 p-6 sm:p-7">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">Request from</p>
                <p className="mt-1 font-semibold text-slate-900">{personName(leaveToReject.employee)}</p>
                <p className="mt-1 text-xs text-slate-500">{leaveTypeLabel(leaveToReject)} · {dayOf(leaveToReject.startDate)} · {leavePeriodLabel(leaveToReject)}</p>
              </div>
              <div>
                <label htmlFor="leave-rejection-reason" className="mb-2 flex items-center justify-between text-sm font-semibold text-slate-800">
                  Rejection reason <span className="text-xs font-medium text-rose-600">Required</span>
                </label>
                <textarea
                  id="leave-rejection-reason"
                  autoFocus
                  value={leaveRejectReason}
                  onChange={(event) => setLeaveRejectReason(event.target.value.slice(0, 500))}
                  rows={5}
                  required
                  placeholder="Example: This request overlaps with the month-end payroll review. Please choose another date or coordinate a handover."
                  className="w-full resize-none rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-rose-400 focus:ring-4 focus:ring-rose-500/10"
                />
                <div className="mt-2 flex items-start gap-2 text-xs text-slate-500">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  <span>This message will be visible in the employee’s leave history and sent through configured notifications.</span>
                  <span className="ml-auto shrink-0 tabular-nums">{leaveRejectReason.length}/500</span>
                </div>
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button type="button" onClick={() => setLeaveToReject(null)} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100">Keep pending</button>
                <button type="submit" disabled={submittingLeaveRejection || !leaveRejectReason.trim()} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-600/20 transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50">
                  {submittingLeaveRejection && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm rejection
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}

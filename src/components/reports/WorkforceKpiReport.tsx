"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, CalendarDays, Clock3, Download, FileText, Loader2, RefreshCw, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { analyticsApi, api } from "@/lib/api";
import { MONTHS } from "@/components/ui/MonthYearPicker";

type ViewMode = "MONTH" | "YEAR";
type KpiReport = {
  scope?: "organization" | "department";
  range?: { from: string; to: string };
  totals?: {
    employees?: number;
    attendanceRecords?: number;
    approvedLeaveRequests?: number;
    lateRecords?: number;
    missingPunchOut?: number;
    workingMinutes?: number;
    overtimeMinutes?: number;
    lateRate?: number | null;
    punchOutCompletionRate?: number | null;
    averageAttendanceRate?: number | null;
  };
  byStatus?: Record<string, number>;
  daily?: Array<{ date: string; records: number; late: number; workingMinutes: number; overtimeMinutes: number; missingPunchOut: number }>;
  byBranch?: Array<{ branchId?: string | null; branchName?: string; records: number; late: number; workingMinutes: number; overtimeMinutes: number }>;
  employees?: Array<{
    employeeId: string;
    employeeCode?: string | null;
    employeeName: string;
    designation?: string | null;
    departmentId?: string | null;
    departmentName: string;
    branchId?: string | null;
    branchName: string;
    expectedWorkDays: number;
    attendanceRecords: number;
    attendedDays: number;
    lateRecords: number;
    missingPunchOut: number;
    workingMinutes: number;
    overtimeMinutes: number;
    attendanceRate: number | null;
    lateRate: number | null;
    punchOutCompletionRate: number | null;
    statuses: Record<string, number>;
  }>;
};

const pad = (value: number) => String(value).padStart(2, "0");
const dateKey = (date: Date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const initialsOf = (name = "") => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || "").join("") || "?";
const hours = (minutes = 0) => (Number(minutes || 0) / 60).toFixed(1);
const percentLabel = (value?: number | null) => value == null ? "N/A" : `${Number(value).toFixed(1)}%`;
const onTimeRate = (attendedDays?: number | null, lateRecords?: number | null) => {
  const attended = Number(attendedDays || 0);
  if (attended <= 0) return null;
  return Math.round((Math.max(0, attended - Number(lateRecords || 0)) / attended) * 1000) / 10;
};
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const htmlCell = (value: unknown) => String(value ?? "—").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character] || character);
const filePart = (value: string) => value.trim().replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "") || "employee";
const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || ""));
  reader.onerror = () => reject(reader.error || new Error("Could not load company logo."));
  reader.readAsDataURL(blob);
});

export default function WorkforceKpiReport() {
  const { role, user } = useAuth();
  const canView = ["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"].includes(String(role));
  const currentYear = new Date().getFullYear();
  const [mode, setMode] = useState<ViewMode>("MONTH");
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(currentYear);
  const [report, setReport] = useState<KpiReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("ALL");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");

  const range = useMemo(() => {
    if (mode === "YEAR") return { from: `${year}-01-01`, to: `${year}-12-31` };
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0));
    return { from: dateKey(start), to: dateKey(end) };
  }, [mode, month, year]);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    setError("");
    try {
      const response = await analyticsApi.attendance(range);
      const payload = response?.data ?? response;
      if (response?.success === false) throw new Error(response?.message || "Could not load KPI report.");
      setReport(payload);
      setBranchFilter("ALL");
      setDepartmentFilter("ALL");
      setEmployeeSearch("");
      setSelectedEmployeeId("ALL");
    } catch (cause: unknown) {
      setReport(null);
      const error = cause as { response?: { data?: { message?: string } }; message?: string };
      setError(error.response?.data?.message || error.message || "Could not load KPI report.");
    } finally {
      setLoading(false);
    }
  }, [canView, range]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const employeeRows = useMemo(() => report?.employees || [], [report?.employees]);
  const branchOptions = useMemo(() => [...new Set(employeeRows.map((item) => item.branchName).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [employeeRows]);
  const departmentOptions = useMemo(() => [...new Set(employeeRows.map((item) => item.departmentName).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [employeeRows]);
  const filteredEmployeeRows = useMemo(() => {
    const query = employeeSearch.trim().toLowerCase();
    return employeeRows.filter((item) => {
      const matchesSearch = !query || [item.employeeName, item.employeeCode, item.designation, item.departmentName, item.branchName].some((value) => String(value || "").toLowerCase().includes(query));
      return matchesSearch && (branchFilter === "ALL" || item.branchName === branchFilter) && (departmentFilter === "ALL" || item.departmentName === departmentFilter);
    });
  }, [employeeRows, employeeSearch, branchFilter, departmentFilter]);
  const selectedEmployee = selectedEmployeeId === "ALL"
    ? null
    : filteredEmployeeRows.find((item) => item.employeeId === selectedEmployeeId) || null;
  const totalAttendedDays = employeeRows.reduce((sum, item) => sum + item.attendedDays, 0);
  const totalLateRecords = employeeRows.reduce((sum, item) => sum + item.lateRecords, 0);
  const totalOnTimeRate = onTimeRate(totalAttendedDays, totalLateRecords);

  const download = () => {
    if (!report) return toast.error("Load the KPI report before downloading.");
    const totals = report.totals || {};
    const scopeLabel = report.scope === "department" ? "Manager department" : "Company";
    const rows: unknown[][] = [
      ["Workforce KPI Report", mode === "MONTH" ? "Monthly" : "Yearly"],
      ["Period", report.range?.from || range.from, report.range?.to || range.to],
      ["Data scope", scopeLabel],
      [],
      ["KPI", "Value", "Unit"],
      ["Active employees", totals.employees || 0, "employees"],
      ["Attendance records", totals.attendanceRecords || 0, "records"],
      ["Late records", totals.lateRecords || 0, "records"],
      ["Late rate", totals.lateRate ?? "N/A", totals.lateRate == null ? "" : "% of attendance records"],
      ["On-time punctuality", totalOnTimeRate ?? "N/A", totalOnTimeRate == null ? "" : "% of attended days"],
      ["Approved leave requests", totals.approvedLeaveRequests || 0, "requests"],
      ["Missing punch-outs", totals.missingPunchOut || 0, "records"],
      ["Punch-out completion rate", totals.punchOutCompletionRate ?? "N/A", totals.punchOutCompletionRate == null ? "" : "% of attendance records"],
      ["Average employee attendance rate", totals.averageAttendanceRate ?? "N/A", totals.averageAttendanceRate == null ? "" : "% of expected workdays"],
      ["Total worked time", hours(totals.workingMinutes), "hours"],
      ["Recorded overtime", hours(totals.overtimeMinutes), "hours"],
      [],
      ["Attendance by status", "Records"],
      ...Object.entries(report.byStatus || {}).sort(([a], [b]) => a.localeCompare(b)).map(([status, count]) => [status, count]),
      [],
      ["Daily trend", "Date", "Attendance records", "Late records", "Worked hours", "OT hours", "Missing punch-outs"],
      ...(report.daily || []).map((item) => ["Daily", item.date, item.records, item.late, hours(item.workingMinutes), hours(item.overtimeMinutes), item.missingPunchOut]),
      [],
      ["Branch summary", "Branch", "Branch ID", "Attendance records", "Late records", "Worked hours", "OT hours"],
      ...(report.byBranch || []).map((item) => ["Branch", item.branchName || "Unassigned", item.branchId || "Unassigned", item.records, item.late, hours(item.workingMinutes), hours(item.overtimeMinutes)]),
      [],
      ["Employee KPI detail"],
      ["Employee ID", "Employee code", "Employee", "Designation", "Department", "Branch", "Expected workdays", "Attendance records", "Attended days", "Attendance rate (%)", "On-time rate (%)", "Late records", "Late rate (%)", "Missing punch-outs", "Punch-out completion (%)", "Worked hours", "Overtime hours"],
      ...(report.employees || []).map((item) => [item.employeeId, item.employeeCode || "", item.employeeName, item.designation || "", item.departmentName, item.branchName, item.expectedWorkDays, item.attendanceRecords, item.attendedDays, item.attendanceRate ?? "N/A", onTimeRate(item.attendedDays, item.lateRecords) ?? "N/A", item.lateRecords, item.lateRate ?? "N/A", item.missingPunchOut, item.punchOutCompletionRate ?? "N/A", hours(item.workingMinutes), hours(item.overtimeMinutes)]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    const period = mode === "MONTH" ? `${year}-${pad(month)}` : String(year);
    link.href = url;
    link.download = `Workforce_KPI_${mode.toLowerCase()}_${period}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const downloadEmployee = (employee: NonNullable<KpiReport["employees"]>[number]) => {
    const period = mode === "MONTH" ? `${year}-${pad(month)}` : String(year);
    const rows: unknown[][] = [
      ["Employee KPI Report", mode === "MONTH" ? "Monthly" : "Yearly"],
      ["Period", report?.range?.from || range.from, report?.range?.to || range.to],
      ["Employee ID", employee.employeeId],
      ["Employee code", employee.employeeCode || ""],
      ["Employee", employee.employeeName],
      ["Designation", employee.designation || ""],
      ["Department", employee.departmentName],
      ["Branch", employee.branchName],
      [],
      ["KPI", "Value", "Unit"],
      ["Expected workdays", employee.expectedWorkDays, "days"],
      ["Attendance records", employee.attendanceRecords, "records"],
      ["Attended days", employee.attendedDays, "days"],
      ["Attendance rate", employee.attendanceRate ?? "N/A", employee.attendanceRate == null ? "" : "%"],
      ["On-time punctuality", onTimeRate(employee.attendedDays, employee.lateRecords) ?? "N/A", employee.attendedDays > 0 ? "% of attended days" : ""],
      ["Late records", employee.lateRecords, "records"],
      ["Late rate", employee.lateRate ?? "N/A", employee.lateRate == null ? "" : "%"],
      ["Missing punch-outs", employee.missingPunchOut, "records"],
      ["Punch-out completion rate", employee.punchOutCompletionRate ?? "N/A", employee.punchOutCompletionRate == null ? "" : "%"],
      ["Worked hours", hours(employee.workingMinutes), "hours"],
      ["Overtime hours", hours(employee.overtimeMinutes), "hours"],
      [],
      ["Attendance by status", "Records"],
      ...Object.entries(employee.statuses || {}).sort(([a], [b]) => a.localeCompare(b)).map(([status, count]) => [status, count]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `Employee_KPI_${filePart(employee.employeeName)}_${period}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`KPI CSV downloaded for ${employee.employeeName}`);
  };

  const downloadPdf = async () => {
    if (!report) return toast.error("Load the KPI report before creating a PDF.");
    const printWindow = window.open("", "_blank");
    if (!printWindow) return toast.error("Allow pop-ups to create the PDF report.");
    const companyName = user?.organization?.name?.trim() || "Company";
    const initials = companyName.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "C";
    let companyLogo = user?.organization?.logoUrl || "";
    if (/^\/api\//i.test(companyLogo)) {
      try {
        const response = await api.get(companyLogo.replace(/^\/api(?=\/)/i, ""), { responseType: "blob", skipGlobalError: true });
        companyLogo = await blobToDataUrl(response.data);
      } catch { companyLogo = ""; }
    }
    const totals = report.totals || {};
    const scopeLabel = report.scope === "department" ? "Manager department" : "Company";
    const employeeData = report.employees || [];
    const periodLabel = mode === "MONTH" ? `${MONTHS[month - 1]} ${year}` : `Calendar year ${year}`;
    const table = (headers: string[], rows: string[][]) => `<div class="table-wrap"><table><thead><tr>${headers.map((header) => `<th>${htmlCell(header)}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.map((row) => `<tr>${row.map((value) => `<td>${htmlCell(value)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${headers.length}" class="empty">No data available</td></tr>`}</tbody></table></div>`;
    const metricRows = [
      ["Active employees", String(totals.employees ?? 0)], ["Attendance records", String(totals.attendanceRecords ?? 0)],
      ["Late records", String(totals.lateRecords ?? 0)], ["Late rate", percentLabel(totals.lateRate)],
      ["On-time punctuality", percentLabel(totalOnTimeRate)], ["Approved leave requests", String(totals.approvedLeaveRequests ?? 0)],
      ["Missing punch-outs", String(totals.missingPunchOut ?? 0)], ["Punch-out completion", percentLabel(totals.punchOutCompletionRate)],
      ["Average attendance rate", percentLabel(totals.averageAttendanceRate)], ["Worked hours", hours(totals.workingMinutes)],
      ["Overtime hours", hours(totals.overtimeMinutes)],
    ];
    const statusRows = Object.entries(report.byStatus || {}).sort(([a], [b]) => a.localeCompare(b)).map(([status, count]) => [status, String(count)]);
    const dailyRows = (report.daily || []).map((item) => [item.date, String(item.records), String(item.late), hours(item.workingMinutes), hours(item.overtimeMinutes), String(item.missingPunchOut)]);
    const branchRows = (report.byBranch || []).map((item) => [item.branchName || "Unassigned", String(item.records), String(item.late), hours(item.workingMinutes), hours(item.overtimeMinutes)]);
    const employeeRowsForPdf = employeeData.map((item) => [item.employeeCode || "—", item.employeeName, item.designation || "—", item.departmentName || "—", item.branchName || "—", item.expectedWorkDays.toFixed(1), String(item.attendanceRecords), item.attendedDays.toFixed(1), percentLabel(item.attendanceRate), percentLabel(onTimeRate(item.attendedDays, item.lateRecords)), String(item.lateRecords), percentLabel(item.lateRate), String(item.missingPunchOut), percentLabel(item.punchOutCompletionRate), hours(item.workingMinutes), hours(item.overtimeMinutes)]);
    const reportHtml = `<!doctype html><html><head><meta charset="utf-8"><title>${htmlCell(companyName)} · Employee KPI Report · ${htmlCell(periodLabel)}</title><style>
      *{box-sizing:border-box}body{margin:0;background:#f1f5f9;color:#172033;font:13px/1.45 Arial,Helvetica,sans-serif}.page{max-width:1400px;margin:24px auto;padding:34px;background:#fff;border:1px solid #e2e8f0;border-radius:18px}.top{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;border-bottom:2px solid #e8eaff;padding-bottom:18px;margin-bottom:22px}.brand{display:flex;align-items:center;gap:10px;min-width:0;margin-bottom:18px}.brand-mark{display:grid;place-items:center;width:48px;height:48px;flex:0 0 48px;overflow:hidden;border:1px solid #e2e8f0;border-radius:12px;background:#fff}.brand-mark img{width:100%;height:100%;padding:4px;object-fit:contain}.brand-fallback{display:grid;place-items:center;width:100%;height:100%;background:#eef2ff;color:#4338ca;font-size:14px;font-weight:800}.company-name{display:block;max-width:260px;overflow:hidden;color:#1e293b;font-size:12px;font-weight:700;text-overflow:ellipsis;white-space:nowrap}.eyebrow{margin:3px 0 0;color:#64748b;font-size:9px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}.report-title{font-size:25px;margin:0;color:#111827}.meta{margin-top:7px;color:#64748b}.badge{background:#eef2ff;color:#4338ca;border-radius:999px;padding:7px 12px;font-weight:700;white-space:nowrap}.section{margin:22px 0;break-inside:avoid}.section h2{font-size:15px;margin:0 0 10px;color:#1e293b}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.metric{border:1px solid #e2e8f0;border-radius:10px;padding:11px;background:#fbfcff}.metric span{display:block;color:#64748b;font-size:10px;text-transform:uppercase;letter-spacing:.06em}.metric strong{display:block;margin-top:5px;font-size:18px;color:#312e81}.table-wrap{width:100%;overflow:visible}table{width:100%;border-collapse:collapse;font-size:10px}th{background:#f1f5f9;text-align:left;color:#475569;font-size:9px;text-transform:uppercase;letter-spacing:.05em}th,td{border:1px solid #e2e8f0;padding:7px 8px;vertical-align:top}td{overflow-wrap:anywhere}.empty{text-align:center;color:#64748b;padding:14px}.note{color:#64748b;font-size:10px;margin-top:8px}.actions{position:sticky;bottom:14px;display:flex;justify-content:center;margin:18px auto}.actions button{border:0;border-radius:10px;background:#4f46e5;color:#fff;padding:11px 20px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px #312e8150}@media(max-width:760px){.page{margin:0;padding:18px;border-radius:0}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.top{flex-direction:column}table{font-size:9px}th,td{padding:5px}}@page{size:landscape;margin:12mm}@media print{body{background:#fff;font-size:10px}.page{max-width:none;margin:0;padding:0;border:0;border-radius:0}.actions{display:none}.section{break-inside:auto}.section h2{break-after:avoid}.table-wrap{overflow:visible}table{font-size:8px}thead{display:table-header-group}tr{break-inside:avoid}.metrics{grid-template-columns:repeat(4,minmax(0,1fr))}.brand{break-inside:avoid}}
      </style></head><body><main class="page"><header class="top"><div><div class="brand"><span class="brand-mark">${companyLogo ? `<img src="${htmlCell(companyLogo)}" alt="${htmlCell(companyName)} logo" onerror="this.hidden=true;this.nextElementSibling.hidden=false">` : ""}<span class="brand-fallback"${companyLogo ? " hidden" : ""}>${htmlCell(initials)}</span></span><span><strong class="company-name">${htmlCell(companyName)}</strong><span class="eyebrow">Workforce analytics</span></span></div><h1 class="report-title">Employee performance KPIs</h1><p class="meta">${htmlCell(periodLabel)} &nbsp;·&nbsp; ${htmlCell(report.range?.from || range.from)} to ${htmlCell(report.range?.to || range.to)} &nbsp;·&nbsp; ${htmlCell(scopeLabel)} scope</p></div><span class="badge">${htmlCell(mode === "MONTH" ? "Monthly report" : "Yearly report")}</span></header>
      <section class="section"><h2>KPI summary</h2><div class="metrics">${metricRows.map(([label, value]) => `<div class="metric"><span>${htmlCell(label)}</span><strong>${htmlCell(value)}</strong></div>`).join("")}</div></section>
      <section class="section"><h2>Attendance by status</h2>${table(["Status", "Records"], statusRows)}</section>
      <section class="section"><h2>Daily trend</h2>${table(["Date", "Attendance records", "Late records", "Worked hours", "Overtime hours", "Missing punch-outs"], dailyRows)}</section>
      <section class="section"><h2>Branch summary</h2>${table(["Branch", "Attendance records", "Late records", "Worked hours", "Overtime hours"], branchRows)}</section>
      <section class="section"><h2>Employee KPI detail <span class="note">(${employeeData.length} employees · full report scope)</span></h2>${table(["Employee code", "Employee", "Designation", "Department", "Branch", "Expected days", "Records", "Attended days", "Attendance %", "On-time %", "Late records", "Late %", "Missing punch-outs", "Punch-out complete %", "Worked hrs", "OT hrs"], employeeRowsForPdf)}</section>
      <p class="note">Generated ${htmlCell(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }))} IST. To save a PDF, choose “Save as PDF” in the print dialog.</p></main><div class="actions"><button onclick="window.print()">Print / Save as PDF</button></div><script>window.addEventListener('load',()=>{const imgs=Array.from(document.images);Promise.all(imgs.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=img.onerror=resolve}))).then(()=>setTimeout(()=>window.print(),300))});</script></body></html>`;
    printWindow.document.open();
    printWindow.document.write(reportHtml);
    printWindow.document.close();
  };

  if (!canView) return null;

  const totals = report?.totals || {};
  const cards = [
    { label: "Active employees", value: totals.employees ?? 0, icon: Users, tone: "text-indigo-700 bg-indigo-50" },
    { label: "Attendance records", value: totals.attendanceRecords ?? 0, icon: CalendarDays, tone: "text-sky-700 bg-sky-50" },
    { label: "Late records", value: totals.lateRecords ?? 0, icon: Clock3, tone: "text-amber-700 bg-amber-50" },
    { label: "Approved leave requests", value: totals.approvedLeaveRequests ?? 0, icon: CalendarDays, tone: "text-emerald-700 bg-emerald-50" },
    { label: "Missing punch-outs", value: totals.missingPunchOut ?? 0, icon: Clock3, tone: "text-rose-700 bg-rose-50" },
    { label: "Worked hours", value: hours(totals.workingMinutes), icon: BarChart3, tone: "text-violet-700 bg-violet-50" },
    { label: "Overtime hours", value: hours(totals.overtimeMinutes), icon: Clock3, tone: "text-orange-700 bg-orange-50" },
    { label: "Average attendance rate", value: percentLabel(totals.averageAttendanceRate), icon: Users, tone: "text-indigo-700 bg-indigo-50" },
    { label: "Late rate", value: percentLabel(totals.lateRate), icon: Clock3, tone: "text-amber-700 bg-amber-50" },
    { label: "Punch-out completion", value: percentLabel(totals.punchOutCompletionRate), icon: Clock3, tone: "text-emerald-700 bg-emerald-50" },
    { label: "On-time punctuality", value: percentLabel(totalOnTimeRate), icon: Clock3, tone: "text-teal-700 bg-teal-50" },
  ];

  return (
    <div className="space-y-6 font-sans" aria-labelledby="workforce-kpi-heading">
      <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-500/20"><BarChart3 className="h-6 w-6" /></span><div><h1 id="workforce-kpi-heading" className="font-sans text-2xl font-bold tracking-tight text-slate-900">Employee performance KPIs</h1><p className="mt-1 text-sm text-slate-500">{role === "MANAGER" ? "Department-scoped attendance and punctuality" : "Company-wide attendance and punctuality"}</p></div></div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="inline-flex rounded-xl bg-slate-100 p-1" aria-label="KPI report period">
            {(["MONTH", "YEAR"] as const).map((value) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`min-h-9 rounded-lg px-3 text-xs font-bold transition ${mode === value ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{value === "MONTH" ? "Month view" : "Year view"}</button>)}
          </div>
          {mode === "MONTH" && <select aria-label="KPI report month" value={month} onChange={(event) => setMonth(Number(event.target.value))} className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800">{MONTHS.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select>}
          <input aria-label="KPI report year" type="number" min={2000} max={currentYear + 1} value={year} onChange={(event) => setYear(Number(event.target.value) || currentYear)} className="h-10 w-24 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800" />
          <button type="button" onClick={() => void load()} disabled={loading} aria-label="Refresh KPI report" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</button>
          <button type="button" onClick={download} disabled={!report || loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"><Download className="h-4 w-4" />Download CSV</button>
          <button type="button" onClick={downloadPdf} disabled={!report || loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 text-sm font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"><FileText className="h-4 w-4" />Download PDF</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"><span className="font-semibold text-slate-700">{mode === "MONTH" ? `${MONTHS[month - 1]} ${year}` : `Calendar year ${year}`}</span><span className="text-slate-500">{range.from} to {range.to}{report?.scope === "department" ? " · Department scope" : report ? " · Company scope" : ""}</span></div>
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">{error}</div>}
      {loading && !report ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5" aria-busy="true">{[0, 1, 2, 3].map((item) => <div key={item} className="skeleton-shimmer h-36 rounded-xl" />)}</div> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">{cards.map((card) => <article key={card.label} className="min-h-36 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold uppercase text-slate-500">{card.label}</span><span className={`flex h-8 w-8 items-center justify-center rounded-xl ${card.tone}`}><card.icon className="h-4 w-4" /></span></div><p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{loading ? "—" : card.value}</p></article>)}</div>}
      {report && !loading && <>
        <section className="overflow-hidden rounded-2xl border border-slate-200" aria-labelledby="employee-kpi-heading">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
            <div><h3 id="employee-kpi-heading" className="text-sm font-bold text-slate-900">Employee KPIs</h3><p className="mt-1 text-[11px] text-slate-500">{filteredEmployeeRows.length} of {employeeRows.length} employees · Attendance rate uses scheduled workdays after holidays and approved leave.</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative"><span className="sr-only">Search employees</span><Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={employeeSearch} onChange={(event) => setEmployeeSearch(event.target.value)} placeholder="Search employee" className="h-9 w-44 rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-xs outline-none focus:border-indigo-400" /></label>
              <label><span className="sr-only">Select employee for KPI summary</span><select aria-label="Select employee for KPI summary" value={selectedEmployeeId === "ALL" || !selectedEmployee ? "ALL" : selectedEmployee.employeeId} onChange={(event) => setSelectedEmployeeId(event.target.value)} className="h-9 max-w-52 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"><option value="ALL">All employees</option>{filteredEmployeeRows.map((item) => <option key={item.employeeId} value={item.employeeId}>{item.employeeName}{item.employeeCode ? ` · ${item.employeeCode}` : ""}</option>)}</select></label>
              <select aria-label="Filter employees by branch" value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)} className="h-9 max-w-40 rounded-lg border border-slate-200 bg-white px-2 text-xs"><option value="ALL">All branches</option>{branchOptions.map((branch) => <option key={branch} value={branch}>{branch}</option>)}</select>
              <select aria-label="Filter employees by department" value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)} className="h-9 max-w-44 rounded-lg border border-slate-200 bg-white px-2 text-xs"><option value="ALL">All departments</option>{departmentOptions.map((department) => <option key={department} value={department}>{department}</option>)}</select>
            </div>
          </header>
          {selectedEmployee && <div className="border-b border-slate-100 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/50 p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-600">Selected employee</p><h4 className="mt-1 text-base font-bold text-slate-950">{selectedEmployee.employeeName}</h4><p className="mt-0.5 text-xs text-slate-500">{[selectedEmployee.employeeCode && `Code: ${selectedEmployee.employeeCode}`, selectedEmployee.designation, selectedEmployee.departmentName, selectedEmployee.branchName].filter(Boolean).join(" · ")}</p></div>
              <span className="rounded-full border border-indigo-100 bg-white/90 px-3 py-1 text-[11px] font-semibold text-slate-600">{mode === "MONTH" ? `${MONTHS[month - 1]} ${year}` : `Year ${year}`}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <article className="rounded-xl border border-white bg-white/90 p-3 shadow-sm"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Attendance performance</p><p className="mt-1 text-xl font-bold tabular-nums text-indigo-700">{percentLabel(selectedEmployee.attendanceRate)}</p><p className="mt-1 text-[10px] text-slate-500">{selectedEmployee.attendedDays.toFixed(1)} / {selectedEmployee.expectedWorkDays.toFixed(1)} scheduled days</p></article>
              <article className="rounded-xl border border-white bg-white/90 p-3 shadow-sm"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">On-time punctuality</p><p className="mt-1 text-xl font-bold tabular-nums text-teal-700">{percentLabel(onTimeRate(selectedEmployee.attendedDays, selectedEmployee.lateRecords))}</p><p className="mt-1 text-[10px] text-slate-500">{Math.max(0, selectedEmployee.attendedDays - selectedEmployee.lateRecords).toFixed(1)} / {selectedEmployee.attendedDays.toFixed(1)} attended days on time</p></article>
              <article className="rounded-xl border border-white bg-white/90 p-3 shadow-sm"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Late records</p><p className="mt-1 text-xl font-bold tabular-nums text-amber-700">{selectedEmployee.lateRecords}</p><p className="mt-1 text-[10px] text-slate-500">{percentLabel(selectedEmployee.lateRate)} late rate</p></article>
              <article className="rounded-xl border border-white bg-white/90 p-3 shadow-sm"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Punch-out complete</p><p className="mt-1 text-xl font-bold tabular-nums text-emerald-700">{percentLabel(selectedEmployee.punchOutCompletionRate)}</p><p className="mt-1 text-[10px] text-slate-500">{Math.max(0, selectedEmployee.attendanceRecords - selectedEmployee.missingPunchOut)} / {selectedEmployee.attendanceRecords} records</p></article>
            </div>
          </div>}
          <div className="max-h-[min(60vh,560px)] overflow-auto overscroll-contain">
              <table className="min-w-[1260px] w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-white text-[10px] font-bold uppercase tracking-wide text-slate-500 shadow-[0_1px_0_#e2e8f0]"><tr><th className="px-3 py-3">Employee</th><th className="px-3 py-3">Department</th><th className="px-3 py-3">Branch</th><th className="px-3 py-3 text-right">Expected days</th><th className="px-3 py-3 text-right">Attended</th><th className="px-3 py-3 text-right">Attendance</th><th className="px-3 py-3 text-right">On-time</th><th className="px-3 py-3 text-right">Late rate</th><th className="px-3 py-3 text-right">Punch-out complete</th><th className="px-3 py-3 text-right">Worked hrs</th><th className="px-3 py-3 text-right">OT hrs</th><th className="px-3 py-3 text-right">Download</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{filteredEmployeeRows.map((item) => <tr key={item.employeeId} className={selectedEmployee?.employeeId === item.employeeId ? "bg-indigo-50/60" : "hover:bg-slate-50"}><td className="max-w-64 px-3 py-2.5"><button type="button" onClick={() => setSelectedEmployeeId(item.employeeId)} aria-label={`Show KPI summary for ${item.employeeName}`} className="flex w-full items-center gap-2.5 text-left font-normal focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"><span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-semibold text-indigo-700">{initialsOf(item.employeeName)}</span><span className="min-w-0"><span className="block truncate text-[13px] font-semibold text-slate-900">{item.employeeName}</span><span className="block truncate text-[11px] font-normal text-slate-500">{[item.employeeCode, item.designation].filter(Boolean).join(" · ") || "No employee code"}</span></span></button></td><td className="px-3 py-2.5 text-slate-700">{item.departmentName}</td><td className="px-3 py-2.5 text-slate-700">{item.branchName}</td><td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{item.expectedWorkDays.toFixed(1)}</td><td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{item.attendedDays.toFixed(1)}</td><td className="px-3 py-2.5 text-right"><span className="block font-semibold tabular-nums text-indigo-700">{percentLabel(item.attendanceRate)}</span><span aria-hidden="true" className="ml-auto mt-1 block h-1 w-16 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(0, Math.min(100, Number(item.attendanceRate ?? 0)))}%` }} /></span></td><td className="px-3 py-2.5 text-right font-semibold tabular-nums text-teal-700">{percentLabel(onTimeRate(item.attendedDays, item.lateRecords))}</td><td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{percentLabel(item.lateRate)}</td><td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{percentLabel(item.punchOutCompletionRate)}</td><td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{hours(item.workingMinutes)}</td><td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{hours(item.overtimeMinutes)}</td><td className="px-3 py-2.5 text-right"><button type="button" onClick={() => downloadEmployee(item)} aria-label={`Download KPI CSV for ${item.employeeName}`} title={`Download ${item.employeeName}'s KPI CSV`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"><Download className="h-3.5 w-3.5" />CSV</button></td></tr>)}</tbody>
            </table>
            {filteredEmployeeRows.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500">No employees match these filters.</p>}
          </div>
        </section>
        <p className="text-[11px] text-slate-500">The top CSV and PDF buttons export the full report. Use the CSV button on an employee row to download only that employee’s KPIs and attendance status totals for this period.</p>
      </>}
    </div>
  );
}

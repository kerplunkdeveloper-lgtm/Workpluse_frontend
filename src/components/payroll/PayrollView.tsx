"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Branch, Payslip } from "@/types";
import { branchesApi, departmentsApi, employeesApi, jobsApi, loansApi, payrollApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency, unwrapList } from "@/lib/utils";
import { formatCycleDate } from "@/lib/payrollCycle";
import { Receipt, Calculator, Send, Download, Eye, CheckCircle2, AlertCircle, Loader2, DollarSign, TrendingUp, Palette, Layers, FileSpreadsheet, FileText, MapPin, Users, Search, X, Pencil, HandCoins } from "lucide-react";
import ExcelJS from "exceljs";
import PayslipModal from "./PayslipModal";
import dynamic from "next/dynamic";

const PayslipTemplateCustomizer = dynamic(() => import("./PayslipTemplateCustomizer"), { ssr: false });
import SalaryStructuresView from "./SalaryStructuresView";
import { toast } from "sonner";
import { confetti } from "@/lib/confetti";
import MonthYearPicker from "@/components/ui/MonthYearPicker";
import Pagination from "@/components/ui/Pagination";

export default function PayrollView() {
  const { role } = useAuth();
  const [payslips, setPayslips] = useState<Payslip[]>([]);
  const [previewRows, setPreviewRows] = useState<Payslip[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedPayslip, setSelectedPayslip] = useState<Payslip | null>(null);
  const [modalOpen, setModalOpen] = useState<boolean>(false);

  // Batch Generation State
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [isApproving, setIsApproving] = useState<boolean>(false);
  const [isDisbursing, setIsDisbursing] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [disbursingPayslipId, setDisbursingPayslipId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<"RECORDS" | "SALARY" | "TEMPLATES">("RECORDS");
  const [previewSlipId, setPreviewSlipId] = useState<string | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [payrollEmployees, setPayrollEmployees] = useState<any[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("ALL");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("ALL");
  const [selectedPayrollStatus, setSelectedPayrollStatus] = useState("ALL");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("ALL");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [departments, setDepartments] = useState<any[]>([]);
  const [loanRows, setLoanRows] = useState<any[]>([]);
  const [loanLoadError, setLoanLoadError] = useState<string | null>(null);
  const [payrollPage, setPayrollPage] = useState(1);
  const [payrollPageSize, setPayrollPageSize] = useState(10);

  const isAdminOrManager = role === "COMPANY_ADMIN" || role === "SUPER_ADMIN" || role === "FINANCE_PAYROLL_ADMIN" || role === "MANAGER" || role === "HR";
  // HR and finance payroll operators are allowed to finalize payroll; the
  // backend enforces the same role boundary for approval and disbursement.
  const isAdmin = role === "COMPANY_ADMIN" || role === "SUPER_ADMIN";
  const canFinalizePayroll = isAdmin || role === "HR" || role === "FINANCE_PAYROLL_ADMIN";
  const canDisburseIndividual = isAdmin || role === "HR" || role === "FINANCE_PAYROLL_ADMIN";
  const canGenerate = isAdminOrManager;
  const [cycle, setCycle] = useState<any>(null);

  const loadLoanRows = async () => {
    try {
      setLoanLoadError(null);
      setLoanRows(unwrapList<any>(await loansApi.list()));
    } catch (err: any) {
      setLoanRows([]);
      setLoanLoadError(err?.response?.data?.message || "Advance / loan data could not be loaded.");
    }
  };

  useEffect(() => {
    if (!isAdminOrManager) return;
    payrollApi
      .getCycle(Number(selectedMonth), Number(selectedYear))
      .then((res) => setCycle(res?.data || null))
      .catch(() => setCycle(null));
  }, [selectedMonth, selectedYear, isAdminOrManager]);

  useEffect(() => {
    if (!isAdminOrManager) return;
    branchesApi.list().then((res) => setBranches(unwrapList<Branch>(res))).catch(() => setBranches([]));
    departmentsApi.list().then((res) => setDepartments(unwrapList<any>(res))).catch(() => setDepartments([]));
    employeesApi.list({ page: 1, limit: 500, status: "WORKING" })
      .then((res) => setPayrollEmployees(unwrapList<any>(res)))
      .catch(() => setPayrollEmployees([]));
    void loadLoanRows();
  }, [isAdminOrManager, selectedMonth, selectedYear]);

  const generateLocked = Boolean(cycle && !cycle.canGenerate);

  const loadPayslips = async () => {
    setLoading(true);
    try {
      if (isAdminOrManager) {
        const params = { month: selectedMonth, year: selectedYear };
        const res = await payrollApi.getPayslips(params);
        const generated = unwrapList<Payslip>(res);
        setPayslips(generated);

        // Show live calculated values when this month has not been generated yet.
        // These are previews only and cannot be approved or disbursed.
        if (generated.length === 0) {
          const previewRes = await payrollApi.calculatePreview(params);
          const previews = Array.isArray(previewRes?.data?.previews) ? previewRes.data.previews : [];
          setPreviewRows(
            previews.map((preview: any, index: number) => ({
              id: `preview-${preview.employee?.id || index}`,
              employeeId: preview.employee?.id || `preview-${index}`,
              month: selectedMonth,
              year: selectedYear,
              // The preview baseSalary is the payable amount after joining-date
              // proration. Show the configured basic in the summary table.
              basicSalary: preview.salaryBreakdown?.baseSalary ?? 0,
              configuredBaseSalary: preview.salaryBreakdown?.configuredBaseSalary ?? null,
              hra: preview.salaryBreakdown?.hra || 0,
              allowances: preview.salaryBreakdown?.allowancesTotal || 0,
              grossSalary: preview.salaryBreakdown?.grossSalary || 0,
              totalDeductions: preview.deductions?.deductionsTotal || 0,
              lopDeduction: preview.deductions?.unpaidLeaveDeduction || 0,
              unpaidLeaveDeduction: preview.deductions?.unpaidLeaveDeduction || 0,
              presentDays: preview.attendanceSummary?.presentDays || 0,
              halfDays: preview.attendanceSummary?.halfDays || 0,
              paidLeaveDays: preview.attendanceSummary?.paidLeaveDays || 0,
              unpaidLeaveDays: preview.attendanceSummary?.unpaidLeaveDays || 0,
              holidayDays: preview.attendanceSummary?.holidayDays || 0,
              holidayList: preview.attendanceSummary?.holidayList || [],
              companyLeaveDays: preview.attendanceSummary?.companyLeaveDays || 0,
              companyLeaveList: preview.attendanceSummary?.companyLeaveList || [],
              overtimeHours: preview.attendanceSummary?.overtimeHours || 0,
              lateCount: preview.attendanceSummary?.lateCount || 0,
              lateDeduction: preview.deductions?.lateDeduction || 0,
              breakDeduction: preview.deductions?.breakDeduction || 0,
              lunchDeduction: preview.deductions?.lunchDeduction || 0,
              pauseDeduction: preview.deductions?.pauseDeduction || 0,
              overtimePay: preview.salaryBreakdown?.overtimePay || 0,
              loanRecovery: preview.deductions?.loanRecovery || 0,
              loanRecoveryDetails: preview.loanRecoveryDetails || [],
              netSalary: preview.netSalary || 0,
              dailyPayroll: preview.dailyPayroll || [],
              status: "DRAFT",
              createdAt: new Date().toISOString(),
              employee: {
                firstName: preview.employee?.name || "Employee",
                lastName: "",
                employeeCode: preview.employee?.employeeCode || "WP-EMP",
              },
            })),
          );
        } else {
          setPreviewRows([]);
        }
      } else {
        const res = await payrollApi.getMyPayslips();
        setPayslips(unwrapList<Payslip>(res));
        setPreviewRows([]);
      }
    } catch (err: any) {
      console.error("Failed to load payslips:", err);
      setPreviewRows([]);
      toast.error(
        err?.code === "ECONNABORTED"
          ? "Payroll preview is taking longer than expected. Please try again."
          : err?.response?.data?.message || "Could not load payroll preview",
      );
    } finally {
      if (isAdminOrManager) void loadLoanRows();
      setLoading(false);
    }
  };
  useEffect(() => {
    loadPayslips();
  }, [selectedMonth, selectedYear, isAdminOrManager]);

  const handleGenerateBatch = async () => {
    setIsGenerating(true);
    setGenerationProgress(10);
    try {
      // The synchronous endpoint can exceed the live platform's ~30 second
      // request limit for larger organizations. Queue the same calculation
      // and poll its status so live production does not turn a successful
      // long-running payroll into a gateway 500/timeout.
      const queued = await payrollApi.generateBatchAsync({
        month: Number(selectedMonth),
        year: Number(selectedYear),
      });

      const jobId = queued?.data?.id;
      if (!jobId) throw new Error(queued?.message || "Could not queue payroll generation");
      toast.success("Payroll generation started. This may take a few minutes for larger teams.");

      const startedAt = Date.now();
      while (Date.now() - startedAt < 10 * 60 * 1000) {
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        const result = await jobsApi.get(jobId);
        const job = result?.data;
        setGenerationProgress(Math.max(10, Math.min(100, Number(job?.progress || 10))));
        if (job?.status === "COMPLETED") {
          toast.success("Monthly payroll generated successfully with updated attendance calculations!");
          confetti({ particleCount: 60, spread: 60, origin: { y: 0.6 } });
          await loadPayslips();
          return;
        }
        if (job?.status === "FAILED") {
          throw new Error(job.error || "Payroll generation failed");
        }
      }
      throw new Error("Payroll generation is still processing. Please refresh payroll shortly.");
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || err?.message || "Failed to generate batch",
      );
      setGenerationProgress(0);
    } finally {
      setIsGenerating(false);
      setGenerationProgress(0);
    }
  };

  const handleApproveBatch = async () => {
    setIsApproving(true);
    try {
      const res = await payrollApi.approveBatch({
        month: Number(selectedMonth),
        year: Number(selectedYear),
      });
      if (res?.success) {
        toast.success(res.message || "Payroll batch approved. Ready to disburse.");
        loadPayslips();
      } else {
        toast.error(res?.message || "Failed to approve batch");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to approve batch");
    } finally {
      setIsApproving(false);
    }
  };

  const payrollExportRows = (rows: Payslip[]) => rows.map((s) => [
    `${s.employee?.firstName || ""} ${s.employee?.lastName || ""}`.trim(),
    s.employee?.employeeCode || "",
    s.employee?.branch?.name || "Unassigned",
    s.month,
    s.year,
    s.configuredBaseSalary ?? "—",
    s.travelAllowance ?? 0,
    s.grossSalary ?? 0,
    s.lateDeduction ?? 0,
    s.pauseDeduction ?? s.breakDeduction ?? 0,
    s.unpaidLeaveDeduction ?? s.lopDeduction ?? 0,
    s.hoursShortfallDeduction ?? 0,
    s.loanRecovery ?? 0,
    s.deductionsTotal ?? s.totalDeductions ?? 0,
    s.netSalary ?? 0,
    s.status,
  ]);

  const getExportRows = () => (displayPayslips || []).filter((s) => {
    const branchId = (s.employee as any)?.branchId;
    const branchName = (s.employee as any)?.branch?.name;
    const matchesBranch = selectedBranchId === "ALL" || branchId === selectedBranchId || branches.find((b) => b.id === selectedBranchId)?.name === branchName;
    const departmentId = (s.employee as any)?.departmentId || (s.employee as any)?.department?.id;
    const departmentName = (s.employee as any)?.department?.name;
    const matchesDepartment = selectedDepartmentId === "ALL" || departmentId === selectedDepartmentId || departments.find((d) => d.id === selectedDepartmentId)?.name === departmentName;
    return matchesBranch && matchesDepartment && (selectedEmployeeId === "ALL" || s.employeeId === selectedEmployeeId);
  });

  const filePart = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "all";

  const handleExportExcel = async () => {
    const exportRows = getExportRows();
    if (exportRows.length === 0) {
      toast.error("No payroll records match the selected filters");
      return;
    }
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "WorkPulse";
    const sheet = workbook.addWorksheet("Payroll");
    sheet.columns = ["Employee", "Code", "Branch", "Month", "Year", "Basic", "Travel allowance", "Gross", "Late deduction", "Pause deduction", "LOP deduction", "Short-hours deduction", "Advance / loan recovery", "Deductions", "Net take-home", "Status"].map((header) => ({ header, key: header, width: Math.max(16, header.length + 3) }));
    sheet.addRows(payrollExportRows(exportRows));
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    const output = await workbook.xlsx.writeBuffer();
    const blob = new Blob([output], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payroll-${selectedYear}-${String(selectedMonth).padStart(2, "0")}-${filePart(selectedBranchId === "ALL" ? "all-branches" : branches.find((b) => b.id === selectedBranchId)?.name || "branch")}-${filePart(selectedEmployeeId === "ALL" ? "all-employees" : exportRows[0]?.employee?.employeeCode || "employee")}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Excel report downloaded for ${exportRows.length} employee${exportRows.length === 1 ? "" : "s"}`);
  };

  const handleExportPdf = () => {
    const exportRows = getExportRows();
    if (exportRows.length === 0) {
      toast.error("No payroll records match the selected filters");
      return;
    }
    const popup = window.open("", "_blank", "noopener,noreferrer");
    if (!popup) {
      toast.error("Please allow pop-ups to download the PDF report");
      return;
    }
    const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>\"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;" }[char] || char));
    const rows = payrollExportRows(exportRows).map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("");
    const title = `Payroll report · ${selectedMonth}/${selectedYear}`;
    popup.document.write(`<!doctype html><html><head><title>${title}</title><style>body{font:12px Arial,sans-serif;color:#0f172a;padding:24px}h1{font-size:20px;margin:0 0 4px}p{color:#64748b;margin:0 0 18px}table{border-collapse:collapse;width:100%;font-size:10px}th{background:#eef2ff;color:#3730a3;text-align:left}th,td{border:1px solid #cbd5e1;padding:7px;white-space:nowrap}tr:nth-child(even){background:#f8fafc}@media print{body{padding:0}@page{size:A4 landscape;margin:12mm}}</style></head><body><h1>${title}</h1><p>WorkPulse payroll export · ${escapeHtml(selectedBranchId === "ALL" ? "All branches" : branches.find((b) => b.id === selectedBranchId)?.name || "Selected branch")} · ${exportRows.length} employees</p><table><thead><tr>${["Employee", "Code", "Branch", "Month", "Year", "Basic", "Travel allowance", "Gross", "Late deduction", "Pause deduction", "LOP deduction", "Short-hours deduction", "Advance / loan recovery", "Deductions", "Net take-home", "Status"].map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
    popup.document.close();
  };

  const handleDownloadPayrollPdf = async () => {
    const exportRows = getExportRows();
    if (exportRows.length === 0) {
      toast.error("No payroll records match the selected filters");
      return;
    }
    setIsExportingPdf(true);
    try {
      const blob = await payrollApi.downloadPayrollPdf({
        month: Number(selectedMonth),
        year: Number(selectedYear),
        branchId: selectedBranchId === "ALL" ? undefined : selectedBranchId,
        departmentId: selectedDepartmentId === "ALL" ? undefined : selectedDepartmentId,
        employeeId: selectedEmployeeId === "ALL" ? undefined : selectedEmployeeId,
        status: selectedPayrollStatus === "ALL" ? undefined : selectedPayrollStatus,
      });
      const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `payroll-${selectedMonth}-${selectedYear}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(`PDF report downloaded for ${exportRows.length} employee${exportRows.length === 1 ? "" : "s"}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not download payroll PDF");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleIndividualPdf = async (slip: Payslip) => {
    try {
      const blob = await payrollApi.downloadPayslipPdf(slip.id);
      const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `payslip-${filePart(`${slip.employee?.firstName || "employee"}-${slip.employee?.lastName || ""}`)}-${slip.month}-${slip.year}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Employee payslip PDF downloaded");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not download employee PDF");
    }
  };

  const handleDisburseBatch = async () => {
    setIsDisbursing(true);
    try {
      const res = await payrollApi.disburseBatch({
        month: Number(selectedMonth),
        year: Number(selectedYear),
      });

      if (res?.success) {
        toast.success(res.message || "Batch disbursed successfully! Email & WhatsApp payslips dispatched.");
        confetti({ particleCount: 100, spread: 80, origin: { y: 0.6 } });
        loadPayslips();
      } else {
        toast.error(res?.message || "Failed to disburse batch");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to disburse batch");
    } finally {
      setIsDisbursing(false);
    }
  };

  const handleDisburseIndividual = async (slip: Payslip) => {
    if (slip.status !== "APPROVED") {
      toast.error("Approve this payslip before distributing it.");
      return;
    }
    setDisbursingPayslipId(slip.id);
    try {
      const res = await payrollApi.disbursePayslip(slip.id);
      if (!res?.success) throw new Error(res?.message || "Could not distribute payslip");
      toast.success("Payslip distributed to the employee");
      await loadPayslips();
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Could not distribute payslip");
    } finally {
      setDisbursingPayslipId(null);
    }
  };

  const handlePayslipStatusChange = async (slip: Payslip, status: "PENDING_APPROVAL" | "ON_HOLD" | "APPROVED" | "DISBURSED" | "REJECTED") => {
    if (status === slip.status) return;
    setUpdatingStatusId(slip.id);
    try {
      const res = await payrollApi.updatePayslipStatus(slip.id, status);
      if (!res?.success) throw new Error(res?.message || "Could not update payroll status");
      toast.success(`Salary status changed to ${status === "PENDING_APPROVAL" ? "In Process" : status === "ON_HOLD" ? "Hold" : status === "DISBURSED" ? "Done" : status}`);
      await loadPayslips();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not update payroll status");
      await loadPayslips();
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleOvertimeAmountChange = async (slip: Payslip) => {
    const currentHours = Number(slip.overtimeHours ?? 0);
    const current = Number(slip.overtimePay ?? 0);
    const enteredHours = window.prompt(`Final overtime hours for ${slip.employee?.employeeCode || "this employee"}`, currentHours.toFixed(2));
    if (enteredHours === null) return;
    const overtimeHours = Number(enteredHours);
    if (!Number.isFinite(overtimeHours) || overtimeHours < 0) {
      toast.error("Enter valid overtime hours of 0 or more.");
      return;
    }
    // When the hours change, suggest the amount at the same effective rate
    // (hourly rate x OT multiplier) instead of leaving the old amount in place.
    const suggested = currentHours > 0 && overtimeHours !== currentHours
      ? Math.round((current / currentHours) * overtimeHours * 100) / 100
      : current;
    const entered = window.prompt("Final overtime amount", suggested.toFixed(2));
    if (entered === null) return;
    const overtimePay = Number(entered);
    if (!Number.isFinite(overtimePay) || overtimePay < 0) {
      toast.error("Enter a valid overtime amount of 0 or more.");
      return;
    }
    const reason = window.prompt("Reason for changing the final overtime amount (required)");
    if (!reason?.trim()) {
      toast.error("A reason is required for the adjustment.");
      return;
    }
    setUpdatingStatusId(slip.id);
    try {
      const res = await payrollApi.updateOvertimeAmount(slip.id, { overtimeHours, overtimePay, reason: reason.trim() });
      if (!res?.success) throw new Error(res?.message || "Could not update overtime amount");
      toast.success("Final overtime amount updated and net salary recalculated.");
      await loadPayslips();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not update overtime amount");
    } finally {
      setUpdatingStatusId(null);
    }
  };

  // Exactly one header action is primary: whichever step comes next in generate → approve → disburse.
  const allApproved = payslips.length > 0 && payslips.every((p) => ["APPROVED", "PAID", "DISBURSED"].includes(String(p.status)));
  const allPaid = payslips.length > 0 && payslips.every((p) => ["PAID", "DISBURSED"].includes(String(p.status)));
  const nextStep: "GENERATE" | "APPROVE" | "DISBURSE" | null = payslips.length === 0 ? "GENERATE" : !allApproved ? "APPROVE" : !allPaid ? "DISBURSE" : null;
  const stepTone = (step: "GENERATE" | "APPROVE" | "DISBURSE") => (nextStep === step ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm shadow-indigo-600/25" : "bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-xs");

  const allDisplayPayslips = payslips.length > 0 ? payslips : previewRows;
  const displayPayslips = allDisplayPayslips.filter((s) => {
    const branchId = (s.employee as any)?.branchId;
    const branchName = (s.employee as any)?.branch?.name;
    const employeeText = `${(s.employee as any)?.firstName || ""} ${(s.employee as any)?.lastName || ""} ${(s.employee as any)?.employeeCode || ""}`.toLowerCase();
    const matchesSearch = !employeeSearch.trim() || employeeText.includes(employeeSearch.trim().toLowerCase());
    const matchesBranch = selectedBranchId === "ALL" || branchId === selectedBranchId || branches.find((b) => b.id === selectedBranchId)?.name === branchName;
    const departmentId = (s.employee as any)?.departmentId || (s.employee as any)?.department?.id;
    const departmentName = (s.employee as any)?.department?.name;
    const matchesDepartment = selectedDepartmentId === "ALL" || departmentId === selectedDepartmentId || departments.find((d) => d.id === selectedDepartmentId)?.name === departmentName;
    const matchesStatus = selectedPayrollStatus === "ALL" || String(s.status) === selectedPayrollStatus;
    return matchesSearch && matchesBranch && matchesDepartment && matchesStatus && (selectedEmployeeId === "ALL" || s.employeeId === selectedEmployeeId);
  });
  const payrollTotalPages = Math.max(1, Math.ceil(displayPayslips.length / payrollPageSize));
  const visiblePayslips = displayPayslips.slice((payrollPage - 1) * payrollPageSize, payrollPage * payrollPageSize);
  useEffect(() => {
    setPayrollPage((current) => Math.min(current, payrollTotalPages));
  }, [payrollTotalPages]);
  useEffect(() => {
    setPayrollPage(1);
  }, [selectedMonth, selectedYear, selectedBranchId, selectedDepartmentId, selectedPayrollStatus, selectedEmployeeId, employeeSearch, payrollPageSize]);
  const employeeOptions = Array.from(new Map(
    [
      ...payrollEmployees.map((employee) => ({ id: employee.id, firstName: employee.firstName, lastName: employee.lastName, employeeCode: employee.employeeCode, branchId: employee.branchId, branch: employee.branch })),
      ...allDisplayPayslips.map((slip) => ({ id: slip.employeeId || (slip.employee as any)?.id, firstName: (slip.employee as any)?.firstName || (slip.employee as any)?.name || "Employee", lastName: (slip.employee as any)?.lastName || "", employeeCode: (slip.employee as any)?.employeeCode, branchId: (slip.employee as any)?.branchId, branch: (slip.employee as any)?.branch })),
    ].filter((employee) => employee.id).filter((employee) => selectedBranchId === "ALL" || employee.branchId === selectedBranchId || employee.branch?.name === branches.find((branch) => branch.id === selectedBranchId)?.name).map((employee) => [employee.id, employee]),
  ).values()).sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));
  const showingPreview = payslips.length === 0 && previewRows.length > 0;
  const totalDisbursement = displayPayslips.reduce((acc, p) => acc + (Number(p.netSalary) || 0), 0);
  // Generated payslips store this as unpaidLeaveDeduction; preview rows use
  // lopDeduction. Support both so the KPI matches the table and payslip data.
  const totalLopDeductions = displayPayslips.reduce(
    (acc, p) => acc + (Number(p.unpaidLeaveDeduction ?? p.lopDeduction) || 0),
    0,
  );
  const totalLoanRecovery = displayPayslips.reduce((acc, p) => acc + (Number(p.loanRecovery) || 0), 0);
  const loanMatchesCurrentFilters = (loan: any) => {
    const employee = loan.employee || {};
    const employeeText = `${employee.firstName || ""} ${employee.lastName || ""} ${employee.employeeCode || ""}`.toLowerCase();
    const selectedBranch = branches.find((branch) => branch.id === selectedBranchId);
    const selectedDepartment = departments.find((department) => department.id === selectedDepartmentId);
    return (
      (selectedBranchId === "ALL" || employee.branchId === selectedBranchId || employee.branch?.name === selectedBranch?.name) &&
      (selectedDepartmentId === "ALL" || employee.departmentId === selectedDepartmentId || employee.department?.name === selectedDepartment?.name) &&
      (selectedEmployeeId === "ALL" || loan.employeeId === selectedEmployeeId) &&
      (!employeeSearch.trim() || employeeText.includes(employeeSearch.trim().toLowerCase()))
    );
  };
  const activeLoanGroups = new Map<string, { loans: any[]; employee: any; periodDetails?: any[] }>();
  loanRows
    // Keep approved balances visible even when an older/legacy approval has
    // no monthly recovery configured. It cannot be deducted yet, but hiding
    // it makes a real advance look as if it does not exist.
    .filter((loan) => loan.status === "APPROVED" && Number(loan.outstanding || 0) > 0 && loanMatchesCurrentFilters(loan))
    .forEach((loan) => {
      const current = activeLoanGroups.get(loan.employeeId) || { loans: [], employee: loan.employee };
      current.loans.push(loan);
      activeLoanGroups.set(loan.employeeId, current);
    });
  displayPayslips.forEach((slip) => {
    const details = Array.isArray((slip as any).loanRecoveryDetails) ? (slip as any).loanRecoveryDetails : [];
    const savedRecovery = Number(slip.loanRecovery || 0);
    if (!details.length && !savedRecovery) return;
    const current = activeLoanGroups.get(slip.employeeId) || { loans: [], employee: slip.employee };
    current.employee = slip.employee || current.employee;
    current.periodDetails = details.length ? details : [{ amount: savedRecovery }];
    activeLoanGroups.set(slip.employeeId, current);
  });
  const recoveryRows = Array.from(activeLoanGroups.entries()).map(([employeeId, group]) => {
    const slip = displayPayslips.find((item) => item.employeeId === employeeId);
    const details = group.periodDetails || [];
    const outstanding = details.some((detail: any) => detail.outstanding != null)
      ? details.reduce((sum: number, detail: any) => sum + Number(detail.outstanding || 0), 0)
      : group.loans.reduce((sum: number, loan: any) => sum + Number(loan.outstanding || 0), 0);
    const monthly = details.some((detail: any) => detail.monthlyRecovery != null)
      ? details.reduce((sum: number, detail: any) => sum + Number(detail.monthlyRecovery || 0), 0)
      : group.loans.reduce((sum: number, loan: any) => sum + Number(loan.monthlyRecovery || 0), 0);
    const recovery = details.length
      ? details.reduce((sum: number, detail: any) => sum + Number(detail.amount || 0), 0)
      : Math.min(monthly, outstanding);
    const approvedAmount = details.some((detail: any) => detail.approvedAmount != null)
      ? details.reduce((sum: number, detail: any) => sum + Number(detail.approvedAmount || 0), 0)
      : group.loans.reduce((sum: number, loan: any) => sum + Number(loan.amount || 0), 0);
    return {
      slip: slip || { id: `loan-${employeeId}`, employeeId, employee: group.employee },
      recovery,
      outstanding,
      monthly,
      approvedAmount,
      notice: monthly <= 0
        ? "Approved balance found, but monthly recovery is not configured"
        : slip && recovery <= 0
          ? "Approved after payroll was created — regenerate payroll to apply"
          : !slip
            ? "Scheduled; payroll record not generated yet"
            : null,
    };
  });
  const displayedLoanRecovery = recoveryRows.reduce((sum, row) => sum + Number(row.recovery || 0), 0);
  const payrollLoanRecovery = showingPreview ? displayedLoanRecovery : totalLoanRecovery;

  return (
    <div className="min-w-0 space-y-6">
      {/* Top Title & Batch Actions */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Receipt className="w-7 h-7 text-indigo-600" />
            Payroll
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Attendance-linked pay with PF, ESI and TDS worked out for you.
          </p>
        </div>

        {isAdminOrManager && activeSection === "RECORDS" && (
          <div className="flex w-full min-w-0 flex-col gap-2 md:ml-auto md:w-auto md:items-end">
            {/* Row 1: period + the three payroll steps on one line (wraps only when the screen is too narrow) */}
            <div className="flex min-w-0 flex-wrap items-center gap-3 md:justify-end">
            <MonthYearPicker
              month={selectedMonth}
              year={selectedYear}
              onMonthChange={setSelectedMonth}
              onYearChange={setSelectedYear}
            />

            {canGenerate ? (
              <>
            <button
              onClick={handleGenerateBatch}
              disabled={isGenerating || generateLocked}
              title={generateLocked ? `Available after the cycle ends on ${cycle.generateAfter}` : undefined}
              aria-busy={isGenerating}
              aria-label={isGenerating ? `Generating payroll, ${generationProgress}% complete` : "Generate payroll"}
              className={`shrink-0 whitespace-nowrap rounded-xl font-semibold text-sm flex items-center gap-1.5 transition active:scale-[0.98] disabled:opacity-100 ${isGenerating ? "relative h-[58px] w-[250px] max-w-full overflow-hidden border border-indigo-200 bg-white px-3 text-left text-slate-900 shadow-[0_8px_24px_-14px_rgba(79,70,229,0.55)]" : `px-4 py-2 ${stepTone("GENERATE")}`}`}
            >
              {isGenerating ? <>
                <span className="pointer-events-none absolute inset-0 bg-gradient-to-br from-indigo-50/75 via-white to-cyan-50/70" />
                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-100 bg-white shadow-sm">
                  <svg viewBox="0 0 36 36" className="h-8 w-8 -rotate-90" aria-hidden="true">
                    <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-indigo-100" />
                    <circle cx="18" cy="18" r="15" fill="none" stroke="url(#payroll-progress-gradient)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={94.25} strokeDashoffset={94.25 * (1 - generationProgress / 100)} className="transition-[stroke-dashoffset] duration-500 ease-out" />
                    <defs><linearGradient id="payroll-progress-gradient" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4f46e5" /><stop offset="1" stopColor="#06b6d4" /></linearGradient></defs>
                  </svg>
                  <Calculator className="absolute h-3.5 w-3.5 text-indigo-700" />
                  <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-cyan-500 shadow-[0_0_0_3px_rgba(6,182,212,0.12)] payroll-generation-dot" />
                </span>
                <span className="relative min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="truncate text-xs font-bold tracking-tight">Generating payroll</span><span className="text-xs font-bold tabular-nums text-indigo-700">{generationProgress}%</span></span>
                  <span className="mt-0.5 block truncate text-[10px] font-medium text-slate-500">Preparing employee payslips</span>
                </span>
                <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-indigo-50" role="progressbar" aria-label="Payroll generation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={generationProgress}>
                  <span className="relative block h-full overflow-hidden bg-gradient-to-r from-indigo-600 via-violet-500 to-cyan-500 transition-[width] duration-500 ease-out" style={{ width: `${generationProgress}%` }}><span className="payroll-progress-sheen" /></span>
                </span>
              </> : <><Calculator className="w-3.5 h-3.5" />Generate payroll</>}
            </button>

            {canFinalizePayroll && <>
              <button
                onClick={handleApproveBatch}
                disabled={isApproving || payslips.length === 0}
                className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl font-semibold text-sm flex items-center gap-1.5 transition active:scale-[0.98] disabled:opacity-50 ${stepTone("APPROVE")}`}
              >
                {isApproving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Approve
              </button>

              <button
                onClick={handleDisburseBatch}
                disabled={isDisbursing || payslips.length === 0}
                className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl font-semibold text-sm flex items-center gap-1.5 transition active:scale-[0.98] disabled:opacity-50 ${stepTone("DISBURSE")}`}
              >
                {isDisbursing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Disburse & notify
              </button>
            </>}
              </>
            ) : (
              <span className="text-xs font-medium text-slate-500">Payroll processing access is restricted to HR and admins.</span>
            )}
            </div>

            {/* Row 2: cycle details, kept out of the button row so it can never push buttons down */}
            {cycle?.start && cycle?.end && (
              <p className={`text-xs leading-5 md:text-right ${generateLocked ? "text-amber-700" : "text-slate-500"}`}>
                Cycle {formatCycleDate(new Date(`${cycle.start}T00:00:00Z`))} to {formatCycleDate(new Date(`${cycle.end}T00:00:00Z`))}
                {" · "}
                {cycle.days} days, {cycle.dayBasis === "FIXED_30" ? "fixed 30-day" : cycle.dayBasis === "WORKING_DAYS" ? "working-day" : "actual-day"} basis
                {generateLocked && ` · generate after ${formatCycleDate(new Date(`${cycle.generateAfter}T00:00:00Z`))} ends`}
                {isAdmin && (
                  <>
                    {" · "}
                    <Link href="/policy" title="Change the payroll cycle (1–31, 20th–20th…)" className="font-semibold text-indigo-600 underline hover:text-indigo-800">
                      Change cycle
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Admin/Manager Tab Switcher */}
      {isAdminOrManager && (
        <div className="flex max-w-full overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100 p-1">
          <button
            onClick={() => setActiveSection("RECORDS")}
            className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition ${
              activeSection === "RECORDS"
                ? "bg-white text-indigo-600 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Payroll runs</span>
          </button>
          <button
            onClick={() => setActiveSection("SALARY")}
            className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition ${
              activeSection === "SALARY"
                ? "bg-white text-indigo-600 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Salary Structures</span>
          </button>
          <button
            onClick={() => setActiveSection("TEMPLATES")}
            className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition ${
              activeSection === "TEMPLATES"
                ? "bg-white text-indigo-600 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Payslip template</span>
          </button>
        </div>
      )}

      {activeSection === "TEMPLATES" && isAdminOrManager ? (
        <PayslipTemplateCustomizer />
      ) : activeSection === "SALARY" && isAdminOrManager ? (
        <SalaryStructuresView />
      ) : (
        <>
          {isAdminOrManager && (
            <div className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-white to-indigo-50/40 p-4 shadow-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><Download className="h-4 w-4 text-indigo-600" />Payroll downloads</p>
                  <p className="mt-1 text-xs text-slate-500">Choose a branch or employee, then download the exact filtered view as Excel or PDF.</p>
                </div>
                {(selectedBranchId !== "ALL" || selectedDepartmentId !== "ALL" || selectedPayrollStatus !== "ALL" || selectedEmployeeId !== "ALL" || employeeSearch.trim()) && (
                    <button type="button" onClick={() => { setSelectedBranchId("ALL"); setSelectedDepartmentId("ALL"); setSelectedPayrollStatus("ALL"); setSelectedEmployeeId("ALL"); setEmployeeSearch(""); }} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-white hover:text-slate-800">
                    <X className="h-3.5 w-3.5" /> Clear filters
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
                <label className="relative block">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                  <input value={employeeSearch} onChange={(event) => setEmployeeSearch(event.target.value)} placeholder="Search employee or code" className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm font-medium text-slate-700 outline-none placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
                </label>
                <label className="relative block">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                  <select value={selectedBranchId} onChange={(event) => { setSelectedBranchId(event.target.value); setSelectedEmployeeId("ALL"); }} className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm font-medium text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100">
                    <option value="ALL">All branches</option>
                    {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </select>
                </label>
                <label className="relative block">
                  <Layers className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                  <select value={selectedDepartmentId} onChange={(event) => { setSelectedDepartmentId(event.target.value); setSelectedEmployeeId("ALL"); }} className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm font-medium text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100">
                    <option value="ALL">All departments</option>
                    {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
                  </select>
                </label>
                <label className="relative block">
                  <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                  <select value={selectedEmployeeId} onChange={(event) => setSelectedEmployeeId(event.target.value)} className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm font-medium text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100">
                    <option value="ALL">All employees</option>
                    {employeeOptions.map((employee) => <option key={employee.id} value={employee.id}>{employee.firstName} {employee.lastName} · {employee.employeeCode || "No employee code"}</option>)}
                  </select>
                </label>
                <label className="relative block">
                  <CheckCircle2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                  <select value={selectedPayrollStatus} onChange={(event) => setSelectedPayrollStatus(event.target.value)} className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm font-medium text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100">
                    <option value="ALL">All statuses ({allDisplayPayslips.length})</option>
                    <option value="DRAFT">Draft</option>
                    <option value="PENDING_APPROVAL">In Process / Approval</option>
                    <option value="ON_HOLD">On Hold</option>
                    <option value="APPROVED">Approved</option>
                    <option value="REJECTED">Rejected</option>
                    <option value="DISBURSED">Done / Disbursed</option>
                  </select>
                </label>
                <button type="button" onClick={() => void handleExportExcel()} disabled={displayPayslips.length === 0} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"><FileSpreadsheet className="h-4 w-4" /> Download Excel</button>
                <button type="button" onClick={() => void handleDownloadPayrollPdf()} disabled={displayPayslips.length === 0 || isExportingPdf} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">{isExportingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} {isExportingPdf ? "Preparing PDF…" : "Download PDF"}</button>
              </div>
              <p className="mt-3 text-xs font-medium text-slate-500">Showing {displayPayslips.length} of {allDisplayPayslips.length} payroll records · PDF opens a print-ready report so it can be saved directly as a PDF.</p>
            </div>
          )}
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs overflow-hidden">
          <p className="text-xs font-medium text-slate-500 mb-1.5 flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            Total payout this month
          </p>
          <p className="text-2xl font-semibold tabular-nums tracking-[-0.02em] text-slate-900 truncate">{formatCurrency(totalDisbursement)}</p>
          <p className="text-xs text-slate-500 mt-1">Across {displayPayslips.length} employee records</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs overflow-hidden">
          <p className="text-xs font-medium text-slate-500 mb-1.5 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            Loss-of-pay deductions
          </p>
          <p className="text-2xl font-semibold tabular-nums tracking-[-0.02em] text-rose-600 truncate">{formatCurrency(totalLopDeductions)}</p>
          <p className="text-xs text-slate-500 mt-1">Attendance-linked absence deduction</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-amber-200 bg-amber-50/30 shadow-xs overflow-hidden">
          <p className="text-xs font-medium text-slate-500 mb-1.5 flex items-center gap-1.5">
            <HandCoins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            Advance / loan recovery
          </p>
          <p className="text-2xl font-semibold tabular-nums tracking-[-0.02em] text-amber-700 truncate">{formatCurrency(payrollLoanRecovery)}</p>
          <p className="text-xs text-slate-500 mt-1">
            {displayedLoanRecovery > payrollLoanRecovery
              ? `${formatCurrency(displayedLoanRecovery)} scheduled for this view`
              : "Deducted in this payroll cycle"}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs overflow-hidden">
          <p className="text-xs font-medium text-slate-500 mb-1.5 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            Disbursement
          </p>
          <p className="text-base font-semibold leading-snug tracking-[-0.01em] text-slate-900">Direct to bank, payslips on WhatsApp</p>
          <p className="text-xs text-slate-500 mt-1">
            Per-day basis: {cycle?.basisDays || 0} {cycle?.dayBasis === "WORKING_DAYS" ? "working" : "calendar"} days
          </p>
        </div>
      </div>

      <section className="min-w-0 overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-xs" aria-labelledby="payroll-loan-recovery-title">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-amber-50/50 px-5 py-4">
          <div>
            <h2 id="payroll-loan-recovery-title" className="flex items-center gap-2 text-sm font-bold text-slate-900"><HandCoins className="h-4 w-4 text-amber-600" />Advance / Loan Recovery</h2>
            <p className="mt-1 text-xs text-slate-500">Payroll deduction and remaining approved balance for the selected period.</p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">This payroll: {formatCurrency(payrollLoanRecovery)}</span>
        </div>
        {loanLoadError ? (
          <p className="px-5 py-6 text-sm text-rose-600">{loanLoadError} Refresh the page and try again.</p>
        ) : recoveryRows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">No approved advance or loan recovery is scheduled for this payroll cycle.</p>
        ) : (
          <div className="max-h-[360px] overflow-auto overscroll-contain">
            <table className="min-w-[720px] w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3 text-right">Approved amount</th><th className="px-5 py-3 text-right">This payroll</th><th className="px-5 py-3 text-right">Monthly recovery</th><th className="px-5 py-3 text-right">Remaining balance</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {recoveryRows.map(({ slip, recovery, monthly, outstanding, approvedAmount, notice }) => <tr key={`loan-recovery-${slip.id}`} className="h-20 text-slate-700"><td className="px-5 py-4"><p className="font-semibold text-slate-900">{slip.employee?.firstName} {slip.employee?.lastName}</p><p className="text-xs text-slate-500">{slip.employee?.employeeCode || "WP-EMP"}</p>{notice ? <p className="mt-1 max-w-[280px] whitespace-normal text-[11px] font-medium text-amber-700">{notice}</p> : null}</td><td className="px-5 py-4 text-right">{formatCurrency(approvedAmount)}</td><td className="px-5 py-4 text-right font-semibold text-amber-700">{formatCurrency(recovery)}</td><td className="px-5 py-4 text-right">{formatCurrency(monthly)}</td><td className="px-5 py-4 text-right font-semibold text-slate-900">{formatCurrency(showingPreview ? Math.max(0, outstanding - recovery) : outstanding)}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showingPreview && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p><span className="font-semibold">Calculated preview for {selectedMonth}/{selectedYear}.</span> Generate payroll after the cycle ends to create official payslips.</p>
        </div>
      )}

      {/* Payslips Table */}
      <div className="min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
        <div className="max-w-full overflow-x-auto">
          <table className="min-w-[1680px] w-full whitespace-nowrap text-left text-[13px] text-slate-700">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200 font-semibold">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-50 py-3.5 px-4">Employee</th>
                <th className="py-3.5 px-4">Period</th>
                <th className="py-3.5 px-4">Present</th>
                <th className="py-3.5 px-4">Overtime</th>
                <th className="py-3.5 px-4">Late deduction</th>
                <th className="py-3.5 px-4">Pause deduction</th>
                <th className="py-3.5 px-4">LOP deduction</th>
                <th className="py-3.5 px-4">Short-hours deduction</th>
                <th className="py-3.5 px-4">Advance / loan recovery</th>
                <th className="py-3.5 px-4">Monthly Basic</th>
                <th className="py-3.5 px-4">Travel allowance</th>
                <th className="py-3.5 px-4">Gross</th>
                <th className="py-3.5 px-4">Deductions</th>
                <th className="py-3.5 px-4">Net Take-Home</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Payslip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                // Row-shaped placeholders keep the table height steady while records load.
                Array.from({ length: 6 }).map((_, row) => (
                  <tr key={`payroll-skeleton-${row}`} aria-hidden="true">
                    <td className="sticky left-0 z-[1] bg-white py-3.5 px-4">
                      <span className="skeleton-shimmer block h-4 w-32 rounded-md" />
                      <span className="skeleton-shimmer mt-1.5 block h-3 w-16 rounded-md" />
                    </td>
                    {Array.from({ length: 14 }).map((__, col) => (
                      <td key={col} className="py-3.5 px-4">
                        <span className={`skeleton-shimmer block h-4 rounded-md ${col % 3 === 0 ? "w-20" : col % 3 === 1 ? "w-14" : "w-16"}`} />
                      </td>
                    ))}
                    <td className="py-3.5 px-4 text-right"><span className="skeleton-shimmer ml-auto block h-8 w-20 rounded-lg" /></td>
                  </tr>
                ))
              ) : displayPayslips.length === 0 ? (
                <tr>
                  <td colSpan={16} className="text-center py-12 text-slate-500">
                    No payslips for this cycle yet. Use "Generate payroll" to create them.
                  </td>
                </tr>
              ) : (
                visiblePayslips.map((slip) => (
                  <React.Fragment key={slip.id}>
                  <tr className="hover:bg-slate-50/80 transition">
                    <td className="sticky left-0 z-[1] bg-white py-3.5 px-4 font-semibold text-slate-900">
                      <div>
                        {slip.employee?.firstName} {slip.employee?.lastName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {slip.employee?.employeeCode || "WP-EMP"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      Month {slip.month} / {slip.year}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-emerald-700">
                      {Number(slip.presentDays ?? 0)} days
                    </td>
                    <td className="py-3.5 px-4 font-mono text-indigo-700">
                      <div className="flex items-center gap-2">
                        <span>{Number(slip.overtimeHours ?? 0).toFixed(2)} hrs / {formatCurrency(Number(slip.overtimePay ?? 0))}</span>
                        {canFinalizePayroll && !showingPreview && !['APPROVED', 'DISBURSED', 'PAID'].includes(String(slip.status)) && (
                          <span className="group relative inline-flex shrink-0">
                            <button
                              type="button"
                              disabled={updatingStatusId === slip.id}
                              onClick={() => void handleOvertimeAmountChange(slip)}
                              className="inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg px-1.5 text-amber-600 ring-1 ring-amber-200 transition hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-50 sm:px-2"
                              title="Adjust final overtime hours and amount"
                              aria-label={`Edit overtime amount for ${slip.employee?.employeeCode || "employee"}`}
                              aria-describedby={`overtime-help-${slip.id}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span className="hidden text-[11px] font-semibold sm:inline">Adjust</span>
                            </button>
                            <span
                              id={`overtime-help-${slip.id}`}
                              role="tooltip"
                              className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 hidden w-64 -translate-x-1/2 rounded-xl bg-slate-950 px-3 py-2 text-left text-[11px] font-medium leading-4 text-white shadow-xl group-hover:block group-focus-within:block sm:w-72"
                            >
                              Correct the final overtime hours and amount before payroll approval. A reason is required, and the net salary will be recalculated.
                            </span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-amber-700">
                      {formatCurrency(Number(slip.lateDeduction ?? 0))}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-orange-600">
                      {formatCurrency(Number(slip.pauseDeduction ?? Number(slip.breakDeduction ?? 0) + Number(slip.lunchDeduction ?? 0)))}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-rose-600">
                      {formatCurrency(Number(slip.unpaidLeaveDeduction ?? slip.lopDeduction ?? 0))}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-violet-600">
                      {formatCurrency(Number(slip.hoursShortfallDeduction ?? 0))}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-amber-700">
                      {formatCurrency(Number(slip.loanRecovery ?? 0))}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700">
                      {slip.configuredBaseSalary == null ? "—" : formatCurrency(Number(slip.configuredBaseSalary))}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-sky-700">
                      {formatCurrency(Number(slip.travelAllowance ?? 0))}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700">
                      {formatCurrency(slip.grossSalary)}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-rose-600">
                      {Number(slip.deductionsTotal ?? slip.totalDeductions ?? 0) > 0 ? "-" : ""}
                      {formatCurrency(Number(slip.deductionsTotal ?? slip.totalDeductions ?? 0))}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-emerald-600 text-sm">
                      {formatCurrency(slip.netSalary)}
                    </td>
                    <td className="py-3.5 px-4">
                      {showingPreview ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border bg-slate-50 text-slate-500 border-slate-200">Preview</span>
                      ) : (
                        <select
                          value={slip.status}
                          disabled={updatingStatusId === slip.id || slip.status === "DISBURSED"}
                          onChange={(event) => void handlePayslipStatusChange(slip, event.target.value as "PENDING_APPROVAL" | "ON_HOLD" | "APPROVED" | "DISBURSED" | "REJECTED")}
                          className={`rounded-full px-2.5 py-1 text-xs font-bold border outline-none disabled:cursor-not-allowed disabled:opacity-60 ${
                            slip.status === "DISBURSED" ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                            slip.status === "APPROVED" ? "bg-sky-50 text-sky-700 border-sky-200" :
                            slip.status === "ON_HOLD" ? "bg-rose-50 text-rose-700 border-rose-200" :
                            "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                          aria-label={`Salary status for ${slip.employee?.employeeCode || "employee"}`}
                        >
                          <option value="DRAFT">Draft</option>
                          <option value="PENDING_APPROVAL">In Process</option>
                          <option value="ON_HOLD">Hold</option>
                          <option value="APPROVED">Approved</option>
                          <option value="DISBURSED">Done</option>
                          <option value="REJECTED">Rejected</option>
                        </select>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {showingPreview ? (
                        <button type="button" onClick={() => setPreviewSlipId(slip.id)} className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">
                          Preview payslip
                        </button>
                      ) : (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setSelectedPayslip(slip);
                              setModalOpen(true);
                            }}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition inline-flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View Letterhead
                          </button>
                          <button
                            onClick={() => void handleIndividualPdf(slip)}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition inline-flex items-center gap-1.5"
                            title="Download this employee's official payslip PDF"
                          >
                            <FileText className="w-3.5 h-3.5" /> PDF
                          </button>
                          {canDisburseIndividual && slip.status === "APPROVED" && (
                            <button
                              type="button"
                              disabled={disbursingPayslipId === slip.id}
                              onClick={() => void handleDisburseIndividual(slip)}
                              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition inline-flex items-center gap-1.5 disabled:opacity-50"
                            >
                              {disbursingPayslipId === slip.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                              Distribute
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={payrollPage}
          totalPages={payrollTotalPages}
          total={displayPayslips.length}
          pageSize={payrollPageSize}
          onPageChange={setPayrollPage}
          onPageSizeChange={(size) => { setPayrollPageSize(size); setPayrollPage(1); }}
          pageSizeOptions={[10, 20, 50]}
          noun="payslips"
        />
      </div>
      </>
      )}

      {showingPreview && previewSlipId && (
        <PayslipPreviewModal
          slip={previewRows.find((row) => row.id === previewSlipId)}
          onClose={() => setPreviewSlipId(null)}
        />
      )}

      {/* Formatted Letterhead Payslip Modal */}
      <PayslipModal
        payslip={selectedPayslip}
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}

// A day counts once it is over. Today counts only after the employee has punched out.
function isCompletedDay(row: any, today: string) {
  return row.date < today || (row.date === today && Boolean(row.punchOut));
}

function PayslipPreviewModal({ slip, onClose }: { slip?: Payslip; onClose: () => void }) {
  const [completedOnly, setCompletedOnly] = useState(true);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!slip) return null;

  const allRows: any[] = (slip as any).dailyPayroll || [];
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
  const completed = allRows.filter((row) => isCompletedDay(row, today));
  const rows = completedOnly ? completed : allRows;
  const sum = (key: string) => rows.reduce((total, row) => total + Number(row[key] || 0), 0);
  const deducted = sum("lopDeduction") + sum("lateDeduction") + sum("hoursShortfallDeduction") + sum("pauseDeduction");
  const minutes = sum("workingMinutes");
  const hoursText = (value: number) => (value ? `${Math.floor(value / 60)}h ${value % 60}m` : "—");
  const minus = (value: number) => (value ? `-${formatCurrency(value)}` : formatCurrency(0));
  const stats = [
    { label: completedOnly ? "Completed days" : "Days shown", value: String(rows.length), tone: "text-slate-900" },
    { label: "Hours logged", value: hoursText(minutes), tone: "text-slate-900" },
    { label: "Attendance deductions", value: minus(deducted), tone: "text-rose-600" },
    { label: "Earned from days", value: formatCurrency(sum("earnedSalary")), tone: "text-emerald-700" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Payslip preview" className="flex max-h-[90vh] w-full max-w-5xl flex-col gap-4 overflow-hidden rounded-3xl bg-white p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Payslip preview · {slip.employee?.firstName} {slip.employee?.lastName}</h3>
            <p className="text-xs text-slate-500">{slip.employee?.employeeCode} · Month {slip.month} / {slip.year} · Not an official payslip</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close preview" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-200 p-3">
              <p className="text-xs text-slate-500">{stat.label}</p>
              <p className={`text-lg font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">Day-wise pay only. Allowances, statutory deductions, permission charges, reimbursements and loan recovery are not in these totals.</p>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={completedOnly} onChange={(event) => setCompletedOnly(event.target.checked)} />
            Completed days only
          </label>
        </div>
        <div className="min-h-0 overflow-auto rounded-xl border border-slate-200">
          {rows.length === 0 ? <p className="p-4 text-xs text-slate-500">No completed days yet in this cycle.</p> : (
            <table className="w-full min-w-[900px] whitespace-nowrap text-left text-xs">
              <thead className="sticky top-0 bg-slate-100 text-[10px] uppercase tracking-wider text-slate-500">
                <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Working</th><th className="px-3 py-2 text-right">Per-day salary</th><th className="px-3 py-2 text-right">LOP</th><th className="px-3 py-2 text-right">Late</th><th className="px-3 py-2 text-right">Short hours</th><th className="px-3 py-2 text-right">Pause</th><th className="px-3 py-2 text-right">Earned</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const tone = row.status === "ABSENT" || row.status.includes("UNPAID") || row.status === "HALF_DAY" ? "text-rose-700" : row.status === "LATE" ? "text-amber-700" : "text-emerald-700";
                  return <tr key={row.date}>
                    <td className="px-3 py-2 font-medium text-slate-700">{row.date}</td>
                    <td className={`px-3 py-2 font-semibold ${tone}`}>{row.status}<span className="ml-1 font-normal text-slate-400">{row.note ? `· ${row.note}` : ""}</span></td>
                    <td className="px-3 py-2 text-slate-600">{hoursText(Number(row.workingMinutes || 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-700">{formatCurrency(Number(row.perDaySalary || 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-rose-600">{minus(Number(row.lopDeduction || 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-amber-600">{minus(Number(row.lateDeduction || 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-violet-600">{minus(Number(row.hoursShortfallDeduction || 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-orange-600">{minus(Number(row.pauseDeduction || 0))}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">{formatCurrency(Number(row.earnedSalary || 0))}</td>
                  </tr>;
                })}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100 font-semibold text-slate-900">
                <tr>
                  <td className="px-3 py-2" colSpan={2}>Total ({rows.length} days)</td>
                  <td className="px-3 py-2">{hoursText(minutes)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(sum("perDaySalary"))}</td>
                  <td className="px-3 py-2 text-right font-mono">{minus(sum("lopDeduction"))}</td>
                  <td className="px-3 py-2 text-right font-mono">{minus(sum("lateDeduction"))}</td>
                  <td className="px-3 py-2 text-right font-mono">{minus(sum("hoursShortfallDeduction"))}</td>
                  <td className="px-3 py-2 text-right font-mono">{minus(sum("pauseDeduction"))}</td>
                  <td className="px-3 py-2 text-right font-mono text-emerald-700">{formatCurrency(sum("earnedSalary"))}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

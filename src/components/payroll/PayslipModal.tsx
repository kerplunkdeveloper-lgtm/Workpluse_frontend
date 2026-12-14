"use client";

import React, { useRef, useState, useEffect } from "react";
import { Payslip } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import { payrollApi } from "@/lib/api";
import { Printer, Download, X, QrCode, Loader2, HelpCircle, ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import { toast } from "sonner";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import StatementPayslip from "./StatementPayslip";
import PayslipHtmlFrame from "./PayslipHtmlFrame";
import { missingPayslipFields, payslipHtmlData } from "@/lib/payslipHtml";

interface PayslipModalProps {
  payslip: Payslip | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function PayslipModal({ payslip, isOpen, onClose }: PayslipModalProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const htmlFrameRef = useRef<HTMLIFrameElement>(null);
  const [details, setDetails] = useState<any>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    async function loadFullDetails() {
      if (!isOpen || !payslip) return;
      setLoadingDetails(true);
      try {
        const res = await payrollApi.getPayslipDetails(payslip.id);
        if (res?.success && res.data) {
          setDetails(res.data);
        } else {
          setDetails(null);
        }
      } catch {
        setDetails(null);
      } finally {
        setLoadingDetails(false);
      }
    }
    loadFullDetails();
  }, [isOpen, payslip]);

  if (!isOpen || !payslip) return null;

  const handlePrint = () => {
    if (htmlFrameRef.current) htmlFrameRef.current.contentWindow?.print();
    else window.print();
  };

  const handleDownloadPdf = async () => {
    try {
      setDownloadingPdf(true);
      const blob = await payrollApi.downloadPayslipPdf(payslip.id);
      const url = window.URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      const monthNames = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
      ];
      const mStr = monthNames[payslip.month - 1] || `Month_${payslip.month}`;
      const empCode = payslip.employee?.employeeCode || "EMP";
      link.setAttribute("download", `Payslip_${mStr}_${payslip.year}_${empCode}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Payslip PDF downloaded successfully!");
    } catch (err: any) {
      toast.error(err.message || "Failed to download PDF. Please try Print / Save PDF.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const monthString = monthNames[payslip.month - 1] || `Month ${payslip.month}`;

  // Company and Template overrides
  const template = details?.template || null;
  const companyName =
    details?.organization?.name ||
    template?.companyName ||
    (payslip as any).organization?.name ||
    "Enterprise Organization";

  const companyAddress =
    details?.organization?.address ||
    (template?.addressLine1 ? `${template.addressLine1}${template.addressLine2 ? ", " + template.addressLine2 : ""}` : "") ||
    "";

  const logoUrl = details?.organization?.logoUrl || template?.logoUrl || "/clocked-attendance-logo.png";
  const taxLabel = details?.organization?.taxIdentifierLabel || template?.taxIdentifierLabel || "CIN / GSTIN";
  const taxValue = details?.organization?.taxIdentifierValue || template?.taxIdentifierValue || "";
  const primaryColor = template?.primaryColor || "#4f46e5";
  const headerLayout = template?.headerLayout || "SPLIT";
  // The statement layout needs the full details payload; until it loads, show the default view.
  const useStatementLayout = (template?.templateKey === "STATEMENT_CLASSIC" || template?.templateKey === "STATEMENT_YTD") && Boolean(details);

  // The company's own HTML. A file without the required fields falls back to the standard layout.
  const useHtmlLayout = template?.templateKey === "CUSTOM_HTML" && Boolean(details) && missingPayslipFields(template.customHtml).length === 0;

  // Section Visibility Toggles (default true if not configured)
  const showBank = template?.showBankDetails ?? true;
  const showPan = template?.showPanUan ?? true;
  const showAttendance = template?.showAttendanceSummary ?? true;
  const showWords = template?.showNetSalaryInWords ?? true;
  const showQr = template?.showBarcodeOrQr ?? true;

  const signatoryName = template?.signatoryName || "Authorized Signatory";
  const signatoryTitle = template?.signatoryTitle || "Head of Human Resources & Finance";
  const signatureImageUrl = template?.signatureImageUrl || null;
  const declarationText =
    template?.declarationText ||
    "This is an electronically verified payslip generated by Clocked HRMS. No physical signature is required.";

  // Numbers & Rates
  const workingDays = Number(details?.attendance?.workingDays || payslip.workingDays || 26);
  const basicSalary = Number(details?.totals?.baseSalary ?? payslip.baseSalary ?? payslip.basicSalary ?? 0);
  const monthlyBasic = details?.totals?.configuredBaseSalary ?? payslip.configuredBaseSalary;
  const hra = Number(details?.earnings?.find((item: any) => item.label.includes("HRA"))?.amount ?? payslip.hra ?? 0);
  const transport = Number(details?.earnings?.find((item: any) => item.label === "Transport Allowance")?.amount ?? payslip.transport ?? 0);
  const special = Number(details?.earnings?.find((item: any) => item.label === "Special Allowance")?.amount ?? payslip.special ?? 0);
  const otherAllowance = Number(details?.earnings?.find((item: any) => item.label === "Other Allowance")?.amount ?? payslip.otherAllowance ?? 0);
  const overtimeHours = Number(details?.attendance?.overtimeHours ?? (payslip as any).overtimeHours ?? 0);
  const overtimePay = Number(details?.attendance?.overtimePay ?? payslip.overtimePay ?? 0);
  const weeklyOffWorkPay = Number((payslip as any).weeklyOffWorkPay ?? details?.earnings?.find((item: any) => item.category === "WEEKLY_OFF_WORK")?.amount ?? 0);
  const travelAllowance = Number((payslip as any).travelAllowance ?? details?.earnings?.find((item: any) => item.category === "TRAVEL_ALLOWANCE")?.amount ?? 0);
  const reimbursements = Number(details?.totals?.reimbursements ?? (payslip as any).reimbursements ?? 0);
  const shootSettlements = Array.isArray(details?.shootSettlements) ? details.shootSettlements : [];
  const dailyPayroll = Array.isArray(details?.dailyPayroll) ? details.dailyPayroll : [];
  const derivedHolidayList = dailyPayroll
    .filter((row: any) => row.status === "HOLIDAY" || row.status === "WEEK_OFF")
    .map((row: any) => ({ date: row.date, name: row.holidayName || row.note || "Holiday" }));
  const derivedCompanyLeaveList = dailyPayroll
    .filter((row: any) => row.status === "COMPANY_LEAVE_PAID" || row.status === "COMPANY_LEAVE_UNPAID")
    .map((row: any) => ({
      date: row.date,
      title: (row.companyLeaveTitles || []).join(", ") || row.note || "Company leave",
      isPaid: row.status === "COMPANY_LEAVE_PAID",
    }));
  const holidayList = Array.isArray(details?.attendance?.holidayList)
    ? details.attendance.holidayList
    : (Array.isArray((payslip as any).holidayList) ? (payslip as any).holidayList : derivedHolidayList);
  const companyLeaveList = Array.isArray(details?.attendance?.companyLeaveList)
    ? details.attendance.companyLeaveList
    : (Array.isArray((payslip as any).companyLeaveList) ? (payslip as any).companyLeaveList : derivedCompanyLeaveList);

  const grossSalary = Number(details?.totals?.grossSalary ?? payslip.grossSalary ?? (basicSalary + hra + transport + special + otherAllowance + overtimePay + weeklyOffWorkPay + travelAllowance));
  const totalDeductions = Number(details?.totals?.totalDeductions ?? payslip.deductionsTotal ?? payslip.totalDeductions ?? 0);
  const netSalary = Number(details?.totals?.netSalary ?? payslip.netSalary ?? 0);

  // Deductions breakdown
  const unpaidLeaveDays = Number(details?.attendance?.unpaidLeaveDays ?? (payslip as any).unpaidLeaveDays ?? 0);
  const lopDeduction = Number(details?.attendance?.lopDeduction ?? (payslip as any).unpaidLeaveDeduction ?? (payslip as any).lopDeduction ?? 0);
  const hoursShortfallDeduction = Number(details?.attendance?.hoursShortfallDeduction ?? (payslip as any).hoursShortfallDeduction ?? 0);
  const lateDeduction = Number(details?.attendance?.lateDeduction ?? (payslip as any).lateDeduction ?? 0);
  const lateCount = Number(details?.attendance?.lateCount ?? (payslip as any).lateCount ?? 0);
  const lateMinutes = Number(details?.attendance?.lateMinutes ?? (payslip as any).lateMinutes ?? 0);
  const shortfallMinutes = Number(details?.attendance?.shortfallMinutes ?? 0);
  const shortHoursDays = Number(details?.attendance?.shortHoursDays ?? 0);
  const halfDayRows = dailyPayroll.filter((row: any) => row.status === "HALF_DAY");
  const halfDaySalaryMode = String(details?.attendance?.halfDaySalaryMode ?? halfDayRows.find((row: any) => row.halfDaySalaryMode)?.halfDaySalaryMode ?? "HALF_DAY_RATE");
  const halfDayDeduction = Number(details?.attendance?.halfDayDeduction ?? halfDayRows.reduce((sum: number, row: any) => sum + Number(row.halfDayDeduction || 0), 0));
  const permissionDeduction = Number(details?.attendance?.permissionDeduction ?? (payslip as any).permissionDeduction ?? 0);
  const breakDeduction = Number(details?.attendance?.breakDeduction ?? (payslip as any).breakDeduction ?? 0);
  const lunchDeduction = Number(details?.attendance?.lunchDeduction ?? (payslip as any).lunchDeduction ?? 0);
  const breakMethod = String(details?.attendance?.breakDeductionMethod ?? "HOURLY_RATE");
  const lunchMethod = String(details?.attendance?.lunchDeductionMethod ?? "HOURLY_RATE");
  const pauseMethodLabel = (method: string) => method === "HALF_DAY_SALARY" ? "50% daily salary per day with chargeable excess" : method === "FIXED_PER_MINUTE" ? "fixed amount per extra minute" : "salary-based hourly rate";

  const pfDeduction = Number((payslip as any).pfDeduction || 0);
  const esiDeduction = Number((payslip as any).esiDeduction || 0);
  const ptDeduction = Number((payslip as any).ptDeduction || 0);
  const tdsDeduction = Number((payslip as any).tdsDeduction || 0);
  const loanRecovery = Number((payslip as any).loanRecovery || 0);

  // Daily & Hourly Rates
  const dailyRate = details?.rates?.dailyRate || (workingDays > 0 ? Math.round((basicSalary / workingDays) * 100) / 100 : 0);
  const hourlyRate = details?.rates?.hourlyRate || Math.round((dailyRate / 8) * 100) / 100;
  const formatMinutes = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  // Punch times are stored as UTC instants; payroll is always read in IST.
  const formatPunch = (value?: string | null) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "—"
      : date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).toUpperCase();
  };
  const formatDayLabel = (key: string) => {
    const date = new Date(`${String(key).slice(0, 10)}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? key : date.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
  };
  // A missing punch-out day is shown (and charged) once, in its own section above, so it
  // never repeats here as a "short hours" row even on a payslip generated before that rule.
  const shortHourRows = dailyPayroll.filter((row: any) => Number(row.shortfallMinutes || 0) > 0 && !(row.punchIn && !row.punchOut));
  const shortHourTotalMinutes = shortHourRows.reduce((sum: number, row: any) => sum + Number(row.shortfallMinutes || 0), 0);
  const shortHourTotalAmount = shortHourRows.reduce((sum: number, row: any) => sum + Number(row.hoursShortfallDeduction || 0), 0);
  // Punched in but never punched out: worked time is unknown, so payroll counts the
  // day as fully short (and late, if applicable). These are almost always forgotten
  // punch-outs that HR can regularize.
  const missingPunchRows = dailyPayroll.filter((row: any) => row.punchIn && !row.punchOut);
  const missingPunchImpact = (row: any) => Number(row.hoursShortfallDeduction || 0) + Number(row.lateDeduction || 0) + Number(row.lopDeduction || 0);
  const missingPunchTotal = missingPunchRows.reduce((sum: number, row: any) => sum + missingPunchImpact(row), 0);

  // Grouped earnings
  const earningsItems = details?.earnings || [
    { label: "Earned Basic (before deductions)", amount: basicSalary },
    ...(hra > 0 ? [{ label: "House Rent Allowance (HRA)", amount: hra }] : []),
    ...(transport > 0 ? [{ label: "Transport Allowance", amount: transport }] : []),
    ...(special > 0 ? [{ label: "Special Allowance", amount: special }] : []),
    ...(otherAllowance > 0 ? [{ label: "Other Allowance", amount: otherAllowance }] : []),
    ...(overtimePay > 0 ? [{ label: `Overtime Pay (${overtimeHours} hrs)`, amount: overtimePay }] : []),
    ...(weeklyOffWorkPay > 0 ? [{ label: "Weekly-off Work Pay", amount: weeklyOffWorkPay }] : []),
    ...(travelAllowance > 0 ? [{ label: "Location-based Travel Allowance", amount: travelAllowance }] : []),
    ...(reimbursements > 0 ? [{ label: "Approved Expense Reimbursements", amount: reimbursements }] : []),
  ];

  // Compact date list for a deduction, grouped by month: "Nov 3, 22, 25 · Dec 2".
  // `mark` can append a short suffix per day (for example ½ for a half day).
  const datesLabel = (rows: any[], mark?: (row: any) => string) => {
    const byMonth = new Map<string, string[]>();
    rows.forEach((row) => {
      const key = String(row.date).slice(0, 10);
      const parsed = new Date(`${key}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime())) return;
      const month = parsed.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
      const list = byMonth.get(month) || [];
      list.push(`${parsed.getUTCDate()}${mark ? mark(row) : ""}`);
      byMonth.set(month, list);
    });
    return [...byMonth.entries()].map(([month, days]) => `${month} ${days.join(", ")}`).join(" · ");
  };
  const lopRows = dailyPayroll.filter((row: any) => Number(row.lopDeduction || 0) > 0);
  const shortRows = dailyPayroll.filter((row: any) => Number(row.hoursShortfallDeduction || 0) > 0);
  const lateRows = dailyPayroll.filter((row: any) => Number(row.lateDeduction || 0) > 0);
  const permissionRows = dailyPayroll.filter((row: any) => Number(row.approvedPermissionMinutes || 0) > 0);
  const breakRows = dailyPayroll.filter((row: any) => Number(row.breakDeduction || 0) > 0);
  const lunchRows = dailyPayroll.filter((row: any) => Number(row.lunchDeduction || 0) > 0);

  // Grouped deductions
  const attendanceDeductionItems = [
    ...(lopDeduction > 0
      ? [{
          label: `Loss of Pay (Unpaid Leave - ${unpaidLeaveDays} days)`,
          amount: lopDeduction,
          note: `${unpaidLeaveDays} day(s) @ ${formatCurrency(dailyRate)}/day`,
          dates: datesLabel(lopRows, (row) => (Number(row.lopDays) > 0 && Number(row.lopDays) < 1 ? " (½)" : "")),
        }]
      : []),
    ...(hoursShortfallDeduction > 0
      ? [{
          label: "Short Hours Deduction",
          amount: hoursShortfallDeduction,
          note: `${shortHoursDays} day(s) · ${formatMinutes(shortfallMinutes)} below required productive hours`,
          dates: datesLabel(shortRows),
        }]
      : []),
    ...(lateDeduction > 0
      ? [{
          label: "Late Arrival Deduction",
          amount: lateDeduction,
          note: "Late arrivals exceeding policy threshold",
          dates: datesLabel(lateRows),
        }]
      : []),
    ...(permissionDeduction > 0
      ? [{
          label: "Permission / Excess Hours Deduction",
          amount: permissionDeduction,
          note: `Excess hours @ ${formatCurrency(hourlyRate)}/hr`,
          // The excess is calculated for the whole month, so these are the days permission was taken.
          dates: permissionRows.length ? `Permission taken: ${datesLabel(permissionRows)}` : "",
        }]
      : []),
    ...(breakDeduction > 0
      ? [{
          label: "Extra Break Deduction",
          amount: breakDeduction,
          note: `Break time beyond allowance · ${pauseMethodLabel(breakMethod)}`,
          dates: datesLabel(breakRows),
        }]
      : []),
    ...(lunchDeduction > 0
      ? [{
          label: "Extra Lunch Deduction",
          amount: lunchDeduction,
          note: `Lunch time beyond allowance · ${pauseMethodLabel(lunchMethod)}`,
          dates: datesLabel(lunchRows),
        }]
      : []),
  ];

  const statutoryAndOtherDeductions = [
    ...(pfDeduction > 0 ? [{ label: "Provident Fund (PF)", amount: pfDeduction }] : []),
    ...(esiDeduction > 0 ? [{ label: "Employee State Insurance (ESI)", amount: esiDeduction }] : []),
    ...(ptDeduction > 0 ? [{ label: "Professional Tax (PT)", amount: ptDeduction }] : []),
    ...(tdsDeduction > 0 ? [{ label: "Tax Deducted at Source (TDS)", amount: tdsDeduction }] : []),
    ...(loanRecovery > 0 ? [{ label: "Loan / Advance Recovery", amount: loanRecovery }] : []),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/80 p-2 backdrop-blur-sm sm:items-center sm:p-4 print:static print:block print:overflow-visible print:bg-transparent print:p-0">
      <div className="relative my-2 flex max-h-[calc(100dvh-1rem)] w-full max-w-6xl flex-col overflow-y-auto overscroll-contain rounded-2xl bg-white p-3 text-slate-900 shadow-2xl sm:my-8 sm:max-h-[calc(100dvh-4rem)] sm:rounded-3xl sm:p-6 lg:p-10 print:my-0 print:block print:max-h-none print:overflow-visible print:rounded-none print:p-0 print:shadow-none print:w-full print:max-w-none">
        
        {/* Top Control Bar (Hidden on print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-slate-200 mb-6 print:hidden">
          <div className="flex items-center gap-2">
            <span
              className="px-3 py-1 rounded-full text-xs font-bold border"
              style={{ backgroundColor: `${primaryColor}15`, color: primaryColor, borderColor: `${primaryColor}30` }}
            >
              Payslip #{details?.referenceNo || payslip.id.slice(0, 8).toUpperCase()}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                payslip.status === "PAID" || (payslip.status as string) === "DISBURSED"
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {payslip.status}
            </span>
            {loadingDetails && (
              <span className="skeleton-shimmer inline-block h-4 w-32 rounded-md" aria-label="Loading full breakdown" />
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Download Official PDF. The server PDF cannot draw custom HTML, so that layout saves through Print. */}
            {!useHtmlLayout && <button
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="px-3.5 py-2 rounded-xl text-white font-semibold text-xs flex items-center gap-2 shadow-sm transition hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: primaryColor }}
              title="Download executive PDF payslip file"
            >
              {downloadingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin text-white" />
              ) : (
                <Download className="w-4 h-4 text-white" />
              )}
              <span>{downloadingPdf ? "Generating PDF..." : "Download PDF"}</span>
            </button>}

            {/* Print / Save PDF via Browser */}
            <button
              onClick={handlePrint}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-2 transition"
              title="Print directly or save as PDF"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              <span className="hidden sm:inline">{useHtmlLayout ? "Print / Save PDF" : "Print"}</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              aria-label="Close payslip modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Payslip Letterhead Document */}
        {useHtmlLayout ? (
          <div className="min-w-0 overflow-x-auto">
            <PayslipHtmlFrame frameRef={htmlFrameRef} template={template.customHtml} data={payslipHtmlData(details, { companyName, companyAddress, logoUrl })} />
          </div>
        ) : useStatementLayout ? (
          <div ref={printRef} className="min-w-0 text-slate-800">
            <StatementPayslip
              details={details}
              companyName={companyName}
              companyAddress={companyAddress}
              logoUrl={logoUrl}
              periodLabel={`${monthString} ${payslip.year}`}
            />
          </div>
        ) : (
        <div ref={printRef} className="min-w-0 space-y-6 text-slate-800">

          {/* 1. Header rendered based on Company Template headerLayout */}
          {headerLayout === "BANNER" ? (
            <div
              className="p-6 rounded-2xl text-white flex flex-wrap items-center justify-between gap-5 shadow-sm"
              style={{ backgroundColor: primaryColor }}
            >
              <div className="flex min-w-0 items-center gap-3">
                {logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <AuthenticatedImage src={logoUrl} alt="Logo" className="w-12 h-12 object-contain bg-white rounded-xl p-1 shrink-0" />
                )}
                <div className="min-w-0">
                  <h2 className="break-words text-xl font-bold tracking-tight">{companyName}</h2>
                  <p className="break-words text-xs text-white/80">{companyAddress}</p>
                  {taxValue && (
                    <p className="text-xs text-white/70 mt-0.5">{taxLabel}: {taxValue}</p>
                  )}
                </div>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-white/20 uppercase tracking-wider block mb-0.5">
                  Salary Payslip
                </span>
                <span className="text-sm font-bold">{monthString} {payslip.year}</span>
              </div>
            </div>
          ) : headerLayout === "CENTERED" ? (
            <div className="text-center pb-6 border-b-2" style={{ borderColor: primaryColor }}>
              {logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <AuthenticatedImage src={logoUrl} alt="Logo" className="w-12 h-12 object-contain mx-auto mb-2" />
              )}
              <h2 className="break-words text-xl font-bold text-slate-900 tracking-tight">{companyName}</h2>
              <p className="break-words text-xs text-slate-500 mt-0.5">{companyAddress}</p>
              {taxValue && (
                <p className="text-xs text-slate-400 mt-0.5">
                  {taxLabel}: <span className="font-semibold text-slate-600">{taxValue}</span>
                </p>
              )}
              <div
                className="inline-flex items-center gap-2 mt-2 px-3 py-1 rounded-full text-xs font-bold text-white shadow-xs"
                style={{ backgroundColor: primaryColor }}
              >
                <span>Payslip for {monthString} {payslip.year}</span>
              </div>
            </div>
          ) : (
            /* SPLIT DUAL LAYOUT */
            <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b-2" style={{ borderColor: primaryColor }}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 shadow-xs border border-slate-200 p-1 flex items-center justify-center bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                <AuthenticatedImage src={logoUrl} alt="Company Logo" className="max-w-full max-h-full object-contain" />
                  </div>
                  <div>
                    <h2 className="break-words text-xl font-bold tracking-tight text-slate-900">{companyName}</h2>
                    <p className="max-w-sm break-words text-xs text-slate-500">{companyAddress}</p>
                  </div>
                </div>
                {taxValue && (
                  <p className="text-xs text-slate-400 mt-1.5 ml-1">
                    {taxLabel}: <span className="font-semibold text-slate-600">{taxValue}</span>
                  </p>
                )}
              </div>

              <div className="shrink-0 text-left sm:text-right">
                <span className="inline-block px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-slate-100 text-slate-700 mb-1">
                  Salary Payslip
                </span>
                <p className="text-base font-bold" style={{ color: primaryColor }}>
                  {monthString} {payslip.year}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Generated: {formatDate(payslip.createdAt)}
                </p>
              </div>
            </div>
          )}

          {/* 2. Employee Profile Grid */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-2xl bg-slate-50/80 border border-slate-200 text-xs">
            <div className="min-w-0">
              <span className="text-slate-400 block text-xs uppercase font-bold tracking-wider">Employee Name</span>
              <span className="block break-words font-bold text-slate-900 text-sm">
                {details?.employee?.name || `${payslip.employee?.firstName} ${payslip.employee?.lastName || ""}`.trim()}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-slate-400 block text-xs uppercase font-bold tracking-wider">Employee Code</span>
              <span className="block break-words font-bold text-slate-900 font-mono">
                {details?.employee?.employeeCode || payslip.employee?.employeeCode || "WP-EMP-001"}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-slate-400 block text-xs uppercase font-bold tracking-wider">Designation</span>
              <span className="block break-words font-semibold text-slate-800">
                {details?.employee?.designation || (payslip.employee as any)?.designation || "Staff Professional"}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-slate-400 block text-xs uppercase font-bold tracking-wider">Department</span>
              <span className="block break-words font-semibold text-slate-800">
                {details?.employee?.department || payslip.employee?.department?.name || "General Operations"}
              </span>
            </div>

            {showBank && (
              <>
                <div className="min-w-0">
                  <span className="text-slate-400 block text-xs uppercase font-bold tracking-wider">Bank Name</span>
                  <span className="font-semibold text-slate-800">
                    {details?.employee?.bankName || "Salary Account"}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-400 block text-xs uppercase font-bold tracking-wider">Account Number</span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {details?.employee?.accountNumber || "••••••••4892"}
                  </span>
                </div>
              </>
            )}

            {showPan && (
              <>
                <div className="min-w-0">
                  <span className="text-slate-400 block text-xs uppercase font-bold tracking-wider">PAN Number</span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {details?.employee?.panNumber || "—"}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-400 block text-xs uppercase font-bold tracking-wider">UAN / PF Number</span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {details?.employee?.uanNumber || "—"}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* 3. Attendance & Calendar Summary Bar */}
          {showAttendance && (
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 text-center text-xs shadow-xs sm:grid-cols-5 lg:grid-cols-10">
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Working Days</span>
                <span className="font-bold text-slate-900 text-sm">{workingDays}</span>
              </div>
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Present Days</span>
                <span className="font-bold text-emerald-600 text-sm">
                  {details?.attendance?.presentDays !== undefined ? details.attendance.presentDays : Number((payslip as any).presentDays || 0)}
                </span>
              </div>
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Half Days</span>
                <span className="font-bold text-orange-600 text-sm">
                  {Number(details?.attendance?.halfDays ?? (payslip as any).halfDays ?? 0)} days
                </span>
              </div>
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Paid Leaves</span>
                <span className="font-bold text-indigo-600 text-sm">
                  {details?.attendance?.paidLeaveDays !== undefined ? details.attendance.paidLeaveDays : Number((payslip as any).paidLeaveDays || 0)}
                </span>
              </div>
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Holidays</span>
                <span className="font-bold text-sky-600 text-sm">
                  {Math.max(Number(details?.attendance?.holidayDays ?? (payslip as any).holidayDays ?? 0), holidayList.length)} days
                </span>
              </div>
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Company Leave</span>
                <span className="font-bold text-cyan-600 text-sm">
                  {Math.max(Number(details?.attendance?.companyLeaveDays ?? (payslip as any).companyLeaveDays ?? 0), companyLeaveList.length)} days
                </span>
              </div>
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Loss of Pay (LOP)</span>
                <span className="font-bold text-rose-600 text-sm">
                  {unpaidLeaveDays} days
                </span>
                <span className="block text-[10px] text-rose-400">{formatCurrency(lopDeduction)}</span>
              </div>
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Late Marks</span>
                <span className="font-bold text-amber-600 text-sm">
                  {lateCount} days
                </span>
                <span className="block text-[10px] text-amber-400">{formatMinutes(lateMinutes)} · {formatCurrency(lateDeduction)}</span>
              </div>
              <div className="min-w-0 border-r border-slate-100 last:border-none">
                <span className="text-xs text-slate-400 block font-medium">Short Hours</span>
                <span className="font-bold text-violet-600 text-sm">
                  {shortHoursDays} days
                </span>
                <span className="block text-[10px] text-violet-400">{formatMinutes(shortfallMinutes)} · {formatCurrency(Number(details?.attendance?.hoursShortfallDeduction || 0))}</span>
              </div>
              <div className="min-w-0">
                <span className="text-xs text-slate-400 block font-medium">Overtime</span>
                <span className="font-bold text-sm" style={{ color: primaryColor }}>
                  {overtimeHours} hrs
                </span>
                <span className="block text-[10px]" style={{ color: `${primaryColor}99` }}>{formatCurrency(overtimePay)}</span>
              </div>
            </div>
          )}

          {(holidayList.length > 0 || companyLeaveList.length > 0) && (
            <section className="grid gap-3 md:grid-cols-2">
              {holidayList.length > 0 && (
                <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div><h3 className="text-xs font-bold uppercase tracking-wider text-sky-800">Holidays</h3><p className="mt-1 text-xs text-sky-700">Paid holidays included in this payroll cycle.</p></div>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200">{holidayList.length} days</span>
                  </div>
                  <div className="mt-3 space-y-1.5">{holidayList.map((holiday: any) => <div key={`${holiday.date}-${holiday.name}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-lg bg-white px-3 py-2 text-xs"><span className="min-w-0 break-words font-semibold text-slate-800">{holiday.name || "Holiday"}</span><span className="shrink-0 font-mono text-slate-500">{holiday.date}</span></div>)}</div>
                </div>
              )}
              {companyLeaveList.length > 0 && (
                <div className="rounded-2xl border border-cyan-200 bg-cyan-50/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div><h3 className="text-xs font-bold uppercase tracking-wider text-cyan-800">Company leave</h3><p className="mt-1 text-xs text-cyan-700">Organization or branch leave applied to this employee.</p></div>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-cyan-700 ring-1 ring-cyan-200">{companyLeaveList.length} days</span>
                  </div>
                  <div className="mt-3 space-y-1.5">{companyLeaveList.map((leave: any) => <div key={`${leave.date}-${leave.title}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-lg bg-white px-3 py-2 text-xs"><span className="min-w-0 break-words font-semibold text-slate-800">{leave.title || "Company leave"} <span className={leave.isPaid ? "text-emerald-600" : "text-rose-600"}>({leave.isPaid ? "Paid" : "Unpaid"})</span></span><span className="shrink-0 font-mono text-slate-500">{leave.date}</span></div>)}</div>
                </div>
              )}
            </section>
          )}

          {loadingDetails && dailyPayroll.length === 0 && (
            <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 print:hidden" role="status" aria-label="Loading daily salary calculation">
              <span className="skeleton-shimmer block h-3.5 w-48 rounded-md" />
              <span className="skeleton-shimmer mt-2 block h-3 w-72 max-w-full rounded-md" />
              <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                {Array.from({ length: 5 }).map((_, index) => (
                  <span key={index} className="skeleton-shimmer block h-4 w-full rounded-md" />
                ))}
              </div>
            </section>
          )}

          {dailyPayroll.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Daily salary calculation</h3><p className="mt-1 text-xs text-slate-500">Per-day salary, late arrival and short-hours impact for this employee.</p></div><span className="text-xs font-semibold text-slate-500">{dailyPayroll.length} days</span></div>
              <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-xs text-indigo-950"><strong>Half-day rule:</strong> {halfDaySalaryMode === "PRO_RATA_HOURS" ? "salary is deducted according to the exact hours worked" : "50% of the daily salary is deducted; if the employee punched but worked less than the half-day minimum, pay follows the hours actually worked"}{halfDayDeduction > 0 ? ` (${formatCurrency(halfDayDeduction)} total)` : ""}.</div><div className="mt-3 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-white"><table className="w-full min-w-[1080px] text-left text-[11px]"><thead className="sticky top-0 z-20 bg-slate-100 uppercase tracking-wider text-slate-400"><tr><th className="sticky left-0 z-20 bg-slate-100 px-3 py-2">Date</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Punch in</th><th className="px-3 py-2 text-right">Punch out</th><th className="px-3 py-2 text-right">Worked / Required</th><th className="px-3 py-2 text-right">Total time</th><th className="px-3 py-2 text-right">Per-day</th><th className="px-3 py-2 text-right">LOP</th><th className="px-3 py-2 text-right">Late</th><th className="px-3 py-2 text-right">Short hours</th><th className="px-3 py-2 text-right">Earned</th></tr></thead><tbody className="divide-y divide-slate-100">{dailyPayroll.map((row: any) => <tr key={row.date}><td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-700 whitespace-nowrap shadow-[1px_0_0_#e2e8f0]">{formatDayLabel(row.date)}</td><td className={`px-3 py-2 font-semibold whitespace-nowrap ${row.status === "ABSENT" || row.status.includes("UNPAID") || row.status === "HALF_DAY" ? "text-rose-700" : row.status === "LATE" || row.status === "SHORT_HOURS" ? "text-amber-700" : ["HOLIDAY", "WEEK_OFF"].includes(row.status) || row.status.startsWith("COMPANY_LEAVE") ? "text-slate-500" : "text-emerald-700"}`}>{String(row.status).replace(/_/g, " ")}{row.status === "ABSENT" && row.punchIn && !row.punchOut ? <span className="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-800">no punch-out</span> : null}</td><td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">{formatPunch(row.punchIn)}</td><td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">{formatPunch(row.punchOut)}</td><td className="px-3 py-2 text-right font-mono text-slate-600">{formatMinutes(Number(row.workingMinutes || 0))} / {formatMinutes(Number(row.requiredProductiveMinutes || 0))}</td><td className="px-3 py-2 text-right font-mono font-semibold text-indigo-700">{formatMinutes(Number(row.totalAttendanceMinutes ?? (Number(row.workingMinutes || 0) + Number(row.breakMinutes || 0) + Number(row.lunchMinutes || 0))))}</td><td className="px-3 py-2 text-right font-mono">{formatCurrency(Number(row.perDaySalary || 0))}</td><td className="px-3 py-2 text-right font-mono text-rose-600">{Number(row.lopDeduction || 0) ? `-${formatCurrency(Number(row.lopDeduction))}` : formatCurrency(0)}</td><td className="px-3 py-2 text-right font-mono text-amber-600">{Number(row.lateMinutes || 0) ? formatMinutes(Number(row.lateMinutes)) : "-"}</td><td className="px-3 py-2 text-right font-mono text-violet-600">{Number(row.shortfallMinutes || 0) ? formatMinutes(Number(row.shortfallMinutes)) : "-"}</td><td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">{formatCurrency(Number(row.earnedSalary || 0))}</td></tr>)}</tbody></table></div>
            </section>
          )}

          {missingPunchRows.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800">Missing punch-out</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    These days have a punch-in but no punch-out, so no working hours were recorded and each day is counted as absent (one day of pay). If the employee did work these days, regularize them in Attendance and regenerate payroll.
                  </p>
                </div>
                <span className="text-xs font-semibold text-amber-800">{missingPunchRows.length} day{missingPunchRows.length === 1 ? "" : "s"} · {formatCurrency(missingPunchTotal)} deducted</span>
              </div>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {missingPunchRows.map((row: any) => (
                  <li key={`missing-punch-${row.date}`} className="flex items-center justify-between gap-3 rounded-xl border border-amber-100 bg-white px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="block font-semibold text-slate-800">{formatDayLabel(row.date)}</span>
                      <span className="block text-slate-500">
                        In <span className="font-mono text-slate-700">{formatPunch(row.punchIn)}</span> · Out <span className="rounded bg-amber-100 px-1 font-semibold text-amber-800">missing</span>
                      </span>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-rose-600">{missingPunchImpact(row) > 0 ? `-${formatCurrency(missingPunchImpact(row))}` : formatCurrency(0)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {shortHourRows.length > 0 && (
            <section className="rounded-2xl border border-violet-200 bg-violet-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-violet-800">Short hours breakdown</h3>
                  <p className="mt-1 text-xs text-slate-500">Days where productive hours were below the shift target, with the punch times they came from.</p>
                </div>
                <span className="text-xs font-semibold text-violet-700">{shortHourRows.length} day{shortHourRows.length === 1 ? "" : "s"} · {formatMinutes(shortHourTotalMinutes)} · {formatCurrency(shortHourTotalAmount)}</span>
              </div>
              {/* Phones: one card per day (a 7-column table is unreadable at this width) */}
              <ul className="mt-3 max-h-80 divide-y divide-violet-100 overflow-auto rounded-xl border border-violet-100 bg-white sm:hidden">
                {shortHourRows.map((row: any) => (
                  <li key={`short-card-${row.date}`} className="space-y-1.5 px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">{formatDayLabel(row.date)}</span>
                      <span className="font-mono font-semibold text-rose-600">-{formatCurrency(Number(row.hoursShortfallDeduction || 0))}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-500">
                      <span>In <span className="font-mono text-slate-700">{formatPunch(row.punchIn)}</span></span>
                      <span>Out <span className="font-mono text-slate-700">{formatPunch(row.punchOut)}</span></span>
                      <span>Worked <span className="font-mono text-slate-700">{formatMinutes(Number(row.workingMinutes || 0))}</span></span>
                      <span>Short by <span className="font-mono font-semibold text-violet-700">{formatMinutes(Number(row.shortfallMinutes || 0))}</span></span>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 hidden max-h-64 overflow-auto rounded-xl border border-violet-100 bg-white sm:block">
                <table className="w-full min-w-[760px] text-left text-[11px]">
                  <thead className="sticky top-0 bg-violet-50 uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2 text-right">Punch in</th>
                      <th className="px-3 py-2 text-right">Punch out</th>
                      <th className="px-3 py-2 text-right">Worked</th>
                      <th className="px-3 py-2 text-right">Required</th>
                      <th className="px-3 py-2 text-right">Short by</th>
                      <th className="px-3 py-2 text-right">Deduction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shortHourRows.map((row: any) => (
                      <tr key={`short-${row.date}`}>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{formatDayLabel(row.date)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">{formatPunch(row.punchIn)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">{formatPunch(row.punchOut)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">{formatMinutes(Number(row.workingMinutes || 0))}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">{formatMinutes(Number(row.requiredProductiveMinutes || 0))}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-violet-700">{formatMinutes(Number(row.shortfallMinutes || 0))}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-rose-600">-{formatCurrency(Number(row.hoursShortfallDeduction || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {shootSettlements.length > 0 && (
            <section className="rounded-2xl border border-violet-200 bg-violet-50/50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div><h3 className="text-xs font-bold uppercase tracking-wider text-violet-800">Shoot settlement</h3><p className="mt-1 text-xs text-violet-700">Approved shoot time, recorded travel time and claims included in this payslip.</p></div>
                <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-violet-700 ring-1 ring-violet-200">Payroll included</span>
              </div>
              <div className="mt-3 space-y-2">
                {shootSettlements.map((shoot: any) => (
                  <div key={shoot.id} className="grid grid-cols-2 gap-2 rounded-xl bg-white p-3 text-xs sm:grid-cols-6">
                    <div className="col-span-2 sm:col-span-1"><span className="block text-slate-400">Shoot</span><span className="font-semibold text-slate-900">{shoot.shootName || "Shoot"}</span></div>
                    <div><span className="block text-slate-400">Shoot hours</span><span className="font-semibold text-slate-900">{(Number(shoot.approvedShootMinutes || 0) / 60).toFixed(2)}h</span></div>
                    <div><span className="block text-slate-400">Travel time</span><span className="font-semibold text-slate-900">{(Number(shoot.travelMinutes || 0) / 60).toFixed(2)}h</span></div>
                    <div><span className="block text-slate-400">Travel allowance</span><span className="font-semibold text-sky-800">{formatCurrency(Number(shoot.travelAllowanceAmount || 0))}</span></div>
                    <div><span className="block text-slate-400">Other claims</span><span className="font-semibold text-slate-900">{formatCurrency(Math.max(0, Number(shoot.approvedAllowanceAmount || 0) - Number(shoot.travelAllowanceAmount || 0)) + Number(shoot.approvedExpenseAmount || 0))}</span></div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 4. Earnings & Deductions Breakdown Tables */}
          <p className="text-sm font-semibold">Monthly Basic: {monthlyBasic == null ? "—" : formatCurrency(Number(monthlyBasic))}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Column 1: Earnings (Additions) */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs">
              <div>
                <div
                  className="px-4 py-3 font-bold text-xs uppercase tracking-wide border-b border-slate-200 flex justify-between items-center"
                  style={{ backgroundColor: `${primaryColor}10`, color: primaryColor }}
                >
                  <span className="flex items-center gap-1.5">
                    <ArrowUpCircle className="w-3.5 h-3.5" /> Earnings & Allowances
                  </span>
                  <span>Amount (INR)</span>
                </div>
                
                <div className="p-4 space-y-3 text-xs">
                  {earningsItems.map((item: any, idx: number) => (
                    <div key={idx} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-slate-100 pb-2 last:border-none last:pb-0">
                      <span className="min-w-0 break-words text-slate-600 font-medium">{item.label}</span>
                      <span className="shrink-0 whitespace-nowrap text-right font-semibold text-slate-900">{formatCurrency(item.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Gross Total Bar */}
              <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex justify-between items-center font-bold text-sm">
                <span className="text-slate-800">Gross Earnings</span>
                <span style={{ color: primaryColor }}>{formatCurrency(grossSalary)}</span>
              </div>
            </div>

            {/* Column 2: Deductions (Leave, Hour, Statutory) */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs">
              <div>
                <div className="bg-rose-50/80 px-4 py-3 font-bold text-xs text-rose-700 uppercase tracking-wide border-b border-rose-100 flex justify-between items-center">
                  <span className="flex items-center gap-1.5">
                    <ArrowDownCircle className="w-3.5 h-3.5" /> Deductions & Recoveries
                  </span>
                  <span>Amount (INR)</span>
                </div>

                <div className="p-4 space-y-3 text-xs">
                  {/* Attendance & Leave / Hour Deductions */}
                  {attendanceDeductionItems.length > 0 && (
                    <div className="space-y-2 pb-2 border-b border-slate-100">
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                        Attendance & Hours Deductions
                      </span>
                      {attendanceDeductionItems.map((item, idx) => (
                        <div key={idx} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                          <div className="min-w-0 break-words">
                            <span className="text-rose-700 font-semibold block">{item.label}</span>
                            {item.note && <span className="text-xs text-slate-400 block break-words">{item.note}</span>}
                            {item.dates && <span className="mt-0.5 block break-words text-xs font-medium text-slate-500">{item.dates.startsWith("Permission") ? item.dates : `Dates: ${item.dates}`}</span>}
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-right font-semibold text-rose-600">-{formatCurrency(item.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Statutory & Financial Deductions */}
                  <div className="space-y-2">
                    {attendanceDeductionItems.length > 0 && (
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                        Statutory & Financial
                      </span>
                    )}

                    {statutoryAndOtherDeductions.length > 0 ? (
                      statutoryAndOtherDeductions.map((item, idx) => (
                        <div key={idx} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-slate-100 pb-2 last:border-none last:pb-0">
                          <span className="min-w-0 break-words text-slate-600 font-medium">{item.label}</span>
                          <span className="shrink-0 whitespace-nowrap text-right font-semibold text-slate-800">{formatCurrency(item.amount)}</span>
                        </div>
                      ))
                    ) : attendanceDeductionItems.length === 0 ? (
                      <div className="text-center py-4 text-slate-400 italic">
                        No deductions recorded for this cycle.
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Total Deductions Bar */}
              <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex justify-between items-center font-bold text-sm">
                <span className="text-slate-800">Total Deductions</span>
                <span className="text-rose-600">-{formatCurrency(totalDeductions)}</span>
              </div>
            </div>
          </div>

          {/* 5. Net Salary Take-Home Banner */}
          <div
            className="p-5 sm:p-6 rounded-2xl text-white flex flex-wrap items-center justify-between gap-4 shadow-md"
            style={{ backgroundColor: primaryColor }}
          >
            <div className="min-w-0 flex-1">
              <span className="text-xs font-bold text-white/80 uppercase tracking-wider block">
                Net Take-Home Disbursed Pay
              </span>
              <p className="text-2xl sm:text-3xl font-extrabold mt-0.5">{formatCurrency(netSalary)}</p>
              {showWords && (details?.totals?.netSalaryInWords || details?.netSalaryWords) && (
                <p className="text-xs text-white/90 italic mt-1 font-medium">
                  {details?.totals?.netSalaryInWords || details?.netSalaryWords}
                </p>
              )}
            </div>

            {showQr && (
              <div className="flex max-w-full shrink-0 items-center gap-2.5 bg-white/10 backdrop-blur-xs px-3.5 py-2 rounded-xl text-xs font-mono border border-white/15">
                <QrCode className="w-5 h-5 text-white shrink-0" />
                <div>
                  <span className="block font-bold text-white">AUTHENTICATED</span>
                  <span className="text-white/80 text-xs">ID #{payslip.id.slice(-8).toUpperCase()}</span>
                </div>
              </div>
            )}
          </div>

          {/* 6. Employee-Friendly Salary Calculation Explanation Guide */}
          <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-100 text-xs text-slate-700 space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-indigo-900">
              <HelpCircle className="w-4 h-4 text-indigo-600" />
              <span>How your salary was calculated for this month:</span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs leading-relaxed text-slate-600">
              <div className="min-w-0 break-words">
                <p className="break-words">
                  • <strong className="text-slate-800">Per Day Rate:</strong> {formatCurrency(dailyRate)}/day (Calculated as Basic Salary ÷ {workingDays} working days).
                </p>
                <p className="mt-1 break-words">
                  • <strong className="text-slate-800">Hourly Rate:</strong> {formatCurrency(hourlyRate)}/hr (Calculated as Day Rate ÷ 8 hours for overtime and permission deductions).
                </p>
              </div>

              <div className="min-w-0 break-words">
                <p className="break-words">
                  • <strong className="text-slate-800">Leave Deduction (LOP):</strong> {unpaidLeaveDays > 0 ? `${unpaidLeaveDays} absent day(s) × ${formatCurrency(dailyRate)} = ${formatCurrency(lopDeduction)}` : "No unpaid leave days taken."}
                </p>
                <p className="mt-1 break-words">
                  • <strong className="text-slate-800">Equation:</strong> Gross ({formatCurrency(grossSalary)}) - Deductions ({formatCurrency(totalDeductions)}) {reimbursements > 0 ? `+ Reimbursements (${formatCurrency(reimbursements)})` : ""} = <strong className="text-emerald-700 font-bold">{formatCurrency(netSalary)}</strong>
                </p>
              </div>
            </div>
          </div>

          {/* 7. Footer, Declaration & Authorized Signatory */}
          <div className="pt-6 border-t border-slate-200 flex flex-col items-stretch justify-between gap-5 text-xs text-slate-500 sm:flex-row sm:items-end">
            <div className="min-w-0 max-w-md space-y-1">
              <p className="font-semibold text-slate-800">Compliance & Authenticity Notice:</p>
              <p className="text-xs leading-relaxed text-slate-500">{declarationText}</p>
            </div>

            <div className="space-y-1 text-left sm:ml-auto sm:text-right">
              {signatureImageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={signatureImageUrl} alt="Signature Stamp" className="h-10 object-contain ml-auto" />
              )}
              <div className="w-44 border-t border-slate-300 mt-2 pt-1.5 text-center">
                <span className="text-xs font-bold text-slate-800 block">{signatoryName}</span>
                <p className="text-xs text-slate-400">{signatoryTitle}</p>
              </div>
            </div>
          </div>

        </div>
        )}
      </div>
    </div>
  );
}

"use client";

import React, { useState, useEffect } from "react";
import { offboardingApi } from "@/lib/api";

import { Printer, X, FileText, ShieldCheck, Award, ScrollText, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import CompanyLogo from "@/components/ui/CompanyLogo";

interface ExitDocumentsModalProps {
  exitId: string;
  isOpen: boolean;
  onClose: () => void;
  defaultDocType?: string;
}

function SignatureAssets({ branding }: { branding: any }) {
  return (
    <div className="flex h-14 items-end gap-3">
      {branding?.signatureImageUrl && <AuthenticatedImage src={branding.signatureImageUrl} alt="Authorized signature" className="max-h-12 max-w-32 object-contain" />}
      {branding?.stampImageUrl && <AuthenticatedImage src={branding.stampImageUrl} alt="Company stamp" className="max-h-14 max-w-14 object-contain" />}
    </div>
  );
}

export default function ExitDocumentsModal({
  exitId,
  isOpen,
  onClose,
  defaultDocType = "FF_STATEMENT",
}: ExitDocumentsModalProps) {
  const [docType, setDocType] = useState<string>(defaultDocType);
  const [docData, setDocData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [includeTemplate, setIncludeTemplate] = useState(true);
  const [printQueued, setPrintQueued] = useState(false);

  const fetchDoc = async (type: string) => {
    setLoading(true);
    try {
      const res = await offboardingApi.getDocument(exitId, type);
      if (res?.success && res.data) {
        setDocData(res.data);
      } else {
        toast.error("Failed to load document data");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not generate document");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && exitId) {
      // Fetching a document is the synchronization side effect for this modal.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchDoc(docType);
    }
  }, [isOpen, exitId, docType]);

  useEffect(() => {
    if (!printQueued) return;
    const timer = window.setTimeout(() => {
      window.print();
      setPrintQueued(false);
      setIncludeTemplate(true);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [printQueued]);

  if (!isOpen) return null;

  const handlePrint = (withTemplate: boolean) => {
    setIncludeTemplate(withTemplate);
    setPrintQueued(true);
  };

  const org = docData?.organization || { name: "", address: "", email: "", phone: "" };

  const emp = docData?.employee || {};
  const settlement = docData?.settlement;
  const clearances = docData?.clearances || [];
  const template = docData?.template || {};
  const customTemplates = (template.customTemplates || []).filter((item: any) => item?.enabled);
  const selectedCustomTemplate = customTemplates.find((item: any) => item.id === docType);
  const primaryColor = template.branding?.primaryColor || "#4f46e5";
  const experienceParagraphDefaults = [
    "This is to certify that {{employeeName}} (Employee ID: {{employeeCode}}) was gainfully employed with {{companyName}} from {{joiningDate}} to {{lastWorkingDay}}.",
    "At the time of leaving the organization, {{employeeName}} was holding the position of {{designation}} in the {{department}} department, operating out of our {{branch}} office.",
    "During their tenure of employment with us, we observed them to be diligent, sincere, result-oriented, and professional in their conduct. Their character and commitment towards assigned responsibilities have been exemplary.",
    "We certify that they have performed their duties to our complete satisfaction and we wish them great success in all their future pursuits.",
  ];
  const experienceParagraphs = experienceParagraphDefaults
    .map((fallback, index) => {
      const value = template.EXPERIENCE_LETTER?.[`paragraph${index + 1}`];
      return value == null ? fallback : String(value);
    })
    .filter((paragraph) => paragraph.trim());
  const interpolate = (value: string) => String(value || "")
    .replaceAll("{{companyName}}", org.name)
    .replaceAll("{{employeeName}}", emp.name || "")
    .replaceAll("{{employeeCode}}", emp.code || "")
    .replaceAll("{{designation}}", emp.designation || "")
    .replaceAll("{{department}}", emp.department || "")
    .replaceAll("{{branch}}", emp.branch || "")
    .replaceAll("{{joiningDate}}", emp.joiningDate || "")
    .replaceAll("{{lastWorkingDay}}", emp.lastWorkingDay || "")
    .replaceAll("{{resignationDate}}", docData?.exit?.resignationDate || "");

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-6 overflow-y-auto print:p-0 print:bg-white print:fixed print:inset-0">
      <style jsx global>{`
        @page {
          size: A4 portrait;
          margin: 0;
        }
        @media print {
          body * {
            visibility: hidden;
          }
          #print-document-container,
          #print-document-container * {
            visibility: visible;
          }
          #print-document-container {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            background: white !important;
            color: #0f172a !important;
            padding: 24px !important;
            box-shadow: none !important;
            border: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-2xl flex flex-col my-auto max-h-[94vh] print:max-h-none print:border-none print:shadow-none print:bg-white">
        {/* Modal Controls Header */}
        <div className="no-print shrink-0 p-4 px-6 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          {/* Document Switcher Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              onClick={() => setDocType("FF_STATEMENT")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                docType === "FF_STATEMENT"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white text-slate-600 hover:text-slate-900 border border-slate-200"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              F&F Statement
            </button>
            <button
              onClick={() => setDocType("CLEARANCE_CERTIFICATE")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                docType === "CLEARANCE_CERTIFICATE"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white text-slate-600 hover:text-slate-900 border border-slate-200"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              No-Dues Clearance
            </button>
            <button
              onClick={() => setDocType("RELIEVING_LETTER")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                docType === "RELIEVING_LETTER"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white text-slate-600 hover:text-slate-900 border border-slate-200"
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              Relieving Letter
            </button>
            <button
              onClick={() => setDocType("EXPERIENCE_LETTER")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                docType === "EXPERIENCE_LETTER"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white text-slate-600 hover:text-slate-900 border border-slate-200"
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              Experience Letter
            </button>
            {customTemplates.map((item: any) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setDocType(item.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${docType === item.id ? "border-indigo-600 bg-indigo-600 text-white shadow-xs" : "border-slate-200 bg-white text-slate-600 hover:text-slate-900"}`}
              >
                <FileText className="h-3.5 w-3.5" />
                {item.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handlePrint(true)}
              disabled={loading}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-xs transition"
              title="Print document or save as PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              onClick={() => handlePrint(false)}
              disabled={loading}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition disabled:cursor-not-allowed disabled:opacity-50"
              title="Print without the company template, then choose Save as PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              Save PDF · no template
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white hover:bg-rose-50 hover:text-rose-600 text-slate-500 border border-slate-200 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Document Preview Canvas */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-100 flex justify-center print:p-0 print:bg-white">
          {loading ? (
            <div className="w-full max-w-3xl space-y-5 rounded-2xl bg-white p-8 shadow-xl sm:p-12" aria-busy="true" aria-label="Loading official document"><div className="flex items-start justify-between border-b pb-5"><div className="w-2/3 space-y-3"><div className="skeleton-shimmer h-7 w-2/3 rounded-md" /><div className="skeleton-shimmer h-4 w-full rounded-md" /><div className="skeleton-shimmer h-4 w-3/4 rounded-md" /></div><div className="skeleton-shimmer h-16 w-28 rounded-xl" /></div><div className="space-y-3 py-4">{[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="skeleton-shimmer h-10 rounded-lg" />)}</div><div className="skeleton-shimmer ml-auto h-12 w-40 rounded-xl" /></div>
          ) : (
            <div
              id="print-document-container"
              style={{ borderColor: includeTemplate ? primaryColor : "#cbd5e1", backgroundColor: includeTemplate ? template.branding?.backgroundColor || "#ffffff" : "#ffffff", isolation: "isolate", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
              className="relative w-full max-w-3xl overflow-hidden text-slate-900 rounded-2xl p-8 sm:p-12 shadow-xl border print:border-none print:shadow-none print:p-0 font-sans"
            >
              {includeTemplate && <AuthenticatedImage src={template.branding?.backgroundImageUrl} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />}
              <div className="relative z-10 space-y-6 text-xs sm:text-sm">
              {/* Official Company Letterhead Header */}
              {includeTemplate && <div className="border-b-2 pb-5 flex items-start justify-between gap-4" style={{ borderColor: primaryColor }}>
                <div>
                  <div className="flex items-center gap-2">
                    <CompanyLogo name={org.name} logoUrl={org.logoUrl} size="md" className="print:[print-color-adjust:exact]" />
                    <h1 className="text-xl font-bold text-indigo-950 tracking-tight">{org.name}</h1>
                  </div>
                  {org.address && <p className="text-slate-500 text-xs mt-1 max-w-sm">{org.address}</p>}
                  <p className="text-slate-500 text-xs">
                    {[org.email && `Email: ${org.email}`, org.phone && `Tel: ${org.phone}`].filter(Boolean).join(" • ")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-slate-500 text-xs mt-1">Date: {docData?.generatedDate || "Today"}</p>
                </div>
              </div>}

              {/* ─── 1. FULL & FINAL SETTLEMENT STATEMENT ───────────────────────── */}
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <AuthenticatedImage
                  src={emp.avatarUrl}
                  alt={`${emp.name || "Employee"} profile photo`}
                  className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                  fallback={<div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-lg font-bold text-indigo-700">{String(emp.name || "E").trim().split(/\s+/).map((part: string) => part[0]).join("").slice(0, 2).toUpperCase()}</div>}
                />
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">{emp.name || "Employee"}</p>
                  <p className="text-xs text-slate-600">{emp.code || ""}{emp.designation ? ` · ${emp.designation}` : ""}</p>
                </div>
              </div>

              {docType === "FF_STATEMENT" && (
                <div className="space-y-6">
                  <div className="text-center py-1">
                    <h2 className="text-lg font-semibold text-slate-900 uppercase tracking-wide">
                      {template.FF_STATEMENT?.title || "Full & Final Settlement Statement"}
                    </h2>
                    <p className="text-xs text-slate-500">{template.FF_STATEMENT?.subtitle || "Formal Statement of Accounts & Separation Dues"}</p>
                  </div>

                  {/* Employee Details Box */}
                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <p className="text-slate-500 uppercase text-xs font-bold">Employee Name</p>
                      <p className="font-bold text-slate-900 mt-0.5">{emp.name}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 uppercase text-xs font-bold">Employee Code</p>
                      <p className="font-mono font-bold text-indigo-700 mt-0.5">{emp.code}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 uppercase text-xs font-bold">Designation</p>
                      <p className="font-medium text-slate-900 mt-0.5">{emp.designation}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 uppercase text-xs font-bold">Department / Branch</p>
                      <p className="font-medium text-slate-900 mt-0.5">{emp.department} • {emp.branch}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 uppercase text-xs font-bold">Date of Joining</p>
                      <p className="font-medium text-slate-900 mt-0.5">{emp.joiningDate}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 uppercase text-xs font-bold">Last Working Day</p>
                      <p className="font-bold text-slate-900 mt-0.5">{emp.lastWorkingDay}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 uppercase text-xs font-bold">Exit Mode</p>
                      <p className="font-medium text-slate-900 mt-0.5">{docData?.exit?.exitType}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 uppercase text-xs font-bold">Payment Mode</p>
                      <p className="font-medium text-slate-900 mt-0.5">{template.FF_STATEMENT?.paymentMode || "Bank NEFT / Direct Credit"}</p>
                    </div>
                  </div>

                  {/* Earnings and Deductions Two-Column Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Earnings Table */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-emerald-50 px-4 py-2 border-b border-slate-200 text-emerald-900 font-bold text-xs uppercase tracking-wide">
                        A. Earnings & Entitlements
                      </div>
                      <table className="w-full text-[13px]">
                        <tbody className="divide-y divide-slate-100">
                          <tr>
                            <td className="p-2.5 text-slate-600">
                              Final Month Salary ({settlement?.workedDaysInFinalMonth || 0} worked days)
                            </td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.finalSalaryPayable || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 text-slate-600">
                              Leave Encashment ({settlement?.leaveEncashmentDays || 0} days unutilized)
                            </td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.leaveEncashmentAmount || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 text-slate-600">Approved Expense Reimbursements</td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.pendingReimbursements || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 text-slate-600">Overtime Compensation</td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.overtimePay || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          {settlement?.gratuityOrBonus > 0 && (
                            <tr>
                              <td className="p-2.5 text-slate-600">Gratuity / Ex-Gratia Bonus</td>
                              <td className="p-2.5 text-right font-mono font-medium">
                                ₹{settlement.gratuityOrBonus.toLocaleString("en-IN")}
                              </td>
                            </tr>
                          )}
                          <tr className="bg-slate-50 font-bold border-t border-slate-300">
                            <td className="p-2.5 text-slate-900">Total Gross Earnings (A)</td>
                            <td className="p-2.5 text-right font-mono text-emerald-700">
                              ₹{(settlement?.grossEarnings || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Deductions Table */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-rose-50 px-4 py-2 border-b border-slate-200 text-rose-900 font-bold text-xs uppercase tracking-wide">
                        B. Deductions & Recoveries
                      </div>
                      <table className="w-full text-[13px]">
                        <tbody className="divide-y divide-slate-100">
                          <tr>
                            <td className="p-2.5 text-slate-600">
                              Loss of Pay (LOP) ({settlement?.lopDays || 0} days absent)
                            </td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.lopDeduction || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 text-slate-600">
                              Notice Period Shortfall ({settlement?.noticeShortfallDays || 0} days)
                            </td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.noticeShortfallDeduction || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 text-slate-600">Unreturned IT / Asset Recoveries</td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.assetRecoveryAmount || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 text-slate-600">Salary Advances / Loan Recovery</td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.loanOrAdvanceRecovery || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 text-slate-600">Statutory Deductions (PF / PT / ESI)</td>
                            <td className="p-2.5 text-right font-mono font-medium">
                              ₹{(settlement?.statutoryDeductions || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                          <tr className="bg-slate-50 font-bold border-t border-slate-300">
                            <td className="p-2.5 text-slate-900">Total Deductions (B)</td>
                            <td className="p-2.5 text-right font-mono text-rose-700">
                              ₹{(settlement?.totalDeductions || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Net Payable Banner */}
                  <div className="bg-indigo-50 border-2 border-indigo-200 rounded-2xl p-5 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-indigo-950 uppercase tracking-wide">
                        Net Full & Final Payable (A - B)
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Status: <strong className="text-indigo-700">{settlement?.status || "CALCULATED"}</strong>
                        {settlement?.paymentReference ? ` • Ref: ${settlement.paymentReference}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold text-indigo-950 font-mono">
                        ₹{(settlement?.netPayable || 0).toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>

                  {/* Signatures */}
                  <div className="pt-8 grid grid-cols-2 gap-8 border-t border-slate-200">
                    <div>
                      {includeTemplate && <SignatureAssets branding={template.branding} />}
                      {includeTemplate && template.branding?.signatoryName && <p className="text-xs font-semibold text-slate-700">{template.branding.signatoryName}</p>}
                      <div className="border-t border-slate-400 pt-1 text-slate-700 font-bold text-xs">
                        {template.FF_STATEMENT?.signatoryTitle || "Authorized Signatory (HR / Finance)"}
                      </div>
                      <p className="text-xs text-slate-500">{org.name}</p>
                    </div>
                    <div className="text-right">
                      <div className="h-12"></div>
                      <div className="border-t border-slate-400 pt-1 text-slate-700 font-bold text-xs">
                        {template.FF_STATEMENT?.acceptanceTitle || "Employee Acceptance Signature"}
                      </div>
                      <p className="text-xs text-slate-500">{emp.name} ({emp.code})</p>
                    </div>
                  </div>
                </div>
              )}

              {/* ─── 2. NO-DUES CLEARANCE CERTIFICATE ────────────────────────────── */}
              {docType === "CLEARANCE_CERTIFICATE" && (
                <div className="space-y-6">
                  <div className="text-center py-1">
                    <h2 className="text-lg font-semibold text-slate-900 uppercase tracking-wide">
                      {template.CLEARANCE_CERTIFICATE?.title || "No-Dues Clearance Certificate"}
                    </h2>
                    <p className="text-xs text-slate-500">{template.CLEARANCE_CERTIFICATE?.subtitle || "Official Departmental Exit Sign-Off Form"}</p>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">
                    {interpolate(template.CLEARANCE_CERTIFICATE?.introduction || "This is to certify that {{employeeName}} (Employee Code: {{employeeCode}}), working in the {{department}} department, has completed all necessary separation protocols and project handovers. The clearance status across all functional business units is recorded below:")}
                  </p>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-[13px]">
                      <thead className="bg-slate-100 text-slate-700 font-bold text-xs uppercase">
                        <tr>
                          <th className="p-3 text-left">Department</th>
                          <th className="p-3 text-left">Handover Item / Requirement</th>
                          <th className="p-3 text-center">Status</th>
                          <th className="p-3 text-right">Dues / Recovery</th>
                          <th className="p-3 text-right">Cleared By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {clearances.map((c: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3 font-semibold text-slate-900">
                              {c.department.replace(/_/g, " ")}
                            </td>
                            <td className="p-3 text-slate-600">{c.itemName}</td>
                            <td className="p-3 text-center">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold ${
                                  c.status === "CLEARED" || c.status === "WAIVED"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                {c.status}
                              </span>
                            </td>
                            <td className="p-3 text-right font-mono">
                              {c.recoveryAmount > 0 ? `₹${c.recoveryAmount}` : "Nil"}
                            </td>
                            <td className="p-3 text-right text-slate-600">{c.clearedBy || "Department Head"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <p className="text-xs text-slate-600 italic">
                    {interpolate(template.CLEARANCE_CERTIFICATE?.closing || "Based on the verified endorsements above, the organization confirms that no assets or financial liabilities are outstanding.")}
                  </p>

                  <div className="pt-8 grid grid-cols-2 gap-8 border-t border-slate-200">
                    <div>
                      {includeTemplate && <SignatureAssets branding={template.branding} />}
                      {includeTemplate && template.branding?.signatoryName && <p className="text-xs font-semibold text-slate-700">{template.branding.signatoryName}</p>}
                      <div className="border-t border-slate-400 pt-1 text-slate-700 font-bold text-xs">
                        {template.CLEARANCE_CERTIFICATE?.leftSignatoryTitle || "Head of Human Resources"}
                      </div>
                      <p className="text-xs text-slate-500">{org.name}</p>
                    </div>
                    <div className="text-right">
                      <div className="h-12"></div>
                      <div className="border-t border-slate-400 pt-1 text-slate-700 font-bold text-xs">
                        {template.CLEARANCE_CERTIFICATE?.rightSignatoryTitle || "Corporate Finance Controller"}
                      </div>
                      <p className="text-xs text-slate-500">{org.name}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* ─── 3. RELIEVING LETTER ─────────────────────────────────────────── */}
              {docType === "RELIEVING_LETTER" && (
                <div className="space-y-6">
                  <div className="text-center py-1">
                    <h2 className="text-lg font-semibold text-slate-900 uppercase tracking-wide">
                      {template.RELIEVING_LETTER?.title || "Relieving Order"}
                    </h2>
                  </div>

                  <div className="space-y-4 text-xs sm:text-sm text-slate-800 leading-relaxed">
                    <p>
                      <strong>Date:</strong> {docData?.generatedDate}
                    </p>
                    <p>
                      <strong>To:</strong>
                      <br />
                      <strong>{emp.name}</strong>
                      <br />
                      Employee Code: {emp.code}
                      <br />
                      Designation: {emp.designation}
                    </p>

                    <p className="font-bold text-slate-900 pt-2">
                      Sub: {interpolate(template.RELIEVING_LETTER?.subject || "Relieving Letter from Services of {{companyName}}")}
                    </p>

                    <p>
                      {interpolate(template.RELIEVING_LETTER?.greeting || "Dear {{employeeName}},")}
                    </p>

                    <p>
                      {interpolate(template.RELIEVING_LETTER?.paragraph1 || "This has reference to your formal resignation letter dated {{resignationDate}}. We would like to confirm that your resignation has been accepted and you are hereby officially relieved from your duties and services at {{companyName}} with effect from the close of business hours on {{lastWorkingDay}}.")}
                    </p>

                    <p>
                      {interpolate(template.RELIEVING_LETTER?.paragraph2 || "We confirm that all company assets, credentials, and documentation under your stewardship have been satisfactorily returned and your Full & Final accounts have been settled in accordance with organizational policy.")}
                    </p>

                    <p>
                      {interpolate(template.RELIEVING_LETTER?.paragraph3 || "We take this opportunity to appreciate your contributions during your tenure with the organization and wish you every success in your future personal and professional endeavors.")}
                    </p>

                    <div className="pt-10">
                      <p>Sincerely,</p>
                      <p className="font-bold text-slate-900 mt-1">For {org.name}</p>
                      {includeTemplate && <SignatureAssets branding={template.branding} />}
                      {includeTemplate && template.branding?.signatoryName && <p className="font-semibold text-slate-900">{template.branding.signatoryName}</p>}
                      <p className="font-bold text-slate-900">{template.RELIEVING_LETTER?.signatoryTitle || "Authorized Signatory"}</p>
                      <p className="text-xs text-slate-500">{template.RELIEVING_LETTER?.signatorySubtitle || "People Operations & Human Resources"}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* ─── 4. EXPERIENCE CERTIFICATE ───────────────────────────────────── */}
              {docType === "EXPERIENCE_LETTER" && (
                <div className="space-y-6">
                  <div className="text-center py-1">
                    <h2 className="text-lg font-semibold text-slate-900 uppercase tracking-wide">
                      {template.EXPERIENCE_LETTER?.title || "Service & Experience Certificate"}
                    </h2>
                    <p className="text-xs text-slate-500">{template.EXPERIENCE_LETTER?.subtitle || "To Whomsoever It May Concern"}</p>
                  </div>

                  <div className="space-y-4 text-xs sm:text-sm text-slate-800 leading-relaxed">
                    {template.EXPERIENCE_LETTER?.body?.trim()
                      ? String(template.EXPERIENCE_LETTER.body).split(/\n\s*\n/).filter(Boolean).map((paragraph: string, index: number) => <p key={index}>{interpolate(paragraph)}</p>)
                      : experienceParagraphs.map((paragraph, index) => <p key={index}>{interpolate(paragraph)}</p>)}

                    <div className="pt-12">
                      <p>{interpolate(template.EXPERIENCE_LETTER?.closingLabel || "For {{companyName}},")}</p>
                      {includeTemplate && <SignatureAssets branding={template.branding} />}
                      {includeTemplate && template.branding?.signatoryName && <p className="font-semibold text-slate-900">{template.branding.signatoryName}</p>}
                      <p className="font-bold text-slate-900">{template.EXPERIENCE_LETTER?.signatoryTitle || "Head of Human Resources"}</p>
                      {template.EXPERIENCE_LETTER?.signatorySubtitle && <p className="text-xs text-slate-500">{interpolate(template.EXPERIENCE_LETTER.signatorySubtitle)}</p>}
                    </div>
                  </div>
                </div>
              )}
              {selectedCustomTemplate && (
                <div className="space-y-6">
                  <div className="py-1 text-center">
                    <h2 className="text-lg font-semibold uppercase tracking-wide text-slate-900">{interpolate(selectedCustomTemplate.title)}</h2>
                    {selectedCustomTemplate.subtitle && <p className="text-xs text-slate-500">{interpolate(selectedCustomTemplate.subtitle)}</p>}
                  </div>
                  <div className="space-y-4 whitespace-pre-line text-xs leading-relaxed text-slate-800 sm:text-sm">
                    {String(selectedCustomTemplate.body || "").split(/\n+/).filter(Boolean).map((paragraph: string, index: number) => <p key={index}>{interpolate(paragraph)}</p>)}
                  </div>
                  <div className="pt-10">
                    <p className="font-bold text-slate-900">For {org.name}</p>
                    {includeTemplate && <SignatureAssets branding={template.branding} />}
                    {includeTemplate && template.branding?.signatoryName && <p className="font-semibold text-slate-900">{template.branding.signatoryName}</p>}
                    <p className="font-bold text-slate-900">{interpolate(selectedCustomTemplate.signatoryTitle || "Authorized Signatory")}</p>
                  </div>
                </div>
              )}
              {includeTemplate && template.branding?.footer && <p className="border-t border-slate-200 pt-4 text-center text-[10px] text-slate-400">{template.branding.footer}</p>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

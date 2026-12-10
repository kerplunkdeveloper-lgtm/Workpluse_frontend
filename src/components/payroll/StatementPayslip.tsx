"use client";

import React from "react";
import { formatCurrency, formatDate } from "@/lib/utils";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";

type Line = { label: string; amount: number | string; ytd?: number | string };

/**
 * "Statement Classic" payslip: employee summary + highlighted net-pay card, then
 * side-by-side earnings/deductions. Matches the PDF layout from payslip-statement-pdf.js.
 */
export default function StatementPayslip({
  details,
  companyName,
  companyAddress,
  logoUrl,
  periodLabel,
}: {
  details: any;
  companyName: string;
  companyAddress: string;
  logoUrl?: string | null;
  periodLabel: string;
}) {
  const template = details?.template || {};
  const emp = details?.employee || {};
  const earnings: Line[] = details?.earnings || [];
  const deductions: Line[] = details?.deductions || [];
  const rows = Math.max(earnings.length, deductions.length, 4);
  const gross = Number(details?.totals?.grossSalary ?? 0);
  const totalDeductions = Number(details?.totals?.totalDeductions ?? 0);
  const net = Number(details?.totals?.netSalary ?? 0);
  const paidDays = Number(details?.attendance?.presentDays ?? 0) + Number(details?.attendance?.paidLeaveDays ?? 0);
  const lopDays = Number(details?.attendance?.unpaidLeaveDays ?? 0);
  const payDate = details?.governance?.disbursedAt || details?.governance?.generatedAt;
  const showPan = template.showPanUan ?? true;
  const showBank = template.showBankDetails ?? false;
  const showWords = template.showNetSalaryInWords ?? true;
  const showYtd = template.templateKey === "STATEMENT_YTD";
  const ytdTotals = details?.ytd?.totals || {};
  const plain = (value: number | string) => Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (value: number | string) => (showYtd ? plain(value) : formatCurrency(Number(value)));

  const summary: [string, string][] = [
    ["Employee Name", emp.name],
    ["Designation", emp.designation],
    ["Employee ID", emp.employeeCode],
    ["Date of Joining", emp.dateOfJoining ? formatDate(emp.dateOfJoining) : ""],
    ["Pay Period", details?.period?.periodLabel || periodLabel],
    ["Pay Date", payDate ? formatDate(payDate) : ""],
  ];
  const ids = [
    showPan && ["PAN", emp.panNumber],
    showPan && ["UAN", emp.uanNumber],
    showPan && showYtd && ["ESI No", emp.esiNumber],
    showBank && ["Bank A/C", emp.accountNumber],
    showBank && ["IFSC", emp.ifscCode],
  ].filter((item): item is string[] => Array.isArray(item) && Boolean(item[1]));

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 rounded-2xl bg-white text-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          {logoUrl && <AuthenticatedImage src={logoUrl} alt="Company logo" className="h-12 w-12 shrink-0 object-contain" />}
          <div className="min-w-0">
            <h2 className="break-words text-lg font-bold text-slate-900">{companyName}</h2>
            {companyAddress && <p className="break-words text-xs text-slate-500">{companyAddress}</p>}
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs text-slate-500">Payslip For the Month</p>
          <p className="text-lg font-bold text-slate-900">{periodLabel}</p>
        </div>
      </div>

      <div>
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">Employee Summary</p>
        <div className="grid gap-4 sm:grid-cols-[1fr_260px]">
          <dl className="space-y-1.5 text-sm">
            {summary.map(([label, value]) => (
              <div key={label} className="flex gap-2">
                <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
                <dd className="min-w-0 break-words font-semibold text-slate-900">: {value || "—"}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl border-l-4 border-emerald-500 bg-emerald-50 p-4">
            <p className="break-words text-2xl font-bold text-slate-900">{formatCurrency(net)}</p>
            <p className="text-xs text-slate-500">Employee Net Pay</p>
            <div className="mt-3 space-y-1 border-t border-dashed border-emerald-200 pt-3 text-xs">
              <p className="flex justify-between"><span className="text-slate-500">Paid Days</span><span className="font-semibold text-slate-900">{paidDays}</span></p>
              <p className="flex justify-between"><span className="text-slate-500">LOP Days</span><span className="font-semibold text-slate-900">{lopDays}</span></p>
            </div>
          </div>
        </div>
      </div>

      {ids.length > 0 && (
        <div className="flex flex-wrap gap-x-8 gap-y-1 border-y border-slate-200 py-3 text-xs">
          {ids.map(([label, value]) => (
            <p key={label}><span className="text-slate-500">{label} : </span><span className="font-semibold text-slate-900">{value}</span></p>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-slate-200">
          {([["Earnings", earnings], ["Deductions", deductions]] as const).map(([title, lines]) => (
            <div key={title}>
              <div className={`grid items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 ${showYtd ? "grid-cols-[1fr_5.5rem_5.5rem]" : "grid-cols-[1fr_auto]"}`}>
                <span>{title}</span><span className="text-right">Amount</span>{showYtd && <span className="text-right">YTD</span>}
              </div>
              {Array.from({ length: rows }).map((_, index) => {
                const line = lines[index];
                return (
                  <div key={index} className={`grid min-h-9 items-center gap-2 px-3 py-1.5 text-sm ${showYtd ? "grid-cols-[1fr_5.5rem_5.5rem] text-[13px]" : "grid-cols-[1fr_auto]"}`}>
                    <span className="min-w-0 break-words">{line?.label || ""}</span>
                    <span className="text-right font-semibold">{line ? money(line.amount) : ""}</span>
                    {showYtd && <span className="text-right text-slate-600">{line ? money(line.ytd ?? line.amount) : ""}</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 border-t border-slate-200 text-sm font-bold sm:grid-cols-2 sm:divide-x divide-slate-200">
          <p className={`grid items-center gap-2 px-3 py-2.5 ${showYtd ? "grid-cols-[1fr_5.5rem_5.5rem]" : "grid-cols-[1fr_auto]"}`}><span>Gross Earnings</span><span className="text-right">{money(gross)}</span>{showYtd && <span className="text-right font-normal text-slate-600">{money(ytdTotals.grossSalary ?? gross)}</span>}</p>
          <p className={`grid items-center gap-2 px-3 py-2.5 ${showYtd ? "grid-cols-[1fr_5.5rem_5.5rem]" : "grid-cols-[1fr_auto]"}`}><span>Total Deductions</span><span className="text-right">{money(totalDeductions)}</span>{showYtd && <span className="text-right font-normal text-slate-600">{money(ytdTotals.totalDeductions ?? totalDeductions)}</span>}</p>
        </div>
      </div>

      <div className="flex items-stretch justify-between overflow-hidden rounded-xl border border-slate-200">
        <div className="px-4 py-3">
          <p className="text-sm font-bold text-slate-900">TOTAL NET PAYABLE</p>
          <p className="text-xs text-slate-500">Gross Earnings - Total Deductions</p>
        </div>
        <div className="flex min-w-[9rem] items-center justify-end bg-emerald-50 px-4 text-lg font-bold text-slate-900">{formatCurrency(net)}</div>
      </div>

      {showWords && details?.totals?.netSalaryInWords && (
        <p className="text-right text-xs text-slate-500">
          Amount In Words : <span className="font-semibold text-slate-700">{details.totals.netSalaryInWords}</span>
        </p>
      )}

      <p className="border-t border-dashed border-slate-300 pt-3 text-center text-[11px] text-slate-500">
        {template.declarationText || "This document has been automatically generated; therefore, a signature is not required."}
      </p>
    </div>
  );
}

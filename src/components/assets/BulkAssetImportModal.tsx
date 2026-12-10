"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from "lucide-react";
import ExcelJS from "exceljs";
import { toast } from "sonner";
import Modal from "@/components/ui/Modal";
import { assetsApi, employeesApi } from "@/lib/api";
import { AssetCategory, Employee } from "@/types";

const HEADERS = [
  "assetCode", "name", "category", "brand", "modelNumber", "serialNumber",
  "purchaseDate", "purchaseCost", "warrantyExpiry", "condition", "employeeCode",
  "ram", "storage", "processor", "notes",
];

const TEMPLATE = [
  HEADERS.join(","),
  "LAP-00101,MacBook Pro 14,LAPTOP,Apple, A2918,C02ABC123,2026-04-01,125000,2029-04-01,NEW,EMP001,16GB,512GB SSD,M3 Pro,Issued with charger",
  ",Dell Monitor,MONITOR,Dell,P2422H,SN-0002,,,,NEW,,,,,Keep in IT storage",
].join("\n");

const CATEGORY_ALIASES: Record<string, AssetCategory> = { LAPTOP: "LAPTOP", "LAPTOP COMPUTER": "LAPTOP", DESKTOP: "DESKTOP", PC: "DESKTOP", COMPUTER: "DESKTOP", "DESKTOP COMPUTER": "DESKTOP", MONITOR: "MONITOR", "EXTERNAL MONITOR": "MONITOR", "MOBILE PHONE": "MOBILE_PHONE", MOBILE_PHONE: "MOBILE_PHONE", TABLET: "TABLET", "HEADPHONES & PERIPHERALS": "HEADPHONES_PERIPHERALS", HEADPHONES_PERIPHERALS: "HEADPHONES_PERIPHERALS", "SECURITY TOKEN / KEY": "SECURITY_TOKEN_KEY", SECURITY_TOKEN_KEY: "SECURITY_TOKEN_KEY", "OFFICE FURNITURE": "OFFICE_FURNITURE", "COMPANY VEHICLE": "VEHICLE", VEHICLE: "VEHICLE", "OTHER EQUIPMENT": "OTHER", OTHER: "OTHER" };
const CONDITION_ALIASES: Record<string, string> = { NEW: "NEW", "NEW (UNOPENED)": "NEW", EXCELLENT: "EXCELLENT", "EXCELLENT (LIKE NEW)": "EXCELLENT", GOOD: "GOOD", "GOOD (MINOR WEAR)": "GOOD", FAIR: "FAIR", "FAIR (FUNCTIONAL)": "FAIR", DAMAGED: "DAMAGED" };
const HEADER_ALIASES: Record<string, string> = { "ASSET NAME": "name", "ASSET NAME *": "name", "ASSET CODE (UNIQUE ID)": "assetCode", "BRAND / MANUFACTURER": "brand", "MODEL NUMBER": "modelNumber", "SERIAL NUMBER": "serialNumber", "PURCHASE COST (₹)": "purchaseCost", "PURCHASE COST": "purchaseCost", "PURCHASE DATE": "purchaseDate", "WARRANTY EXPIRY": "warrantyExpiry", CONDITION: "condition", "EMPLOYEE CODE (OPTIONAL)": "employeeCode", "INTERNAL NOTES / ASSET LOCATION": "notes", "RAM / MEMORY": "ram", STORAGE: "storage", "CPU / CHIP": "processor" };
const canonicalHeader = (value: string) => HEADER_ALIASES[value.trim().replace(/\s+/g, " ").toUpperCase()] || value.trim();
const normalizeRow = (row: Record<string, string>) => ({ ...row, category: CATEGORY_ALIASES[String(row.category || "").trim().toUpperCase()] || String(row.category || "").trim().toUpperCase(), condition: CONDITION_ALIASES[String(row.condition || "NEW").trim().toUpperCase()] || String(row.condition || "").trim().toUpperCase(), employeeCode: String(row.employeeCode || "").trim().toUpperCase(), assetCode: String(row.assetCode || "").trim().toUpperCase() });

function parseCsvLine(line: string) {
  const cells: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"' && line[i + 1] === '"') { value += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { cells.push(value.trim()); value = ""; }
    else value += char;
  }
  cells.push(value.trim());
  return cells;
}

function parseCsv(text: string) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error("Add at least one asset row after the header");
  const headers = parseCsvLine(lines[0]).map(canonicalHeader);
  const missing = ["name", "category"].filter((item) => !headers.includes(item));
  if (missing.length) throw new Error(`Template is missing required columns: ${missing.join(", ")}`);
  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((header, index) => { row[header] = cells[index] || ""; });
    if (row.ram || row.storage || row.processor) {
      row.specifications = JSON.stringify({ ram: row.ram, storage: row.storage, processor: row.processor });
    }
    return normalizeRow(row);
  });
}

async function parseExcel(file: File) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The Excel file has no worksheet");
  const values = sheet.getRow(1).values as Array<unknown>;
  const headers = values.slice(1).map((value) => canonicalHeader(String(value || "")));
  const missing = ["name", "category"].filter((item) => !headers.includes(item));
  if (missing.length) throw new Error(`Template is missing required columns: ${missing.join(", ")}`);
  const output: Record<string, string>[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const cells = row.values as Array<unknown>;
    const parsed: Record<string, string> = {};
    headers.forEach((header, index) => { parsed[header] = String(cells[index + 1] ?? "").trim(); });
    if (Object.values(parsed).some(Boolean)) output.push(normalizeRow(parsed));
  });
  if (!output.length) throw new Error("Add at least one asset row after the header");
  return output;
}

function downloadTemplate() {
  const blob = new Blob([TEMPLATE], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "clocked-asset-import-template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function BulkAssetImportModal({
  employees,
  onClose,
  onSuccess,
}: {
  employees: Employee[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [employeeDirectory, setEmployeeDirectory] = useState(employees);
  useEffect(() => {
    let active = true;
    employeesApi.getAll({ page: 1, limit: 500, status: "ALL" }).then((response) => {
      const allEmployees = Array.isArray(response?.data) ? response.data : [];
      if (active && allEmployees.length) setEmployeeDirectory(allEmployees);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const employeeByCode = useMemo(() => new Map<string, Employee>(employeeDirectory.filter((item) => item.employeeCode).map((item): [string, Employee] => [item.employeeCode!.toUpperCase(), item])), [employeeDirectory]);
  const employeeCodes = useMemo(() => new Set(employeeByCode.keys()), [employeeByCode]);

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      setRows(file.name.toLowerCase().endsWith(".xlsx") ? await parseExcel(file) : parseCsv(await file.text()));
    } catch (err: any) {
      setRows([]);
      setError(err.message || "Could not read the CSV file");
    }
    event.target.value = "";
  }

  const duplicateAssetCodes = useMemo(() => {
    const codes = rows.map((row) => row.assetCode?.trim()).filter(Boolean);
    return new Set(codes.filter((code, index) => codes.indexOf(code) !== index));
  }, [rows]);

  const rowIssues = useMemo(() => rows.map((row) => {
    const issues: string[] = [];
    const employeeCode = row.employeeCode?.trim();
    const cost = row.purchaseCost?.trim();
    if (!row.name?.trim()) issues.push("Asset name is required.");
    if (!row.category?.trim()) issues.push("Category is required.");
    else if (!CATEGORY_ALIASES[row.category.trim().toUpperCase()]) issues.push(`“${row.category}” is not a supported category. Use a category from the template, such as Laptop, Desktop/PC, Monitor, Mobile Phone, Tablet, or Other.`);
    if (row.condition?.trim() && !CONDITION_ALIASES[row.condition.trim().toUpperCase()]) issues.push(`“${row.condition}” is not a valid condition. Use New, Excellent, Good, Fair, or Damaged.`);
    if (employeeCode && !employeeCodes.has(employeeCode.toUpperCase())) issues.push(`Employee code “${employeeCode}” was not found. Leave it blank for unassigned inventory.`);
    else if (employeeCode && !["ACTIVE", "PROBATION", "NOTICE_PERIOD"].includes(employeeByCode.get(employeeCode.toUpperCase())?.status || "")) {
      const employee = employeeByCode.get(employeeCode.toUpperCase());
      const name = employee ? [employee.firstName, employee.lastName].filter(Boolean).join(" ") : "Employee";
      issues.push(`${name} (${employeeCode}) is not currently eligible for an asset assignment. Leave the code blank to import this as unassigned stock.`);
    }
    if (cost && (!Number.isFinite(Number(cost)) || Number(cost) < 0)) issues.push("Purchase cost must be a number greater than or equal to 0.");
    if (row.purchaseDate?.trim() && Number.isNaN(Date.parse(row.purchaseDate))) issues.push("Purchase date is invalid. Use YYYY-MM-DD.");
    if (row.warrantyExpiry?.trim() && Number.isNaN(Date.parse(row.warrantyExpiry))) issues.push("Warranty expiry is invalid. Use YYYY-MM-DD.");
    if (row.assetCode?.trim() && duplicateAssetCodes.has(row.assetCode.trim().toUpperCase())) issues.push(`Asset code “${row.assetCode}” appears more than once in this file.`);
    return issues;
  }), [rows, employeeCodes, employeeByCode, duplicateAssetCodes]);
  const invalidRows = rows.filter((_, index) => rowIssues[index].length > 0);
  const validRows = rows.filter((_, index) => rowIssues[index].length === 0);

  async function submit() {
    if (!rows.length) { setError("Upload the completed template first"); return; }
    if (rows.length > 500) { setError("This upload has more than 500 assets. Split it into smaller files and try again."); return; }
    if (!validRows.length) { setError("There are no valid rows to import. Correct the rows marked in the preview and upload the file again."); return; }
    setIsSubmitting(true);
    setError(null);
    try {
      const payload = validRows.map((row) => ({
        ...row,
        category: CATEGORY_ALIASES[row.category.toUpperCase()] as AssetCategory,
        condition: CONDITION_ALIASES[row.condition.toUpperCase()] as any,
        employeeCode: row.employeeCode.toUpperCase(),
        purchaseCost: row.purchaseCost ? Number(row.purchaseCost) : undefined,
        specifications: row.specifications ? JSON.parse(row.specifications) : undefined,
      }));
      const result = await assetsApi.bulkCreate(payload);
      toast.success(invalidRows.length
        ? `${payload.length} valid asset${payload.length === 1 ? "" : "s"} imported. ${invalidRows.length} invalid row${invalidRows.length === 1 ? " was" : "s were"} skipped; correct and upload only those rows later.`
        : result?.message || `${payload.length} assets imported successfully`);
      onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.message || "Import failed. No assets were added.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal>
      <div className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-h-[min(90dvh,calc(100dvh-2rem))] sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><FileSpreadsheet className="w-5 h-5" /></div>
            <div><h2 className="text-base font-semibold text-slate-900">Bulk import assets</h2><p className="text-xs text-slate-500">Register equipment for many employees in one controlled upload</p></div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 text-xs sm:p-6">
          <div className="grid md:grid-cols-3 gap-3">
            <div className="md:col-span-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
              <p className="font-semibold text-indigo-950 mb-1">How this works</p>
              <p className="text-indigo-800/80">Add one asset per row. Name and category are required; employee code is optional for unassigned stock. We check every row before anything is imported.</p>
            </div>
            <button onClick={downloadTemplate} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50"><Download className="w-4 h-4" /> Download template</button>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-200 bg-slate-50 px-5 py-7 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40 sm:py-9">
            <Upload className="w-6 h-6 text-indigo-500" />
            <span className="font-semibold text-slate-700">Choose completed CSV or Excel file</span>
            <span className="text-slate-500">Required columns: name, category <span className="px-1 text-slate-300">·</span> employee code can be blank</span>
            <input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={handleFile} className="hidden" />
          </label>

          {error && <div className="p-3 bg-rose-50 text-rose-700 rounded-xl border border-rose-200 flex items-center gap-2"><AlertTriangle className="w-4 h-4 flex-shrink-0" /><span>{error}</span></div>}
          {rows.length > 500 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-800">The limit is 500 assets per upload. Split this file into smaller uploads.</div>}

          {rows.length > 0 && <div className="overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3"><span className="font-semibold text-slate-800">Preview <span className="font-normal text-slate-500">· {rows.length} {rows.length === 1 ? "row" : "rows"}</span></span><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${invalidRows.length ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>{invalidRows.length ? `${invalidRows.length} need attention` : <><CheckCircle2 className="h-3.5 w-3.5" />Ready to import</>}</span></div>
            {invalidRows.length > 0 && validRows.length > 0 && <p className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-[11px] font-medium text-amber-800">{validRows.length} valid row{validRows.length === 1 ? "" : "s"} will be imported. {invalidRows.length} invalid row{invalidRows.length === 1 ? " will" : "s will"} be skipped.</p>}
            <div className="max-h-[min(42vh,22rem)] overflow-auto"><table className="w-full min-w-[840px] text-left"><thead className="sticky top-0 z-[1] border-b border-slate-100 bg-white text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-3">Row</th><th className="px-3 py-3">Asset</th><th className="px-3 py-3">Category</th><th className="px-3 py-3">Condition</th><th className="px-3 py-3">Employee (name / code)</th><th className="w-[38%] px-3 py-3">Validation</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row, index) => { const employeeCode = row.employeeCode?.trim(); const employee = employeeCode ? employeeByCode.get(employeeCode.toUpperCase()) : undefined; const employeeName = employee ? [employee.firstName, employee.lastName].filter(Boolean).join(" ") : ""; const issues = rowIssues[index]; const invalid = issues.length > 0; return <tr key={`${index}-${row.name}`} className={invalid ? "bg-rose-50/50 align-top" : "align-top hover:bg-slate-50/70"}><td className="px-3 py-3 text-slate-400">{index + 2}</td><td className="max-w-52 whitespace-normal px-3 py-3 font-medium text-slate-800">{row.name || <span className="text-rose-600">Missing name</span>}</td><td className="px-3 py-3 text-slate-600">{row.category || <span className="text-rose-600">Missing</span>}</td><td className="px-3 py-3 text-slate-600">{row.condition || <span className="text-slate-400">New (default)</span>}</td><td className="px-3 py-3 text-slate-700">{employeeCode ? <span className="block"><span className="block font-medium">{employeeName || "Name unavailable"}</span><span className="mt-0.5 block font-mono text-[10px] text-slate-500">{employeeCode}</span></span> : <span className="text-slate-400">Unassigned</span>}</td><td className={`px-3 py-3 ${invalid ? "text-rose-700" : "text-emerald-700"}`}>{invalid ? <ul className="space-y-1.5">{issues.map((issue) => <li key={issue} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="whitespace-normal">{issue}</span></li>)}</ul> : <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" />Ready</span>}</td></tr>; })}</tbody></table></div>
          </div>}

        </div>
        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:flex-row sm:justify-end sm:gap-3 sm:px-6"><button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 font-medium text-slate-700 transition hover:bg-slate-50">Cancel</button><button onClick={submit} disabled={isSubmitting || !validRows.length || rows.length > 500} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 font-medium text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">{isSubmitting ? "Importing..." : validRows.length ? `Import ${validRows.length} valid asset${validRows.length === 1 ? "" : "s"}` : "No valid rows to import"}</button></div>
      </div>
    </Modal>
  );
}

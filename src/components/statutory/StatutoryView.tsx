"use client";

import React, { useEffect, useMemo, useState } from "react";
import { payrollApi, employeesApi, branchesApi, departmentsApi } from "@/lib/api";
import { unwrapList } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import PageHeader from "@/components/ui/PageHeader";
import { BadgeCheck, Building2, Check, ChevronRight, Download, FileCheck2, FileText, Landmark, Loader2, MapPin, ReceiptIndianRupee, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import Select from "@/components/ui/Select";
import MonthYearPicker from "@/components/ui/MonthYearPicker";

type ExportKind = "pf-ecr" | "esi" | "neft";
const exportOptions: { kind: ExportKind; title: string; description: string; icon: typeof FileText; tone: string; button: string }[] = [
  { kind: "pf-ecr", title: "PF ECR", description: "Provident Fund contribution file", icon: ShieldCheck, tone: "bg-violet-50 text-violet-700", button: "Download PF file" },
  { kind: "esi", title: "ESI return", description: "Employee and employer contributions", icon: FileCheck2, tone: "bg-sky-50 text-sky-700", button: "Download ESI file" },
  { kind: "neft", title: "Salary bank file", description: "NEFT / NACH payment instructions", icon: Landmark, tone: "bg-emerald-50 text-emerald-700", button: "Download bank file" },
];

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

function ExportHistory() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    payrollApi.listExports()
      .then((res) => setRows(unwrapList(res).length ? unwrapList(res) : res?.data || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);
  const getFile = async (row: any) => {
    try {
      const res = await payrollApi.downloadSavedExport(row.id);
      downloadBlob(res.data, row.fileName);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not download this file");
    }
  };
  return (
    <div className="divide-y divide-slate-100">
      {loading ? <p className="px-5 py-4 text-sm text-slate-500">Loading saved files…</p> : rows.length === 0 ? (
        <p className="px-5 py-5 text-sm text-slate-500">Your generated filing files will appear here.</p>
      ) : rows.slice(0, 8).map((row) => (
        <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><FileText className="h-4 w-4" /></span>
            <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{row.fileName}</p><p className="mt-0.5 text-xs text-slate-500">{row.rowCount} records · {new Date(row.createdAt).toLocaleDateString("en-IN")}</p></div>
          </div>
          <button type="button" onClick={() => void getFile(row)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"><Download className="h-3.5 w-3.5" /> Download</button>
        </div>
      ))}
    </div>
  );
}

export default function StatutoryView() {
  const { role } = useAuth();
  const isAdmin = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN" || role === "FINANCE_PAYROLL_ADMIN" || role === "MANAGER" || role === "HR";
  const [fy] = useState(() => {
    const d = new Date(); const y = d.getFullYear();
    return d.getMonth() >= 3 ? `${y}-${String(y + 1).slice(-2)}` : `${y - 1}-${String(y).slice(-2)}`;
  });
  const [employees, setEmployees] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [branchId, setBranchId] = useState("ALL");
  const [departmentId, setDepartmentId] = useState("ALL");
  const [employeeId, setEmployeeId] = useState("");
  const [employeeLoading, setEmployeeLoading] = useState(isAdmin);
  const [declaration, setDeclaration] = useState<any>({ regime: "NEW", rentPaidAnnual: 0, section80C: 0, section80D: 0, homeLoanInterest: 0, npsEmployee: 0, otherExemptions: 0, previousEmployerIncome: 0, previousEmployerTds: 0, isMetro: true });
  const [tax, setTax] = useState<any>(null);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [saving, setSaving] = useState(false);
  const [activeStep, setActiveStep] = useState<"declaration" | "filings">("declaration");
  const [exporting, setExporting] = useState<ExportKind | null>(null);

  const visibleEmployees = useMemo(() => employees.filter((e) =>
    (branchId === "ALL" || e.branchId === branchId) &&
    (departmentId === "ALL" || e.departmentId === departmentId)
  ), [employees, branchId, departmentId]);

  const load = async (empId?: string) => {
    if (isAdmin && !(empId || employeeId)) { setTax(null); return; }
    try {
      const res = await payrollApi.getItDeclaration({ employeeId: isAdmin ? empId || employeeId : undefined, financialYear: fy });
      if (res?.data?.declaration) setDeclaration((current: any) => ({ ...current, ...res.data.declaration }));
      setTax(res?.data?.tax || null);
    } catch (err: any) { toast.error(err.response?.data?.message || "Could not load tax declaration"); }
  };

  useEffect(() => {
    if (!isAdmin) { void load(); return; }
    setEmployeeLoading(true);
    Promise.all([employeesApi.list({ page: 1, limit: 500, status: "WORKING" }), branchesApi.list(), departmentsApi.list()])
      .then(([employeeRes, branchRes, deptRes]) => {
        const employeeRows = unwrapList(employeeRes); setEmployees(employeeRows);
        setBranches(unwrapList(branchRes)); setDepartments(unwrapList(deptRes));
        const selected = employeeRows[0]?.id || ""; setEmployeeId(selected);
        if (selected) void load(selected);
      })
      .catch((err: any) => toast.error(err.response?.data?.message || "Could not load payroll filters"))
      .finally(() => setEmployeeLoading(false));
  }, []);

  useEffect(() => {
    if (isAdmin && employeeId && !visibleEmployees.some((e) => e.id === employeeId)) {
      const nextId = visibleEmployees[0]?.id || "";
      setEmployeeId(nextId);
      void load(nextId);
    }
  }, [branchId, departmentId, visibleEmployees, isAdmin]);

  const handleSave = async (submit = false) => {
    setSaving(true);
    try {
      const res = await payrollApi.saveItDeclaration({ ...declaration, employeeId: isAdmin ? employeeId : undefined, financialYear: fy, submit });
      if (res?.success) { toast.success(submit ? "Declaration submitted" : "Draft saved"); setTax(res.data?.tax); }
      else toast.error(res?.message || "Save failed");
    } catch (err: any) { toast.error(err.response?.data?.message || err.message || "Save failed"); }
    finally { setSaving(false); }
  };

  const handleForm16 = async () => {
    try {
      if (isAdmin) {
        const res = await payrollApi.generateForm16({ employeeId: employeeId || undefined, financialYear: fy });
        if (!res?.success) { toast.error(res?.message || "Form 16 could not be generated"); return; }
        toast.success("Form 16 generated");
      }
      const blob = await payrollApi.downloadForm16Html({ employeeId: employeeId || undefined, financialYear: fy });
      const current = employees.find((e) => e.id === employeeId);
      downloadBlob(blob, `Form16_${current?.employeeCode || "employee"}_${fy}.html`);
    } catch (err: any) { toast.error(err.response?.data?.message || err.message || "Form 16 failed"); }
  };

  const handleExport = async (kind: ExportKind) => {
    setExporting(kind);
    try {
      const scope = { branchId: branchId === "ALL" ? undefined : branchId, departmentId: departmentId === "ALL" ? undefined : departmentId };
      const res = await payrollApi.downloadExport(kind, month, year, scope);
      const name = res.headers?.["content-disposition"]?.match(/filename="([^"]+)"/)?.[1] || `${kind}_${year}_${String(month).padStart(2, "0")}.csv`;
      downloadBlob(res.data, name);
      toast.success(`${name} downloaded`);
    } catch (err: any) { toast.error(err.response?.data?.message || "Export failed"); }
    finally { setExporting(null); }
  };

  const field = (key: string, label: string, hint: string) => (
    <label key={key} className="block space-y-1.5">
      <span className="block text-[13px] font-semibold text-slate-700">{label}</span>
      <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">₹</span><input type="number" min="0" value={declaration[key] ?? 0} onChange={(e) => setDeclaration({ ...declaration, [key]: Number(e.target.value) })} className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-7 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></div>
      <span className="block text-[11px] text-slate-500">{hint}</span>
    </label>
  );

  const stepButton = (step: "declaration" | "filings", number: string, title: string, desc: string) => (
    <button type="button" onClick={() => setActiveStep(step)} className={`flex flex-1 items-center gap-3 rounded-2xl border p-4 text-left transition ${activeStep === step ? "border-indigo-200 bg-indigo-50/70 shadow-sm" : "border-slate-200 bg-white hover:border-slate-300"}`}>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-bold ${activeStep === step ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500"}`}>{number}</span>
      <span className="min-w-0"><span className={`block text-sm font-bold ${activeStep === step ? "text-indigo-950" : "text-slate-800"}`}>{title}</span><span className="mt-0.5 block text-xs text-slate-500">{desc}</span></span>
      <ChevronRight className={`ml-auto h-4 w-4 shrink-0 ${activeStep === step ? "text-indigo-600" : "text-slate-300"}`} />
    </button>
  );

  return (
    <div className="space-y-6 pb-8">
      <PageHeader icon={FileText} title="Statutory payroll" description="Prepare tax declarations and download monthly compliance files." />

      <div className="grid gap-3 md:grid-cols-2">
        {stepButton("declaration", "01", "Tax declaration", "Review investments and estimate TDS")}
        {isAdmin && stepButton("filings", "02", "Monthly filings", "Create PF, ESI and salary bank files")}
      </div>

      {isAdmin && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500"><Users className="h-3.5 w-3.5" /> View employees by</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1"><span className="text-xs font-semibold text-slate-600">Branch</span><Select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="ALL">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></label>
          <label className="space-y-1"><span className="text-xs font-semibold text-slate-600">Department</span><Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="ALL">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></label>
          <label className="space-y-1"><span className="text-xs font-semibold text-slate-600">Employee</span><Select value={employeeId} disabled={employeeLoading} onChange={(e) => { setEmployeeId(e.target.value); void load(e.target.value); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm disabled:bg-slate-50"><option value="">{employeeLoading ? "Loading employees…" : visibleEmployees.length ? "Choose an employee" : "No employees in this view"}</option>{visibleEmployees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} · {e.employeeCode}</option>)}</Select></label>
        </div>
        <p className="mt-3 text-xs text-slate-500">Branch and department views filter the employee list and monthly filing exports.</p>
      </section>}

      {activeStep === "declaration" ? <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,.8fr)]">
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 bg-gradient-to-r from-indigo-50/80 to-white px-5 py-5 sm:px-7">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.14em] text-indigo-600">Income tax · FY {fy}</p><h2 className="mt-1 text-lg font-bold text-slate-950">Investment declaration</h2><p className="mt-1 max-w-xl text-sm text-slate-600">Add yearly amounts to estimate taxable income and monthly TDS. You can save a draft and return to it later.</p></div><span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-100 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700"><ReceiptIndianRupee className="h-3.5 w-3.5" /> Tax estimate</span></div>
          </div>
          <div className="space-y-6 p-5 sm:p-7">
            <label className="block max-w-sm space-y-1.5"><span className="text-[13px] font-semibold text-slate-700">Tax regime</span><Select value={declaration.regime} onChange={(e) => setDeclaration({ ...declaration, regime: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="NEW">New regime · default</option><option value="OLD">Old regime · deductions may apply</option></Select><span className="block text-[11px] text-slate-500">Choose the regime used for this financial year.</span></label>
            <div><h3 className="text-sm font-bold text-slate-900">Annual declarations</h3><p className="mt-1 text-xs text-slate-500">Enter the total amount for the full financial year. Leave a field at ₹0 if it does not apply.</p><div className="mt-4 grid gap-x-5 gap-y-4 sm:grid-cols-2">{field("section80C", "Section 80C investments", "Eligible savings such as EPF, PPF or ELSS.")}{field("section80D", "Section 80D health insurance", "Annual eligible medical insurance premiums.")}{field("rentPaidAnnual", "Annual rent paid", "Total rent paid during the financial year.")}{field("homeLoanInterest", "Home loan interest", "Eligible annual interest on a home loan.")}{field("npsEmployee", "Employee NPS contribution", "Your eligible contribution to NPS.")}{field("previousEmployerTds", "TDS from previous employer", "Tax already deducted by a previous employer.")}</div></div>
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5"><button type="button" disabled={saving || (isAdmin && !employeeId)} onClick={() => void handleSave(false)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save draft</button><button type="button" disabled={saving || (isAdmin && !employeeId)} onClick={() => void handleSave(true)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Submit declaration</button><button type="button" disabled={isAdmin && !employeeId} onClick={() => void handleForm16()} className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"><Download className="h-4 w-4" />Download Form 16</button></div>
          </div>
        </section>

        <aside className="space-y-4">
          <section className="overflow-hidden rounded-3xl bg-slate-950 p-5 text-white shadow-sm sm:p-6">
            <div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.12em] text-indigo-200">Estimated tax</p><h2 className="mt-1 text-lg font-bold">Your TDS summary</h2></div><span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10"><ReceiptIndianRupee className="h-5 w-5 text-indigo-200" /></span></div>
            {tax ? <><div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4"><p className="text-xs text-slate-300">Monthly TDS</p><p className="mt-1 text-3xl font-bold">₹{Number(tax.monthlyTds || 0).toLocaleString("en-IN")}</p></div><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-slate-300">Taxable income</dt><dd className="font-semibold">₹{Number(tax.taxableIncome || 0).toLocaleString("en-IN")}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-300">Total estimated tax</dt><dd className="font-semibold">₹{Number(tax.totalTax || 0).toLocaleString("en-IN")}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-300">TDS deducted so far</dt><dd className="font-semibold">₹{Number(tax.tdsDeducted || 0).toLocaleString("en-IN")}</dd></div><div className="flex justify-between gap-3 border-t border-white/10 pt-3"><dt className="text-slate-300">Remaining tax payable</dt><dd className="font-bold text-emerald-300">₹{Number(tax.taxPayable || 0).toLocaleString("en-IN")}</dd></div></dl></> : <div className="mt-5 rounded-2xl border border-dashed border-white/20 bg-white/5 px-4 py-6 text-center"><p className="text-sm font-semibold">No estimate yet</p><p className="mt-1 text-xs leading-5 text-slate-300">{isAdmin ? "Choose an employee to view their tax estimate." : "Save your declaration to calculate an estimate."}</p></div>}
          </section>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs font-bold text-amber-900">Please review before submitting</p><p className="mt-1 text-xs leading-5 text-amber-800">This is a payroll estimate. Confirm supporting documents and final tax treatment with your payroll team.</p></div>
        </aside>
      </div> : <div className="space-y-5">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.14em] text-indigo-600">Payroll close · monthly files</p><h2 className="mt-1 text-lg font-bold text-slate-950">Choose a period and create files</h2><p className="mt-1 text-sm text-slate-600">Select the payroll month, then download the format required by your filing or bank.</p></div><div className="rounded-xl border border-slate-200 bg-slate-50 p-1"><MonthYearPicker month={month} year={year} onMonthChange={setMonth} onYearChange={setYear} /></div></div>
          <div className="mt-5 grid gap-3 lg:grid-cols-3">{exportOptions.map(({ kind, title, description, icon: Icon, tone, button }) => <article key={kind} className="flex flex-col rounded-2xl border border-slate-200 p-4 transition hover:border-slate-300 hover:shadow-sm"><span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}><Icon className="h-5 w-5" /></span><h3 className="mt-3 text-sm font-bold text-slate-900">{title}</h3><p className="mt-1 min-h-8 text-xs leading-5 text-slate-500">{description}</p><button type="button" disabled={exporting !== null} onClick={() => void handleExport(kind)} className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-60">{exporting === kind ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{exporting === kind ? "Preparing file…" : button}</button></article>)}</div>
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-3 text-xs leading-5 text-slate-600"><Building2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" /><p>Files include payslips for the selected month and the current branch / department view. Check employee bank, UAN and ESI details before filing.</p></div>
        </section>
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-bold text-slate-900">Recently generated files</h2><p className="mt-0.5 text-xs text-slate-500">Download a file again without regenerating it.</p></div><span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700"><BadgeCheck className="h-3.5 w-3.5" /> Saved automatically</span></div><ExportHistory /></section>
      </div>}
      <div className="flex items-center justify-center gap-2 py-1 text-[11px] text-slate-400"><MapPin className="h-3 w-3" /> Payroll files are limited to your organization and selected view.</div>
    </div>
  );
}

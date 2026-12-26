"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { employeesApi, payrollApi } from "@/lib/api";
import { formatCurrency, unwrapList, unwrapItem } from "@/lib/utils";
import { Employee } from "@/types";
import { Calculator, Loader2, Save, Search, Wallet } from "lucide-react";
import { toast } from "sonner";
import BulkSalaryPanel from "./BulkSalaryPanel";

const emptyForm = {
  annualCtc: "",
  monthlyCtc: "",
  baseSalary: "",
  hra: "",
  transport: "",
  special: "",
  otherAllowance: "",
  pf: "",
  esi: "",
  professionalTax: "",
  overtimeRate: "1.5",
};

function IndividualSalaryView() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Employee | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  // "error" keeps the form locked: saving a blank form would overwrite the stored structure.
  const [structureState, setStructureState] = useState<"loading" | "ready" | "error">("ready");
  const openRequestRef = useRef(0);
  const [preview, setPreview] = useState<any>(null);
  const [previewing, setPreviewing] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");
  const month = new Date().getMonth() + 1;
  const year = new Date().getFullYear();

  const branches = useMemo(() => {
    const values = new Map<string, string>();
    employees.forEach((employee: any) => {
      if (employee.branchId && employee.branch?.name) values.set(employee.branchId, String(employee.branch.name));
    });
    return Array.from(values, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [employees]);
  const departments = useMemo(() => {
    const values = new Map<string, string>();
    employees.forEach((employee: any) => {
      if (employee.departmentId && employee.department?.name) values.set(employee.departmentId, String(employee.department.name));
    });
    return Array.from(values, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [employees]);
  const filteredEmployees = useMemo(() => {
    const query = employeeSearch.trim().toLowerCase();
    return employees.filter((employee: any) => {
      const name = `${employee.firstName || ""} ${employee.lastName || ""}`.trim().toLowerCase();
      const matchesSearch = !query || name.includes(query) || String(employee.employeeCode || "").toLowerCase().includes(query);
      return matchesSearch
        && (branchFilter === "ALL" || employee.branchId === branchFilter)
        && (departmentFilter === "ALL" || employee.departmentId === departmentFilter);
    });
  }, [employees, employeeSearch, branchFilter, departmentFilter]);

  useEffect(() => {
    (async () => {
      try {
        const res = await employeesApi.list({ page: 1, limit: 500, status: "WORKING" });
        setEmployees(unwrapList<Employee>(res));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const openEmployee = async (emp: Employee) => {
    const request = ++openRequestRef.current;
    setSelected(emp);
    setPreview(null);
    setPreviewing(false);
    setForm(emptyForm);
    setStructureState("loading");
    try {
      const res = await payrollApi.getSalaryStructure(emp.id);
      // A slower answer for an employee opened earlier must not fill this form.
      if (request !== openRequestRef.current) return;
      if (!res?.success) throw new Error(res?.message);
      const s = unwrapItem<any>(res);
      if (s) {
        setForm({
          annualCtc: s.annualCtc ?? "",
          monthlyCtc: s.monthlyCtc ?? "",
          baseSalary: s.baseSalary ?? "",
          hra: s.hra ?? "",
          transport: s.transport ?? "",
          special: s.special ?? "",
          otherAllowance: s.otherAllowance ?? "",
          pf: s.pf ?? "",
          esi: s.esi ?? "",
          professionalTax: s.professionalTax ?? "",
          overtimeRate: s.overtimeRate ?? "1.5",
        });
      }
      setStructureState("ready");
    } catch {
      // "No structure yet" is a successful empty answer, so this is a real failure.
      if (request === openRequestRef.current) setStructureState("error");
    }
  };

  const num = (v: string) => (v === "" ? 0 : Number(v));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || structureState !== "ready") return;
    if (form.baseSalary === "") {
      toast.error("Basic salary is required");
      return;
    }
    setSaving(true);
    try {
      const res = await payrollApi.upsertSalaryStructure({
        employeeId: selected.id,
        annualCtc: form.annualCtc === "" ? undefined : Number(form.annualCtc),
        monthlyCtc: form.monthlyCtc === "" ? undefined : Number(form.monthlyCtc),
        baseSalary: Number(form.baseSalary),
        hra: num(form.hra),
        transport: num(form.transport),
        special: num(form.special),
        otherAllowance: num(form.otherAllowance),
        pf: num(form.pf),
        esi: num(form.esi),
        professionalTax: num(form.professionalTax),
        overtimeRate: num(form.overtimeRate) || 1.5,
      });
      if (res?.success) {
        toast.success("Salary structure saved");
      } else {
        toast.error(res?.message || "Save failed");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async () => {
    if (!selected) return;
    const request = openRequestRef.current;
    setPreviewing(true);
    try {
      const res = await payrollApi.calculatePreview({
        employeeId: selected.id,
        month,
        year,
      });
      if (request !== openRequestRef.current) return;
      if (res?.success) {
        setPreview(unwrapItem(res) || res.data);
      } else {
        toast.error(res?.message || "Preview failed");
      }
    } catch (err: any) {
      if (request === openRequestRef.current) toast.error(err.response?.data?.message || err.message || "Preview failed");
    } finally {
      if (request === openRequestRef.current) setPreviewing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
      <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-700 flex items-center gap-2">
          <Wallet className="w-4 h-4 text-indigo-600" />
          Active employees
        </div>
        {loading ? (
          <div className="space-y-2 p-3" aria-busy="true" aria-label="Loading active employees">{[0, 1, 2, 3, 4].map((item) => <div key={item} className="skeleton-shimmer h-14 rounded-xl" />)}</div>
        ) : (
          <>
            <div className="space-y-2 border-b border-slate-100 p-3">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={employeeSearch}
                  onChange={(e) => setEmployeeSearch(e.target.value)}
                  placeholder="Search by name or employee code"
                  aria-label="Search employees by name or employee code"
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} aria-label="Filter by branch" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-indigo-400">
                  <option value="ALL">All branches</option>
                  {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
                <select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} aria-label="Filter by department" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-indigo-400">
                  <option value="ALL">All departments</option>
                  {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
                </select>
              </div>
              <p className="text-[11px] text-slate-500">Showing {filteredEmployees.length} of {employees.length} active employees</p>
            </div>
            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
            {filteredEmployees.map((emp) => (
              <button
                key={emp.id}
                onClick={() => openEmployee(emp)}
                className={`w-full text-left px-4 py-3 text-sm hover:bg-slate-50 ${
                  selected?.id === emp.id ? "bg-indigo-50" : ""
                }`}
              >
                <div className="font-semibold text-slate-900">
                  {emp.firstName} {emp.lastName}
                </div>
                <div className="text-slate-500">{emp.employeeCode}</div>
                {(emp as any).branch?.name || (emp as any).department?.name ? <div className="mt-0.5 text-[11px] text-slate-400">{[(emp as any).branch?.name, (emp as any).department?.name].filter(Boolean).join(" · ")}</div> : null}
              </button>
            ))}
            {!filteredEmployees.length && <p className="p-6 text-center text-xs text-slate-500">No employees match these filters.</p>}
            </div>
          </>
        )}
      </div>

      <div className="lg:col-span-3 bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
        {!selected ? (
          <p className="text-sm text-slate-500 py-16 text-center">
            Select an employee to set CTC, basic, allowances and statutory deductions.
          </p>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {selected.firstName} {selected.lastName}
              </h3>
              <p className="text-xs text-slate-500">{selected.employeeCode}</p>
            </div>
            {structureState === "loading" && <p role="status" className="text-xs text-slate-500">Loading salary structure…</p>}
            {structureState === "error" && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <span>Could not load this employee&apos;s salary structure. Saving is off so it is not overwritten.</span>
                <button type="button" onClick={() => openEmployee(selected)} className="font-semibold underline">Try again</button>
              </div>
            )}
            <fieldset disabled={structureState !== "ready"} className="grid grid-cols-2 gap-3 disabled:opacity-60">
              {(
                [
                  ["annualCtc", "Annual CTC"],
                  ["monthlyCtc", "Monthly CTC"],
                  ["baseSalary", "Basic *"],
                  ["hra", "HRA"],
                  ["transport", "Transport"],
                  ["special", "Special allowance"],
                  ["otherAllowance", "Other allowance"],
                  ["pf", "PF"],
                  ["esi", "ESI"],
                  ["professionalTax", "Professional tax"],
                  ["overtimeRate", "OT multiplier"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="space-y-1">
                  <span className="text-xs font-semibold uppercase text-slate-500">{label}</span>
                  <input
                    type="number"
                    step="0.01"
                    value={form[key]}
                    onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </label>
              ))}
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={saving || structureState !== "ready"}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save structure
              </button>
              <button
                type="button"
                onClick={handlePreview}
                disabled={previewing}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold inline-flex items-center gap-1.5"
              >
                {previewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Calculator className="w-3.5 h-3.5" />}
                Preview {month}/{year}
              </button>
            </div>
            {preview && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs grid grid-cols-2 gap-2">
                <div>Gross: {formatCurrency(preview.salaryBreakdown?.grossSalary ?? preview.grossSalary)}</div>
                <div>Net: {formatCurrency(preview.netSalary)}</div>
                <div>LOP days: {preview.attendanceSummary?.unpaidLeaveDays ?? "—"}</div>
                <div>OT hours: {preview.attendanceSummary?.overtimeHours ?? "—"}</div>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

export default function SalaryStructuresView() {
  const [mode, setMode] = useState<"INDIVIDUAL" | "BULK">("INDIVIDUAL");

  return (
    <div className="space-y-4">
      <div className="flex rounded-2xl bg-slate-100 p-1 border border-slate-200 w-fit">
        {(
          [
            ["INDIVIDUAL", "One employee"],
            ["BULK", "All employees"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
              mode === value ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "BULK" ? <BulkSalaryPanel /> : <IndividualSalaryView />}
    </div>
  );
}

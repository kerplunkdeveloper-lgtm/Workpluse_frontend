"use client";

import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import Select from "@/components/ui/Select";
import { Employee } from "@/types";

const NONE = "__none__";

const optionsFor = (employees: Employee[], pick: (employee: Employee) => { id: string; name: string } | null | undefined) => {
  const byId = new Map<string, string>();
  for (const employee of employees) {
    const item = pick(employee);
    if (item) byId.set(item.id, item.name);
  }
  return [...byId].sort((a, b) => a[1].localeCompare(b[1]));
};

/** Employee picker for a shift: search, branch and department filters, and select all shown. */
export default function AssignPeopleList({ employees, shiftId, selected, onChange }: {
  employees: Employee[];
  shiftId: string;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [branch, setBranch] = useState("");
  const [department, setDepartment] = useState("");

  const branches = useMemo(() => optionsFor(employees, (e) => e.branch), [employees]);
  const departments = useMemo(() => optionsFor(employees, (e) => e.department), [employees]);

  const query = search.trim().toLowerCase();
  const matches = (value: string, id?: string) => !value || (value === NONE ? !id : id === value);
  const shown = employees.filter((e) =>
    matches(branch, e.branch?.id) &&
    matches(department, e.department?.id) &&
    `${e.firstName} ${e.lastName || ""} ${e.employeeCode}`.toLowerCase().includes(query));

  // People already on this shift cannot be assigned again.
  const assignable = shown.filter((e) => e.shift?.id !== shiftId).map((e) => e.id);
  const selectedSet = new Set(selected);
  const allShownSelected = assignable.length > 0 && assignable.every((id) => selectedSet.has(id));

  const toggleAll = () => {
    if (allShownSelected) {
      const hide = new Set(assignable);
      onChange(selected.filter((id) => !hide.has(id)));
    } else {
      onChange([...new Set([...selected, ...assignable])]);
    }
  };

  const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs";

  return (
    <div className="space-y-3">
      <label className="relative block">
        <span className="sr-only">Search employees</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or employee code" className={`${field} pl-9`} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Select aria-label="Filter by branch" value={branch} onChange={(e) => setBranch(e.target.value)} className={field}>
          <option value="">All branches</option>
          {branches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          <option value={NONE}>No branch</option>
        </Select>
        <Select aria-label="Filter by department" value={department} onChange={(e) => setDepartment(e.target.value)} className={field}>
          <option value="">All departments</option>
          {departments.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          <option value={NONE}>No department</option>
        </Select>
      </div>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs">
        <label className="flex items-center gap-2 font-semibold text-slate-700">
          <input type="checkbox" checked={allShownSelected} disabled={assignable.length === 0} onChange={toggleAll} />
          Select all shown ({assignable.length})
        </label>
        <span className="text-slate-500">
          {selected.length} selected
          {selected.length > 0 && <button type="button" onClick={() => onChange([])} className="ml-2 font-semibold text-indigo-600">Clear</button>}
        </span>
      </div>
      <div className="max-h-64 space-y-1 overflow-y-auto">
        {shown.length === 0 && <p className="py-6 text-center text-xs text-slate-500">No employees match these filters.</p>}
        {shown.map((e) => {
          const onThisShift = e.shift?.id === shiftId;
          return (
            <label key={e.id} className="flex items-start gap-2 rounded-lg px-1 py-1.5 hover:bg-slate-50">
              <input
                type="checkbox"
                className="mt-1"
                disabled={onThisShift}
                checked={onThisShift || selectedSet.has(e.id)}
                onChange={(ev) => onChange(ev.target.checked ? [...selected, e.id] : selected.filter((id) => id !== e.id))}
              />
              <span className="min-w-0">
                <span className="block text-[13px] text-slate-800">{e.firstName} {e.lastName} ({e.employeeCode})</span>
                <span className="block text-[11px] text-slate-500">
                  {e.branch?.name || "No branch"} · {e.department?.name || "No department"} · {onThisShift ? "Already in this shift" : e.shift?.name ? `Now: ${e.shift.name}` : "No shift"}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

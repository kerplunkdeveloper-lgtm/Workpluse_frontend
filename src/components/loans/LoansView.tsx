"use client";
import SubmitButton from "@/components/ui/SubmitButton";

import React, { useEffect, useState } from "react";
import { Check, Clock3, HandCoins, Loader2, Plus, Search, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { loansApi, employeesApi } from "@/lib/api";
import { formatDate, unwrapList } from "@/lib/utils";
import type { Employee } from "@/types";
import { useAuth } from "@/context/AuthContext";
import PageHeader from "@/components/ui/PageHeader";
import Select from "@/components/ui/Select";
import Modal from "@/components/ui/Modal";
import Pagination from "@/components/ui/Pagination";
import { EmployeeView, MonthlyView, YearlyView } from "./LoanInsights";
import {
  CARD,
  DEFAULT_FILTERS,
  ErrorBanner,
  FILTER,
  INPUT,
  MONTHS,
  STATUS,
  SkeletonRows,
  Tile,
  errorOf,
  money,
  useDebouncedValue,
  yearChoices,
  type LoanRow,
  type LoanTotals,
  type RequestFilters,
} from "./loanShared";

type TabId = "requests" | "monthly" | "yearly" | "employees";

export default function LoansView() {
  const { role } = useAuth();
  const isReviewer = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN" || role === "FINANCE_PAYROLL_ADMIN" || role === "MANAGER" || role === "HR";
  const [tab, setTab] = useState<TabId>("requests");
  const [filters, setFilters] = useState<RequestFilters>(DEFAULT_FILTERS);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  // Bumped after a new request so the visible list and totals reload.
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!isReviewer) return;
    let cancelled = false;
    employeesApi
      .list({ page: 1, limit: 500, status: "WORKING" })
      .then((res) => {
        if (!cancelled) setEmployees(unwrapList(res));
      })
      .catch(() => {
        // The request form still works for the signed-in person without this list.
      });
    return () => {
      cancelled = true;
    };
  }, [isReviewer]);

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: "requests", label: "Requests" },
    { id: "monthly", label: "Monthly" },
    { id: "yearly", label: "Yearly" },
    ...(isReviewer ? [{ id: "employees" as TabId, label: "By employee" }] : []),
  ];

  /** Jump from a month, year or employee row to the matching requests. */
  const openRequests = (next: Partial<RequestFilters>) => {
    setFilters({ ...DEFAULT_FILTERS, ...next, page: 1 });
    setTab("requests");
  };

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-6 pb-10">
      <PageHeader
        icon={Wallet}
        title="Loans & advances"
        description={isReviewer ? "Review requests, set how each one is recovered, and track what is still owed." : "Request a salary advance and see how much is left to repay."}
        actions={
          <button
            type="button"
            onClick={() => setFormOpen((open) => !open)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" /> New request
          </button>
        }
      />

      {formOpen && (
        <RequestForm
          isReviewer={isReviewer}
          employees={employees}
          onDone={() => {
            setFormOpen(false);
            setRefreshKey((k) => k + 1);
          }}
        />
      )}

      <div role="tablist" aria-label="Loans and advances views" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`loan-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls="loan-tabpanel"
            onClick={() => setTab(item.id)}
            className={`h-9 shrink-0 rounded-lg px-4 text-sm font-semibold transition ${tab === item.id ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div id="loan-tabpanel" role="tabpanel" aria-labelledby={`loan-tab-${tab}`} className="space-y-6">
        {tab === "requests" && <RequestsTab isReviewer={isReviewer} employees={employees} filters={filters} setFilters={setFilters} refreshKey={refreshKey} />}
        {tab === "monthly" && <MonthlyView key={refreshKey} onOpen={openRequests} />}
        {tab === "yearly" && <YearlyView key={refreshKey} onOpen={openRequests} />}
        {tab === "employees" && isReviewer && <EmployeeView key={refreshKey} onOpen={openRequests} />}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Requests */

function RequestsTab({
  isReviewer,
  employees,
  filters,
  setFilters,
  refreshKey,
}: {
  isReviewer: boolean;
  employees: Employee[];
  filters: RequestFilters;
  setFilters: React.Dispatch<React.SetStateAction<RequestFilters>>;
  refreshKey: number;
}) {
  const [rows, setRows] = useState<LoanRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState<LoanTotals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [reviewing, setReviewing] = useState<LoanRow | null>(null);

  const [searchText, setSearchText] = useState(filters.search);
  const debouncedSearch = useDebouncedValue(searchText.trim(), 300);
  useEffect(() => {
    setFilters((f) => (f.search === debouncedSearch ? f : { ...f, search: debouncedSearch, page: 1 }));
  }, [debouncedSearch, setFilters]);

  const { search, status, type, year, month, employeeId, branchId, departmentId, page, limit } = filters;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loansApi
      .page({
        page,
        limit,
        search: search || undefined,
        status: status || undefined,
        type: type || undefined,
        year: year || undefined,
        month: month || undefined,
        employeeId: employeeId || undefined,
        branchId: branchId || undefined,
        departmentId: departmentId || undefined,
      })
      .then((res) => {
        if (cancelled) return;
        setRows(unwrapList<LoanRow>(res));
        setTotal(res?.total ?? 0);
        setTotalPages(res?.totalPages ?? 1);
        setSummary(res?.summary ?? null);
      })
      .catch((err) => {
        if (!cancelled) setError(errorOf(err, "Could not load loans and advances."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [search, status, type, year, month, employeeId, branchId, departmentId, page, limit, refreshKey, attempt]);

  // Rejecting the last request on a page leaves that page empty: step back.
  useEffect(() => {
    if (!loading && page > totalPages) setFilters((f) => ({ ...f, page: totalPages }));
  }, [loading, page, totalPages, setFilters]);

  const change = (patch: Partial<RequestFilters>) => setFilters((f) => ({ ...f, ...patch, page: 1 }));
  const pickMonth = (value: string) => change({ month: value, year: value && !year ? String(new Date().getFullYear()) : year });
  const filtering = Boolean(search || status || type || year || month || employeeId || branchId || departmentId);
  const branchOptions = Array.from(employees.reduce((options, emp) => {
    if (emp.branchId && emp.branch?.name) options.set(emp.branchId, emp.branch.name);
    return options;
  }, new Map<string, string>()).entries()).sort((a, b) => a[1].localeCompare(b[1]));
  const departmentOptions = Array.from(employees.reduce((options, emp) => {
    if (emp.departmentId && emp.department?.name) options.set(emp.departmentId, emp.department.name);
    return options;
  }, new Map<string, string>()).entries()).sort((a, b) => a[1].localeCompare(b[1]));
  const clear = () => {
    setSearchText("");
    setFilters({ ...DEFAULT_FILTERS, limit });
  };

  const reject = async (row: LoanRow) => {
    try {
      const res = await loansApi.review(row.id, { status: "REJECTED" });
      if (!res?.success) throw new Error(res?.message);
      toast.success("Request rejected.");
      setAttempt((a) => a + 1);
    } catch (err) {
      toast.error(errorOf(err, "Could not reject this request."));
    }
  };

  const periodLabel = month ? `${MONTHS[Number(month) - 1]} ${year}` : year || null;

  return (
    <>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Loan summary">
        <Tile icon={Clock3} label="Awaiting review" value={String(summary?.pending ?? 0)} />
        <Tile icon={HandCoins} label="Outstanding" value={money(summary?.outstanding)} hint={periodLabel ? `Requested ${periodLabel}` : undefined} />
        <Tile icon={Wallet} label="Recovered next payroll" value={money(summary?.nextRecovery)} />
        <Tile icon={Check} label="Approved amount" value={money(summary?.taken)} hint={`${summary?.requests ?? 0} request${summary?.requests === 1 ? "" : "s"}`} />
      </section>

      <section aria-label="Filter loan requests" className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white via-white to-indigo-50/40 p-3 shadow-[0_8px_24px_-20px_rgba(15,23,42,0.35)] sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-slate-600">Find requests</h2>
            <p className="mt-0.5 text-xs text-slate-400">Narrow results by employee, branch, or department</p>
          </div>
          {filtering && <button type="button" onClick={clear} className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50">Clear all</button>}
        </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-6">
        {isReviewer && (
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search employee name or code"
              aria-label="Search by employee"
              className={`${FILTER} w-full bg-white pl-9 pr-3 ring-1 ring-slate-200 placeholder:text-slate-400 hover:ring-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500`}
            />
          </div>
        )}
        <Select aria-label="Status" value={status} onChange={(e) => change({ status: e.target.value })} className={FILTER}>
          <option value="">All statuses</option>
          <option value="PENDING">Pending review</option>
          <option value="APPROVED">Active</option>
          <option value="CLOSED">Fully repaid</option>
          <option value="REJECTED">Rejected</option>
        </Select>
        <Select aria-label="Type" value={type} onChange={(e) => change({ type: e.target.value })} className={FILTER}>
          <option value="">Loans and advances</option>
          <option value="ADVANCE">Salary advances</option>
          <option value="LOAN">Loans</option>
        </Select>
        <Select aria-label="Year" value={year} onChange={(e) => change({ year: e.target.value, month: e.target.value ? month : "" })} className={FILTER}>
          <option value="">All years</option>
          {yearChoices(year ? [Number(year)] : []).map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
        <Select aria-label="Month" value={month} onChange={(e) => pickMonth(e.target.value)} className={FILTER}>
          <option value="">All months</option>
          {MONTHS.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
        </Select>
        {isReviewer && <Select aria-label="Branch" value={branchId} onChange={(e) => change({ branchId: e.target.value })} className={`${FILTER} w-full`}>
          <option value="">All branches</option>
          {branchOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </Select>}
        {isReviewer && <Select aria-label="Department" value={departmentId} onChange={(e) => change({ departmentId: e.target.value })} className={`${FILTER} w-full`}>
          <option value="">All departments</option>
          {departmentOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </Select>}
      </div>
      </section>

      {employeeId && (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          Showing requests for
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 py-1 pl-3 pr-1.5 font-semibold text-indigo-800 ring-1 ring-indigo-200">
            {filters.employeeName || "this employee"}
            <button type="button" onClick={() => change({ employeeId: "", employeeName: "" })} aria-label="Show everyone" className="rounded-full p-0.5 hover:bg-indigo-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={() => setAttempt((a) => a + 1)} />}

      <section className={`${CARD} overflow-hidden`} aria-label="Loans and advances">
        {loading && rows.length === 0 ? (
          <SkeletonRows count={3} />
        ) : rows.length === 0 && !error ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600"><Wallet className="h-6 w-6" /></span>
            <p className="mt-4 text-sm font-semibold text-slate-900">{filtering ? "No requests match these filters" : "No loans or advances yet"}</p>
            {filtering ? (
              <button type="button" onClick={clear} className="mt-2 text-sm font-semibold text-indigo-700 hover:underline">Clear filters</button>
            ) : (
              <p className="mt-1 text-sm text-slate-500">Use New request to ask for a salary advance.</p>
            )}
          </div>
        ) : (
          <ul className={`divide-y divide-slate-100 ${loading ? "opacity-60" : ""}`}>
            {rows.map((row) => (
              <LoanItem key={row.id} row={row} canReview={isReviewer} onApprove={() => setReviewing(row)} onReject={() => void reject(row)} />
            ))}
          </ul>
        )}
        <Pagination
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={limit}
          onPageChange={(next) => setFilters((f) => ({ ...f, page: next }))}
          onPageSizeChange={(size) => setFilters((f) => ({ ...f, limit: size, page: 1 }))}
          noun="requests"
        />
      </section>

      {reviewing && (
        <ApproveDialog
          row={reviewing}
          onClose={() => setReviewing(null)}
          onDone={() => {
            setReviewing(null);
            setAttempt((a) => a + 1);
          }}
        />
      )}
    </>
  );
}

function LoanItem({ row, canReview, onApprove, onReject }: { row: LoanRow; canReview: boolean; onApprove: () => void; onReject: () => void }) {
  const amount = Number(row.amount || 0);
  const outstanding = Number(row.outstanding || 0);
  const repaidPercent = amount > 0 ? Math.min(100, Math.round(((amount - outstanding) / amount) * 100)) : 0;
  const name = row.employee ? `${row.employee.firstName || ""} ${row.employee.lastName || ""}`.trim() : "";
  const status = STATUS[row.status] ?? STATUS.PENDING;
  const monthly = Number(row.monthlyRecovery || 0);

  return (
    <li className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {canReview && name && <p className="truncate text-sm font-semibold text-slate-900">{name}</p>}
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{row.type === "LOAN" ? "Loan" : "Advance"}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${status.tone}`}>{status.label}</span>
        </div>
        <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight text-slate-950">{money(amount)}</p>
        {row.createdAt && <p className="mt-0.5 text-xs text-slate-500">Requested {formatDate(row.createdAt)}</p>}
        {row.reason && <p className="mt-0.5 truncate text-xs text-slate-500" title={row.reason}>{row.reason}</p>}
        {row.reviewNote && row.status === "REJECTED" && <p className="mt-0.5 text-xs text-rose-700">Note: {row.reviewNote}</p>}
      </div>

      <div className="min-w-0">
        {row.status === "APPROVED" || row.status === "CLOSED" ? (
          <>
            <div className="flex items-baseline justify-between text-xs text-slate-500">
              <span>{money(outstanding)} left</span>
              <span className="tabular-nums">{repaidPercent}% repaid</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={repaidPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Repayment progress">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${repaidPercent}%` }} />
            </div>
            {monthly > 0 && row.status === "APPROVED" && <p className="mt-1.5 text-xs text-slate-500">{money(monthly)} deducted each payroll</p>}
          </>
        ) : (
          <p className="text-xs text-slate-500">
            {monthly > 0 ? `Requested recovery: ${money(monthly)} per month` : "No monthly recovery requested yet"}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 sm:justify-end">
        {canReview && row.status === "PENDING" && (
          <>
            <button type="button" onClick={onReject} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-50">
              <X className="h-4 w-4" /> Reject
            </button>
            <button type="button" onClick={onApprove} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white transition hover:bg-emerald-500">
              <Check className="h-4 w-4" /> Approve
            </button>
          </>
        )}
      </div>
    </li>
  );
}

function RequestForm({ isReviewer, employees, onDone }: { isReviewer: boolean; employees: any[]; onDone: () => void }) {
  const [form, setForm] = useState({ employeeId: "", type: "ADVANCE", amount: "", monthlyRecovery: "", reason: "" });
  const [saving, setSaving] = useState(false);
  const amount = Number(form.amount);
  const recovery = Number(form.monthlyRecovery);
  const months = amount > 0 && recovery > 0 ? Math.ceil(amount / recovery) : null;
  const recoveryTooHigh = recovery > 0 && amount > 0 && recovery > amount;
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(amount > 0)) return toast.error("Enter the amount you need.");
    if (recoveryTooHigh) return toast.error("Monthly recovery cannot be more than the amount.");
    setSaving(true);
    try {
      const res = await loansApi.apply({
        type: form.type,
        amount,
        monthlyRecovery: recovery || 0,
        reason: form.reason.trim() || undefined,
        employeeId: isReviewer ? form.employeeId || undefined : undefined,
      });
      if (!res?.success) throw new Error(res?.message);
      toast.success("Request submitted.");
      onDone();
    } catch (err) {
      toast.error(errorOf(err, "Could not submit the request."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${CARD} space-y-4 p-5 sm:p-6`} aria-label="New loan or advance request">
      <h2 className="text-sm font-semibold text-slate-900">New request</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {isReviewer && (
          <Field label="For" hint="Leave blank to request for yourself">
            <Select value={form.employeeId} onChange={set("employeeId")} className={INPUT}>
              <option value="">Myself</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName} ({emp.employeeCode})</option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Type">
          <Select value={form.type} onChange={set("type")} className={INPUT}>
            <option value="ADVANCE">Salary advance</option>
            <option value="LOAN">Loan</option>
          </Select>
        </Field>
        <Field label="Amount (₹)">
          <input type="number" min={1} inputMode="decimal" required value={form.amount} onChange={set("amount")} placeholder="e.g. 10000" className={INPUT} />
        </Field>
        <Field label="Repay per month (₹)" hint={months ? `About ${months} month${months === 1 ? "" : "s"} to repay` : "Deducted from each payroll"} error={recoveryTooHigh ? "More than the amount" : undefined}>
          <input type="number" min={1} inputMode="decimal" value={form.monthlyRecovery} onChange={set("monthlyRecovery")} placeholder="e.g. 2000" className={INPUT} />
        </Field>
      </div>
      <Field label="Reason (optional)">
        <input value={form.reason} onChange={set("reason")} maxLength={300} placeholder="What is it for?" className={INPUT} />
      </Field>
      <div className="flex justify-end">
        <SubmitButton loading={saving} loadingText="Submitting…">Submit request</SubmitButton>
      </div>
    </form>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      {children}
      {(error || hint) && <span className={`block text-[11px] ${error ? "font-medium text-rose-600" : "text-slate-400"}`}>{error || hint}</span>}
    </label>
  );
}

/** Approving needs a recovery amount: a loan with none is never deducted from payroll. */
function ApproveDialog({ row, onClose, onDone }: { row: LoanRow; onClose: () => void; onDone: () => void }) {
  const amount = Number(row.amount || 0);
  const [recovery, setRecovery] = useState(String(Number(row.monthlyRecovery) > 0 ? Number(row.monthlyRecovery) : ""));
  const [saving, setSaving] = useState(false);
  const value = Number(recovery);
  const invalid = !(value > 0) || value > amount;
  const months = !invalid ? Math.ceil(amount / value) : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const approve = async () => {
    setSaving(true);
    try {
      const res = await loansApi.review(row.id, { status: "APPROVED", monthlyRecovery: value });
      if (!res?.success) throw new Error(res?.message);
      toast.success("Approved. The amount will be deducted from payroll.");
      onDone();
    } catch (err) {
      toast.error(errorOf(err, "Could not approve this request."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal z={60} onClose={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="approve-title" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
        <h2 id="approve-title" className="text-base font-semibold text-slate-950">Approve {money(amount)}</h2>
        <p className="mt-1 text-sm text-slate-500">Choose how much is deducted from each payroll until it is repaid.</p>
        <label className="mt-5 block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600">Deduct per month (₹)</span>
          <input autoFocus type="number" min={1} max={amount} value={recovery} onChange={(e) => setRecovery(e.target.value)} className={INPUT} />
          <span className={`block text-[11px] ${recovery && invalid ? "font-medium text-rose-600" : "text-slate-400"}`}>
            {recovery && invalid ? `Enter an amount between 1 and ${amount}` : months ? `Repaid in about ${months} month${months === 1 ? "" : "s"}` : "Required"}
          </span>
        </label>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-10 rounded-xl px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">Cancel</button>
          <button type="button" disabled={invalid || saving} onClick={approve} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Approve
          </button>
        </div>
      </div>
    </Modal>
  );
}

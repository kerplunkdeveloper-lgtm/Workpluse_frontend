"use client";

import React, { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, HandCoins, Loader2, Search, Users, Wallet } from "lucide-react";
import { loansApi } from "@/lib/api";
import Select from "@/components/ui/Select";
import Pagination from "@/components/ui/Pagination";
import {
  CARD,
  ErrorBanner,
  FILTER,
  MONTHS,
  SkeletonRows,
  Tile,
  errorOf,
  money,
  useDebouncedValue,
  yearChoices,
  type LoanTotals,
  type PeriodTotals,
  type RequestFilters,
} from "./loanShared";

type OpenRequests = (filters: Partial<RequestFilters>) => void;

interface Overview {
  selectedYear: number;
  years: Array<PeriodTotals & { year: number }>;
  months: Array<PeriodTotals & { month: number }>;
  totals: PeriodTotals;
}

function useOverview(year: number, type: string) {
  const [state, setState] = useState<{ data: Overview | null; loading: boolean; error: string | null }>({ data: null, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    loansApi
      .overview({ year, type: type || undefined })
      .then((res) => {
        if (!cancelled) setState({ data: res?.data ?? null, loading: false, error: null });
      })
      .catch((err) => {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: errorOf(err, "Could not load the loan report.") }));
      });
    return () => {
      cancelled = true;
    };
  }, [year, type, attempt]);

  return { ...state, retry: () => setAttempt((a) => a + 1) };
}

function TypeSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Select aria-label="Type" value={value} onChange={(e) => onChange(e.target.value)} className={FILTER}>
      <option value="">Loans and advances</option>
      <option value="ADVANCE">Salary advances</option>
      <option value="LOAN">Loans</option>
    </Select>
  );
}

/** A thin bar scaled against the largest value in its column. */
function Bar({ value, max, tone }: { value: number; max: number; tone: string }) {
  const width = max > 0 ? Math.max(value > 0 ? 3 : 0, Math.round((value / max) * 100)) : 0;
  return (
    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
    </div>
  );
}

const TH = "px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500";

/* ------------------------------------------------------------------ Monthly */

export function MonthlyView({ onOpen }: { onOpen: OpenRequests }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [type, setType] = useState("");
  const { data, loading, error, retry } = useOverview(year, type);

  const yearTotals = data?.years.find((y) => y.year === year);
  const months = data?.months ?? [];
  const maxTaken = Math.max(0, ...months.map((m) => m.taken));
  const maxRecovered = Math.max(0, ...months.map((m) => m.recovered));
  const currentMonth = new Date().getMonth() + 1;
  const isThisYear = year === new Date().getFullYear();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))} className={FILTER}>
          {yearChoices(data?.years.map((y) => y.year)).map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
        <TypeSelect value={type} onChange={setType} />
      </div>

      {error && <ErrorBanner message={error} onRetry={retry} />}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={`Totals for ${year}`}>
        <Tile icon={Wallet} label={`Requests in ${year}`} value={String(yearTotals?.requests ?? 0)} />
        <Tile icon={HandCoins} label="Approved amount" value={money(yearTotals?.taken)} hint="Loans and advances approved" />
        <Tile icon={CalendarDays} label="Recovered via payroll" value={money(yearTotals?.recovered)} />
        <Tile icon={Users} label="Awaiting review" value={String(yearTotals?.pending ?? 0)} />
      </section>

      <section className={`${CARD} overflow-hidden`} aria-label={`Month by month, ${year}`}>
        {loading && !data ? (
          <SkeletonRows count={6} />
        ) : (
          <div className={`overflow-x-auto ${loading ? "opacity-60" : ""}`}>
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/60">
                <tr>
                  <th className={TH}>Month</th>
                  <th className={`${TH} text-right`}>Requests</th>
                  <th className={`${TH} w-[26%]`}>Approved</th>
                  <th className={`${TH} w-[26%]`}>Recovered</th>
                  <th className={`${TH} text-right`}>Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {months.map((m) => {
                  const empty = m.requests === 0 && m.recovered === 0;
                  const highlight = isThisYear && m.month === currentMonth;
                  return (
                    <tr
                      key={m.month}
                      className={`${empty ? "text-slate-400" : "text-slate-800"} ${highlight ? "bg-indigo-50/40" : ""} ${m.requests > 0 ? "cursor-pointer hover:bg-slate-50" : ""}`}
                      onClick={m.requests > 0 ? () => onOpen({ year: String(year), month: String(m.month), type }) : undefined}
                    >
                      <td className="px-4 py-3 font-semibold">
                        {m.requests > 0 ? (
                          <button type="button" onClick={(e) => { e.stopPropagation(); onOpen({ year: String(year), month: String(m.month), type }); }} className="text-left hover:text-indigo-700 hover:underline" title="See these requests">
                            {MONTHS[m.month - 1]}
                          </button>
                        ) : MONTHS[m.month - 1]}
                        {highlight && <span className="ml-2 rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700">This month</span>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{m.requests}</td>
                      <td className="px-4 py-3">
                        <span className="tabular-nums">{money(m.taken)}</span>
                        <Bar value={m.taken} max={maxTaken} tone="bg-indigo-500" />
                      </td>
                      <td className="px-4 py-3">
                        <span className="tabular-nums">{money(m.recovered)}</span>
                        <Bar value={m.recovered} max={maxRecovered} tone="bg-emerald-500" />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{m.pending}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50/60 font-semibold text-slate-900">
                <tr>
                  <td className="px-4 py-3">{year} total</td>
                  <td className="px-4 py-3 text-right tabular-nums">{yearTotals?.requests ?? 0}</td>
                  <td className="px-4 py-3 tabular-nums">{money(yearTotals?.taken)}</td>
                  <td className="px-4 py-3 tabular-nums">{money(yearTotals?.recovered)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{yearTotals?.pending ?? 0}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
      <p className="text-xs text-slate-500">Requests and approved amounts are counted in the month they were requested. Recovered is counted in the payroll month it was deducted.</p>
    </div>
  );
}

/* ------------------------------------------------------------------- Yearly */

export function YearlyView({ onOpen }: { onOpen: OpenRequests }) {
  const [type, setType] = useState("");
  const { data, loading, error, retry } = useOverview(new Date().getFullYear(), type);
  const totals = data?.totals;
  const years = data?.years ?? [];
  const maxTaken = Math.max(0, ...years.map((y) => y.taken));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <TypeSelect value={type} onChange={setType} />
      </div>

      {error && <ErrorBanner message={error} onRetry={retry} />}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="All-time totals">
        <Tile icon={Wallet} label="Total requests" value={String(totals?.requests ?? 0)} />
        <Tile icon={HandCoins} label="Total approved" value={money(totals?.taken)} />
        <Tile icon={CalendarDays} label="Recovered via payroll" value={money(totals?.recovered)} />
        <Tile icon={Users} label="Still owed" value={money(totals?.outstanding)} hint="Across active loans" />
      </section>

      <section className={`${CARD} overflow-hidden`} aria-label="Year by year">
        {loading && !data ? (
          <SkeletonRows count={3} />
        ) : (
          <div className={`overflow-x-auto ${loading ? "opacity-60" : ""}`}>
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/60">
                <tr>
                  <th className={TH}>Year</th>
                  <th className={`${TH} text-right`}>Requests</th>
                  <th className={`${TH} w-[28%]`}>Approved</th>
                  <th className={`${TH} text-right`}>Recovered</th>
                  <th className={`${TH} text-right`}>Still owed</th>
                  <th className={`${TH} text-right`}>Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {years.map((y) => (
                  <tr key={y.year} className={y.requests > 0 ? "cursor-pointer text-slate-800 hover:bg-slate-50" : "text-slate-400"} onClick={y.requests > 0 ? () => onOpen({ year: String(y.year), type }) : undefined}>
                    <td className="px-4 py-3 font-semibold">
                      {y.requests > 0 ? (
                        <button type="button" onClick={(e) => { e.stopPropagation(); onOpen({ year: String(y.year), type }); }} className="hover:text-indigo-700 hover:underline" title="See these requests">{y.year}</button>
                      ) : y.year}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{y.requests}</td>
                    <td className="px-4 py-3">
                      <span className="tabular-nums">{money(y.taken)}</span>
                      <Bar value={y.taken} max={maxTaken} tone="bg-indigo-500" />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(y.recovered)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(y.outstanding)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{y.pending}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="text-xs text-slate-500">Approved and still owed belong to the year the request was made. Recovered belongs to the year it was deducted from payroll.</p>
    </div>
  );
}

/* -------------------------------------------------------------- By employee */

interface EmployeeSummary extends LoanTotals {
  employee: { id: string; name: string; employeeCode: string | null; department: string | null };
  years: number[];
  lastRequestedAt: string | null;
}

interface EmployeeHistory {
  years: Array<PeriodTotals & { year: number }>;
  totals: PeriodTotals;
}

export function EmployeeView({ onOpen }: { onOpen: OpenRequests }) {
  const [searchText, setSearchText] = useState("");
  const search = useDebouncedValue(searchText.trim(), 300);
  const [year, setYear] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ rows: EmployeeSummary[]; total: number; totalPages: number; summary: LoanTotals | null; loading: boolean; error: string | null }>({
    rows: [],
    total: 0,
    totalPages: 1,
    summary: null,
    loading: true,
    error: null,
  });

  // A new search term always starts again from page 1.
  useEffect(() => {
    setPage(1);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    loansApi
      .employees({ page, limit, search: search || undefined, year: year || undefined, type: type || undefined })
      .then((res) => {
        if (cancelled) return;
        setState({ rows: res?.data ?? [], total: res?.total ?? 0, totalPages: res?.totalPages ?? 1, summary: res?.summary ?? null, loading: false, error: null });
      })
      .catch((err) => {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: errorOf(err, "Could not load employees.") }));
      });
    return () => {
      cancelled = true;
    };
  }, [page, limit, search, year, type, attempt]);

  // Deleting or filtering can leave the current page past the end.
  useEffect(() => {
    if (!state.loading && page > state.totalPages) setPage(state.totalPages);
  }, [state.loading, state.totalPages, page]);

  const [openId, setOpenId] = useState<string | null>(null);
  const summary = state.summary;
  const filtering = Boolean(search || year || type);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search employee name or code"
            aria-label="Search employees"
            className={`${FILTER} w-full bg-white pl-9 pr-3 ring-1 ring-slate-200 placeholder:text-slate-400 hover:ring-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500`}
          />
        </div>
        <Select aria-label="Year taken" value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }} className={FILTER}>
          <option value="">All years</option>
          {yearChoices().map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
        <TypeSelect value={type} onChange={(value) => { setType(value); setPage(1); }} />
        {filtering && (
          <button type="button" onClick={() => { setSearchText(""); setYear(""); setType(""); setPage(1); }} className="h-10 rounded-xl px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">
            Clear
          </button>
        )}
      </div>

      {state.error && <ErrorBanner message={state.error} onRetry={() => setAttempt((a) => a + 1)} />}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Employee totals">
        <Tile icon={Users} label="Employees" value={String(state.total)} />
        <Tile icon={HandCoins} label="Total approved" value={money(summary?.taken)} />
        <Tile icon={CalendarDays} label="Repaid so far" value={money(summary?.repaid)} />
        <Tile icon={Wallet} label="Still owed" value={money(summary?.outstanding)} />
      </section>

      <section className={`${CARD} overflow-hidden`} aria-label="Loans by employee">
        {state.loading && state.rows.length === 0 ? (
          <SkeletonRows count={4} />
        ) : state.rows.length === 0 && !state.error ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600"><Users className="h-6 w-6" /></span>
            <p className="mt-4 text-sm font-semibold text-slate-900">{filtering ? "No employees match these filters" : "No one has taken a loan or advance yet"}</p>
          </div>
        ) : (
          <div className={state.loading ? "opacity-60" : ""}>
            <div className="hidden grid-cols-[minmax(0,1.6fr)_70px_repeat(3,minmax(0,1fr))_28px] gap-4 border-b border-slate-100 bg-slate-50/60 px-5 py-3 sm:grid">
              <span className={`${TH} px-0 py-0`}>Employee</span>
              <span className={`${TH} px-0 py-0 text-right`}>Requests</span>
              <span className={`${TH} px-0 py-0 text-right`}>Approved</span>
              <span className={`${TH} px-0 py-0 text-right`}>Repaid</span>
              <span className={`${TH} px-0 py-0 text-right`}>Still owed</span>
              <span />
            </div>
            <ul className="divide-y divide-slate-100">
              {state.rows.map((row) => (
                <EmployeeRow
                  key={row.employee.id}
                  row={row}
                  open={openId === row.employee.id}
                  onToggle={() => setOpenId((current) => (current === row.employee.id ? null : row.employee.id))}
                  onOpen={onOpen}
                />
              ))}
            </ul>
          </div>
        )}
        <Pagination page={page} totalPages={state.totalPages} total={state.total} pageSize={limit} onPageChange={setPage} onPageSizeChange={(size) => { setLimit(size); setPage(1); }} noun="employees" />
      </section>
    </div>
  );
}

function EmployeeRow({ row, open, onToggle, onOpen }: { row: EmployeeSummary; open: boolean; onToggle: () => void; onOpen: OpenRequests }) {
  const [history, setHistory] = useState<EmployeeHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const employeeId = row.employee.id;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    loansApi
      .employeeHistory(employeeId)
      .then((res) => {
        if (!cancelled) setHistory(res?.data ?? null);
      })
      .catch((err) => {
        if (!cancelled) setError(errorOf(err, "Could not load this employee's history."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, employeeId, attempt]);

  const panelId = `loan-history-${employeeId}`;
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="grid w-full gap-x-4 gap-y-1 px-5 py-4 text-left transition hover:bg-slate-50 sm:grid-cols-[minmax(0,1.6fr)_70px_repeat(3,minmax(0,1fr))_28px] sm:items-center"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-slate-900">{row.employee.name || "Unnamed employee"}</span>
          <span className="block truncate text-xs text-slate-500">
            {[row.employee.employeeCode, row.employee.department].filter(Boolean).join(" · ") || "—"}
            {row.years.length > 0 && <> · Taken in {row.years.join(", ")}</>}
          </span>
        </span>
        <Cell label="Requests" value={String(row.requests)} />
        <Cell label="Approved" value={money(row.taken)} />
        <Cell label="Repaid" value={money(row.repaid)} />
        <Cell label="Still owed" value={money(row.outstanding)} strong={row.outstanding > 0} />
        <ChevronDown className={`hidden h-4 w-4 text-slate-400 transition sm:block ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div id={panelId} className="border-t border-slate-100 bg-slate-50/50 px-5 py-4">
          {loading && !history ? (
            <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading history…</div>
          ) : error ? (
            <ErrorBanner message={error} onRetry={() => setAttempt((a) => a + 1)} />
          ) : history ? (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="border-b border-slate-100">
                    <tr>
                      <th className={TH}>Year</th>
                      <th className={`${TH} text-right`}>Requests</th>
                      <th className={`${TH} text-right`}>Approved</th>
                      <th className={`${TH} text-right`}>Recovered</th>
                      <th className={`${TH} text-right`}>Still owed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.years.map((y) => (
                      <tr key={y.year}>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">
                          <button type="button" onClick={() => onOpen({ year: String(y.year), employeeId, employeeName: row.employee.name })} className="hover:text-indigo-700 hover:underline" title={`See ${y.year} requests`}>{y.year}</button>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{y.requests}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{money(y.taken)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{money(y.recovered)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{money(y.outstanding)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                onClick={() => onOpen({ employeeId, employeeName: row.employee.name })}
                className="inline-flex h-9 items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white transition hover:bg-indigo-500"
              >
                See all requests
              </button>
            </div>
          ) : null}
        </div>
      )}
    </li>
  );
}

function Cell({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <span className="flex items-baseline justify-between gap-2 sm:block sm:text-right">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:hidden">{label}</span>
      <span className={`text-sm tabular-nums ${strong ? "font-semibold text-slate-950" : "text-slate-700"}`}>{value}</span>
    </span>
  );
}

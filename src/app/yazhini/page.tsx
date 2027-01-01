"use client";

import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import { aiApi } from "@/lib/api";
import { actionableProviderSettings, callFormBlocker, callHistoryView, providerConfigurationDetail, readSettledLoad, shouldShowMissingProviderSettings, shouldShowTemporaryBridgeNotice } from "@/lib/yazhiniLoadState";
import { employeeFilterOptions, filterYazhiniEmployees, type YazhiniEmployee } from "@/lib/yazhiniEmployeeFilter";
import { useAuth } from "@/context/AuthContext";
import { VOICE_VERIFY_ENABLED } from "@/lib/features";
import { AlertTriangle, Check, CheckCircle2, PhoneCall, RefreshCw, Search, ShieldCheck } from "lucide-react";
import CallHistory from "@/components/yazhini/CallHistory";
import CallInsights from "@/components/yazhini/CallInsights";
import IdentityVerification from "@/components/yazhini/IdentityVerification";
import { PURPOSES, purposeTitle, recentCallTo, type CallRecord } from "@/lib/yazhiniAnalytics";
import { toast } from "sonner";

type AgentStatus = { configured: boolean; liveCallsEnabled: boolean; canInitiate: boolean; missing: string[]; recurringCallsEnabled: boolean; supportedPurposes: string[] };
type Employee = YazhiniEmployee;
// Rendered for HR and company admins only.
function VoiceDesk() {
  const [status, setStatus] = useState<AgentStatus>();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [purpose, setPurpose] = useState<string>("MISSING_PUNCH");
  const [consent, setConsent] = useState(false);
  const [query, setQuery] = useState("");
  const [branchId, setBranchId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<{ status?: string; employees?: string; calls?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [dispatchRequestId, setDispatchRequestId] = useState("");
  const historyView = callHistoryView(loading, loadErrors.calls, calls.length);

  const load = useCallback(async () => {
    const [statusResult, employeesResult, callsResult] = await Promise.allSettled([aiApi.yazhiniStatus(), aiApi.yazhiniEmployees(), aiApi.yazhiniCalls()]);
    const errors: { status?: string; employees?: string; calls?: string } = {};
    const statusLoad = readSettledLoad(statusResult, "Could not verify the provider status.");
    const employeeLoad = readSettledLoad(employeesResult, "Could not load employees for the call form.");
    const callLoad = readSettledLoad(callsResult, "Could not load call history. Check backend availability and the Yazhini migration status.");
    if (statusLoad.ok) setStatus(statusLoad.value); else errors.status = statusLoad.message;
    if (employeeLoad.ok) setEmployees(employeeLoad.value || []); else errors.employees = employeeLoad.message;
    if (callLoad.ok) setCalls(callLoad.value || []); else errors.calls = callLoad.message;
    setLoadErrors(errors);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const startCall = async () => {
    if (!employeeId || !consent || !status?.canInitiate) return;
    setSubmitting(true);
    const storageKey = `clocked-yazhini-dispatch:${employeeId}:${purpose}`;
    let storedRequestId = "";
    try { storedRequestId = window.sessionStorage.getItem(storageKey) || ""; } catch { /* Keep the in-memory request ID when browser storage is unavailable. */ }
    const requestId = dispatchRequestId || storedRequestId || crypto.randomUUID();
    setDispatchRequestId(requestId);
    try { window.sessionStorage.setItem(storageKey, requestId); } catch { /* The backend still deduplicates while this page remains open. */ }
    try {
      const result = await aiApi.yazhiniInitiateCall({ employeeId, purpose, employeeConsentAcknowledged: true, dispatchRequestId: requestId });
      if (result?.status === "DISPATCH_UNKNOWN" || result?.status === "INITIATING") {
        toast.error("The call result is not confirmed yet. Check call history before starting another request.");
      } else if (result?.status === "FAILED") {
        toast.error(result?.outcomeCode === "PROVIDER_REJECTED" ? "Exotel rejected this call request. You can submit a new request after checking the details." : "This call ended as failed. Check call history before submitting a new request.");
        setDispatchRequestId("");
        try { window.sessionStorage.removeItem(storageKey); } catch { /* The failed result is persisted by the backend. */ }
      } else {
        toast.success("Clocked call request sent.");
        setDispatchRequestId("");
        try { window.sessionStorage.removeItem(storageKey); } catch { /* The provider result was received successfully. */ }
      }
      setConsent(false);
      setLoading(true);
      await load();
    } catch (error: unknown) { toast.error((isAxiosError<{ message?: string }>(error) && error.response?.data?.message) || "Could not start the call."); }
    finally { setSubmitting(false); }
  };

  const selected = employees.find((employee) => employee.id === employeeId);
  const fullName = (employee?: Employee) => [employee?.firstName, employee?.lastName].filter(Boolean).join(" ");
  const branchOptions = employeeFilterOptions(employees, "branch");
  const departmentSource = branchId ? employees.filter((employee) => employee.branch?.id === branchId) : employees;
  const departmentOptions = employeeFilterOptions(departmentSource, "department");
  const matches = filterYazhiniEmployees(employees, query, branchId, departmentId);
  // Consent belongs to one employee and one purpose, so changing either clears it.
  const chooseEmployee = (id: string) => { setEmployeeId(id); setConsent(false); setDispatchRequestId(""); };
  const updateQuery = (value: string) => { setQuery(value); setEmployeeId(""); setConsent(false); setDispatchRequestId(""); };
  const updateBranch = (value: string) => { setBranchId(value); setDepartmentId(""); setEmployeeId(""); setConsent(false); setDispatchRequestId(""); };
  const updateDepartment = (value: string) => { setDepartmentId(value); setEmployeeId(""); setConsent(false); setDispatchRequestId(""); };
  const choosePurpose = (key: string) => { setPurpose(key); setConsent(false); setDispatchRequestId(""); };
  const purposeInfo = PURPOSES.find((item) => item.key === purpose) || PURPOSES[0];
  const recent = selected ? recentCallTo(calls, selected.id) : undefined;
  const callAgain = (call: CallRecord) => {
    const known = employees.some((employee) => employee.id === call.employeeId);
    if (!known) return void toast.error("This employee is not in the callable list any more.");
    setQuery(""); setBranchId(""); setDepartmentId("");
    setEmployeeId(call.employeeId); setPurpose(call.purpose); setConsent(false); setDispatchRequestId("");
    document.getElementById("new-call")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const initials = (employee: Employee) => `${employee.firstName?.[0] || ""}${employee.lastName?.[0] || ""}`.toUpperCase();
  const FIELD = "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:bg-white disabled:opacity-60";
  const blocker = callFormBlocker({ canManage: true, loading, statusError: Boolean(loadErrors.status), canInitiate: Boolean(status?.canInitiate), employeeSelected: Boolean(employeeId), consented: consent });
  const actionableMissing = actionableProviderSettings(status?.missing || []);
  const checks = [
    { name: "Provider configuration", detail: providerConfigurationDetail(Boolean(status?.configured), status?.missing || []) },
    { name: "Server live-call switch", detail: status?.liveCallsEnabled ? "On" : "Off" },
    { name: "Employee list", detail: loadErrors.employees ? "Unavailable" : `${employees.length} with a phone number` },
    { name: "Call history", detail: loadErrors.calls ? "Unavailable" : "Ready" },
  ];
  const ready = !loading && !loadErrors.status && Boolean(status?.canInitiate);
  const step = (number: number, title: string, done: boolean) => (
    <span className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
      <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-emerald-600 text-white" : "bg-slate-900 text-white"}`}>{done ? <Check className="h-3.5 w-3.5" /> : number}</span>
      {title}
    </span>
  );

  return <>
    <header className="wp-dark-surface overflow-hidden rounded-[28px] bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-300">Voice desk · Tamil and English</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">Clocked voice agent</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">One-off HR support calls. Provider configuration and the server switch describe settings only; they do not report whether calling is available.</p>
          {/* TEMPORARY: remove this notice when the backend hard deny is lifted. */}
          {shouldShowTemporaryBridgeNotice({ statusAvailable: Boolean(status), loading, statusError: Boolean(loadErrors.status), canInitiate: Boolean(status?.canInitiate) }) && <p className="mt-2 max-w-xl text-xs leading-5 text-amber-200">Current backend limitation: secure per-call binding has not been verified, so outbound calling is temporarily unavailable.</p>}
        </div>
        <button type="button" onClick={() => { setLoading(true); void load(); }} disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/15"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Refresh</button>
      </div>

      <section aria-label="Call availability and configuration" className="mt-6 border-t border-white/10 pt-5">
        <div className="flex items-start gap-3">
          {ready ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />}
          <div>
            <h2 className="text-sm font-semibold text-white">{loading ? "Checking call availability…" : loadErrors.status ? "Provider status could not be checked" : ready ? "Ready to call" : "Calling is currently unavailable"}</h2>
            <p className="text-xs text-slate-300">{loadErrors.status || (ready ? "Each call still needs HR to confirm consent." : "Configuration indicators do not mean calling is available.")}</p>
          </div>
        </div>
        {!loading && !loadErrors.status && <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {checks.map((check) => <li key={check.name} className="flex items-center gap-2.5 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-400" />
            <span className="min-w-0"><span className="block text-sm font-semibold text-white">{check.name}</span><span className="block text-xs text-slate-300">{check.detail}</span></span>
          </li>)}
        </ul>}
        {shouldShowMissingProviderSettings({ statusAvailable: Boolean(status), loading, statusError: Boolean(loadErrors.status), configured: Boolean(status?.configured), missingCount: actionableMissing.length }) && <details className="mt-3 text-xs text-slate-300"><summary className="cursor-pointer font-semibold">Technical details for your server operator</summary><p className="mt-2 break-words">Missing settings: {actionableMissing.join(", ")}</p></details>}
      </section>
    </header>

    {VOICE_VERIFY_ENABLED && <IdentityVerification hideWhenEmpty />}

    {!loading && !loadErrors.calls && <CallInsights calls={calls} />}

    <div className="grid items-start gap-5 lg:grid-cols-[1.15fr_1fr]">
      <section id="new-call" aria-label="New call" className="scroll-mt-24 rounded-3xl border border-slate-200/90 bg-white shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)]">
        <h2 className="flex items-center gap-2 border-b border-slate-100 p-5 text-lg font-semibold tracking-tight text-slate-950"><PhoneCall className="h-5 w-5 text-indigo-600" />New call</h2>
        <div className="space-y-7 p-5">
          <div className="space-y-2">
            {step(1, "Who should the agent call?", Boolean(employeeId))}
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" aria-label="Search employees" placeholder="Search name, employee code, branch or department" value={query} onChange={(e) => updateQuery(e.target.value)} disabled={Boolean(loadErrors.employees)} className={`${FIELD} pl-9`} />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <select aria-label="Filter employees by branch" value={branchId} onChange={(e) => updateBranch(e.target.value)} disabled={Boolean(loadErrors.employees) || branchOptions.length === 0} className={FIELD}>
                <option value="">All branches</option>
                {branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
              <select aria-label="Filter employees by department" value={departmentId} onChange={(e) => updateDepartment(e.target.value)} disabled={Boolean(loadErrors.employees) || departmentOptions.length === 0} className={FIELD}>
                <option value="">All departments</option>
                {departmentOptions.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select>
            </div>
            {loadErrors.employees ? <p role="alert" className="text-xs text-rose-700">{loadErrors.employees}</p>
              : loading ? <div className="skeleton-shimmer h-56 rounded-2xl" />
              : matches.length === 0 ? <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No employees match these filters.</p>
              : <ul aria-label="Employee" className="max-h-64 space-y-1 overflow-y-auto rounded-2xl border border-slate-200 p-1.5">
                {matches.slice(0, 50).map((employee) => {
                  const active = employee.id === employeeId;
                  return <li key={employee.id}><button type="button" aria-pressed={active} onClick={() => chooseEmployee(employee.id)} className={`flex w-full items-center gap-3 rounded-xl p-2 text-left ${active ? "bg-indigo-600" : "hover:bg-slate-50"}`}>
                    <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${active ? "bg-white/20 text-white" : "bg-indigo-50 text-indigo-700"}`}>{initials(employee)}</span>
                    <span className="min-w-0 flex-1"><span className={`block truncate text-sm font-semibold ${active ? "text-white" : "text-slate-900"}`}>{fullName(employee)}</span><span className={`block truncate text-xs ${active ? "text-indigo-100" : "text-slate-500"}`}>{[employee.employeeCode, employee.department?.name, employee.branch?.name].filter(Boolean).join(" · ")}</span></span>
                    {active && <Check className="h-4 w-4 shrink-0 text-white" />}
                  </button></li>;
                })}
              </ul>}
            {!loading && !loadErrors.employees && <p className="text-xs text-slate-500">Showing {Math.min(50, matches.length)} of {matches.length}. Search to narrow the list.</p>}
          </div>

          <fieldset>
            <legend className="mb-2">{step(2, "What is the call about?", true)}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {PURPOSES.map((item) => <label key={item.key} className={`cursor-pointer rounded-2xl border p-3 transition focus-within:ring-2 focus-within:ring-indigo-400 ${purpose === item.key ? "border-indigo-600 bg-indigo-50" : "border-slate-200 hover:border-slate-300"}`}>
                <input type="radio" name="yazhini-purpose" value={item.key} checked={purpose === item.key} onChange={() => choosePurpose(item.key)} className="sr-only" />
                <span className="block text-sm font-semibold text-slate-900">{item.title}</span>
                <span className="block text-xs text-slate-500">{item.hint}</span>
              </label>)}
            </div>
          </fieldset>

          <div className="space-y-3">
            {step(3, "Review and call", consent)}
            <div className="rounded-2xl bg-slate-50 p-4 text-sm ring-1 ring-slate-200/70">
              <p className="text-slate-600">{selected ? <><strong className="text-slate-950">{fullName(selected)}</strong> · {purposeTitle(purpose)}</> : "No employee chosen yet."}</p>
              <p className="mt-2 text-xs font-semibold text-slate-500">Information the agent would receive if call context were enabled</p>
              <p className="mt-1 flex flex-wrap gap-1.5">{purposeInfo.shares.map((item) => <span key={item} className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">{item}</span>)}</p>
            </div>
            {recent && <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">This person was already called in the last 24 hours ({purposeTitle(recent.purpose)}, {recent.status.replaceAll("_", " ").toLowerCase()}). Check before calling again.</p>}
            <label className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3 text-sm text-slate-700"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600" /><span>I verified that this employee has agreed to this individual automated call and that this purpose is appropriate.</span></label>
            <button type="button" onClick={() => void startCall()} disabled={Boolean(blocker) || submitting} aria-describedby="yazhini-blocker" className="keep-white inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 disabled:shadow-none"><PhoneCall className="h-4 w-4" />{submitting ? "Starting call…" : "Call with Clocked"}</button>
            <p id="yazhini-blocker" className="text-center text-xs text-slate-500">{blocker}</p>
          </div>
        </div>
      </section>

      <CallHistory calls={calls} view={historyView} error={loadErrors.calls} onCallAgain={callAgain} />
    </div>

    <p className="flex items-start gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />Call outcome capture is currently unavailable. Clocked cannot approve leave, change attendance, alter salary or apply penalties.</p>
  </>;
}

export default function YazhiniPage() {
  const { role } = useAuth();
  const canManage = ["HR", "COMPANY_ADMIN", "SUPER_ADMIN"].includes(String(role));
  return <ProtectedRoute><AppLayout><main className="mx-auto w-full max-w-[1320px] space-y-5 pb-10">
    {canManage ? <VoiceDesk /> : <>
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Clocked voice agent</h1>
        <p className="mt-1 text-sm text-slate-600">{VOICE_VERIFY_ENABLED ? "Verify your identity for an HR support call." : "Voice calls are not available yet."}</p>
      </header>
      {VOICE_VERIFY_ENABLED && <IdentityVerification />}
    </>}
  </main></AppLayout></ProtectedRoute>;
}

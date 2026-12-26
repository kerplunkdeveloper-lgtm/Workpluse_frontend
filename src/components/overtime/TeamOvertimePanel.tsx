"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDownToLine, Building2, CalendarClock, ChevronLeft, ChevronRight, Clock3, ExternalLink, Pencil, Plus, Search, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { employeesApi, overtimeApi } from "@/lib/api";
import { unwrapList } from "@/lib/utils";
import EmployeeAttendanceAnalysis from "@/components/overtime/EmployeeAttendanceAnalysis";

type Employee = { id: string; firstName?: string; lastName?: string; employeeCode?: string; workEmail?: string; user?: { email?: string }; department?: { name?: string }; branch?: { id: string; name?: string } };
type Request = { id: string; employeeId?: string; employee?: Employee; status: string; requestedMinutes?: number; approvedMinutes?: number; plannedDate?: string; plannedStartTime?: string; otCheckIn?: string; otCheckOut?: string; attendance?: { date?: string }; createdAt?: string; reason?: string; reviewNote?: string };
type RequestError = Error & { response?: { data?: { message?: string } } };
const errorMessage = (error: unknown, fallback: string) => {
  if (error && typeof error === "object") {
    const apiMessage = (error as RequestError).response?.data?.message;
    if (apiMessage) return apiMessage;
  }
  return error instanceof Error ? error.message : fallback;
};

const todayKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const fullName = (employee?: Employee) => [employee?.firstName, employee?.lastName].filter(Boolean).join(" ") || "Team member";
const employeeEmail = (employee?: Employee) => employee?.user?.email || employee?.workEmail || "";
const hoursLabel = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
const rowDate = (request: Request) => request.plannedDate || request.attendance?.date || request.createdAt;
const approvedMinutes = (request: Request) => {
  if (request.status !== "APPROVED") return 0;
  const cap = Number(request.approvedMinutes ?? request.requestedMinutes ?? 0);
  if (request.reason?.startsWith("Manager adjustment:")) {
    return cap > 0 ? cap : Number(request.requestedMinutes || 0);
  }
  if (!request.plannedStartTime) return cap;
  if (!request.otCheckIn || !request.otCheckOut) return 0;
  const actual = Math.max(0, Math.floor((new Date(request.otCheckOut).getTime() - new Date(request.otCheckIn).getTime()) / 60000));
  return Math.min(actual, cap || actual);
};

export default function TeamOvertimePanel() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showAllDates, setShowAllDates] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const monthPickerRef = useRef<HTMLDivElement>(null);
  const [branchId, setBranchId] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [employeeLog, setEmployeeLog] = useState<Request[]>([]);
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const logRequestRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [adjusting, setAdjusting] = useState<Employee | null>(null);
  const [editingAdjustment, setEditingAdjustment] = useState<Request | null>(null);
  const [cancellingRequest, setCancellingRequest] = useState<Request | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [savingCancel, setSavingCancel] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editHours, setEditHours] = useState("0");
  const [editMinutes, setEditMinutes] = useState("0");
  const [editReason, setEditReason] = useState("");
  const [hours, setHours] = useState("1");
  const [minutes, setMinutes] = useState("0");
  const [date, setDate] = useState(todayKey());
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      const [peopleResult, overtimeResult] = await Promise.all([
        employeesApi.getAll({ limit: 500, status: "WORKING", view: "picker" }),
        overtimeApi.getAll({ status: "ALL" }),
      ]);
      setEmployees(unwrapList(peopleResult).filter((employee: Employee & { status?: string }) => employee.id && employee.status !== "TERMINATED"));
      setRequests(unwrapList(overtimeResult));
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Could not load team overtime"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  useEffect(() => {
    if (!monthPickerOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !monthPickerRef.current?.contains(event.target)) setMonthPickerOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMonthPickerOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [monthPickerOpen]);

  const branches = useMemo(() => {
    const unique = new Map<string, string>();
    employees.forEach((employee) => {
      if (employee.branch?.id) unique.set(employee.branch.id, employee.branch.name || "Branch");
    });
    return [...unique].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [employees]);

  const branchEmployees = useMemo(() => employees.filter((employee) => {
    if (branchId === "all") return true;
    if (branchId === "unassigned") return !employee.branch?.id;
    return employee.branch?.id === branchId;
  }), [employees, branchId]);

  const selectedEmployee = branchEmployees.find((employee) => employee.id === selectedEmployeeId) || null;
  const selectedEmployeeLog = useMemo(() => employeeLog
    .slice()
    .sort((a, b) => String(rowDate(b) || "").localeCompare(String(rowDate(a) || ""))),
  [employeeLog]);

  const matchesDateFilter = useCallback((value: string | Date | undefined | null) => {
    if (showAllDates) return true;
    if (!value) return false;
    const dateKey = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
    return selectedDate ? dateKey === selectedDate : dateKey.slice(0, 7) === month;
  }, [month, selectedDate, showAllDates]);

  const loadEmployeeLog = async (employeeId: string) => {
    const requestId = ++logRequestRef.current;
    setLogLoading(true);
    setLogError(null);
    try {
      const result = await overtimeApi.getAll({ status: "ALL", employeeId, limit: 500 });
      if (requestId === logRequestRef.current) setEmployeeLog(unwrapList(result));
    } catch (error: unknown) {
      if (requestId === logRequestRef.current) {
        setEmployeeLog([]);
        setLogError(errorMessage(error, "Could not load this employee’s overtime history"));
      }
    } finally {
      if (requestId === logRequestRef.current) setLogLoading(false);
    }
  };

  const showEmployeeLog = (employee: Employee) => {
    logRequestRef.current += 1;
    setSelectedEmployeeId(employee.id);
    setEmployeeLog([]);
    void loadEmployeeLog(employee.id);
  };

  const closeEmployeeLog = () => {
    logRequestRef.current += 1;
    setSelectedEmployeeId(null);
    setLogLoading(false);
  };

  const visibleRows = useMemo(() => {
    const matching = branchEmployees.map((employee) => {
      const own = requests.filter((request) => request.employeeId === employee.id || request.employee?.id === employee.id);
      const period = own.filter((request) => matchesDateFilter(rowDate(request)));
      return {
        employee,
        approved: period.reduce((sum, request) => sum + approvedMinutes(request), 0),
        pending: period.filter((request) => request.status === "PENDING").length,
        count: period.length,
        latest: period.map(rowDate).filter(Boolean).sort().at(-1),
      };
    });
    const query = search.trim().toLowerCase();
    return matching.filter(({ employee }) => !query || `${fullName(employee)} ${employeeEmail(employee)} ${employee.employeeCode || ""} ${employee.department?.name || ""} ${employee.branch?.name || ""}`.toLowerCase().includes(query))
      .sort((a, b) => b.approved - a.approved || fullName(a.employee).localeCompare(fullName(b.employee)));
  }, [branchEmployees, requests, search, matchesDateFilter]);

  const totals = useMemo(() => {
    const employeeIds = new Set(branchEmployees.map((employee) => employee.id));
    const period = requests.filter((request) => employeeIds.has(request.employeeId || request.employee?.id || "") && matchesDateFilter(rowDate(request)));
    return {
      minutes: period.reduce((sum, request) => sum + approvedMinutes(request), 0),
      people: new Set(period.filter((request) => approvedMinutes(request) > 0).map((request) => request.employeeId || request.employee?.id)).size,
      pending: period.filter((request) => request.status === "PENDING").length,
    };
  }, [branchEmployees, requests, matchesDateFilter]);

  const monthLabel = showAllDates
    ? "All dates"
    : selectedDate
      ? new Date(`${selectedDate}T12:00:00`).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })
      : new Date(`${month}-01T12:00:00`).toLocaleDateString("en", { month: "long", year: "numeric" });
  const [calendarYear, calendarMonth] = month.split("-").map(Number);
  const daysInCalendarMonth = new Date(calendarYear, calendarMonth, 0).getDate();
  const calendarStartOffset = new Date(calendarYear, calendarMonth - 1, 1).getDay();
  const calendarCells = [...Array(calendarStartOffset).fill(null), ...Array.from({ length: daysInCalendarMonth }, (_, index) => index + 1)];
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);
  const calendarMonthLabel = new Date(calendarYear, calendarMonth - 1, 1).toLocaleDateString("en", { month: "long", year: "numeric" });
  const changeCalendarMonth = (offset: number) => {
    const nextMonth = new Date(calendarYear, calendarMonth - 1 + offset, 1);
    const nextKey = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}`;
    setMonth(nextKey);
    setSelectedDate(null);
    setShowAllDates(false);
  };
  const chooseDate = (day: number) => {
    const dayKey = `${month}-${String(day).padStart(2, "0")}`;
    setSelectedDate(dayKey);
    setShowAllDates(false);
    setMonthPickerOpen(false);
  };

  const adjustmentLogs = useMemo(() => {
    const employeeIds = new Set(branchEmployees.map((employee) => employee.id));
    return requests
      .filter((request) => employeeIds.has(request.employeeId || request.employee?.id || ""))
      .filter((request) => request.status === "APPROVED" && request.reason?.startsWith("Manager adjustment:") && matchesDateFilter(rowDate(request)))
      .sort((a, b) => String(rowDate(b) || "").localeCompare(String(rowDate(a) || "")));
  }, [branchEmployees, requests, matchesDateFilter]);

  const beginAdjustment = (employee: Employee) => {
    setAdjusting(employee); setHours("1"); setMinutes("0"); setDate(todayKey()); setReason("");
  };
  const beginEditAdjustment = (request: Request) => {
    const total = request.reason?.startsWith("Manager adjustment:")
      ? approvedMinutes(request)
      : Number(request.approvedMinutes ?? request.requestedMinutes ?? 0);
    setEditingAdjustment(request);
    setEditHours(String(Math.floor(total / 60)));
    setEditMinutes(String(total % 60));
    setEditReason(request.reviewNote || request.reason?.replace("Manager adjustment: ", "") || "");
  };
  const submitEditAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const totalMinutes = Number(editHours) * 60 + Number(editMinutes);
    if (!editingAdjustment) return;
    const isManagerAdjustment = editingAdjustment.reason?.startsWith("Manager adjustment:");
    const maxMinutes = isManagerAdjustment ? 1440 : Number(editingAdjustment.requestedMinutes || 0);
    if (!Number.isInteger(totalMinutes) || totalMinutes < (isManagerAdjustment ? 1 : 0) || totalMinutes > maxMinutes) {
      toast.error(isManagerAdjustment ? "Enter between 1 minute and 24 hours" : `Enter between 0 and ${hoursLabel(maxMinutes)} (the requested OT)`); return;
    }
    const currentApprovedMinutes = isManagerAdjustment
      ? approvedMinutes(editingAdjustment)
      : Number(editingAdjustment.approvedMinutes ?? editingAdjustment.requestedMinutes ?? 0);
    if (!isManagerAdjustment && totalMinutes === currentApprovedMinutes) {
      toast.error("Change the approved OT time before saving"); return;
    }
    if (editReason.trim().length < 3) { toast.error("Enter a reason with at least 3 characters"); return; }
    setSavingEdit(true);
    try {
      const response = isManagerAdjustment
        ? await overtimeApi.updateAdjustment(editingAdjustment.id, { minutes: totalMinutes, reason: editReason.trim() })
        : await overtimeApi.correctApproved(editingAdjustment.id, { approvedMinutes: totalMinutes, reviewNote: editReason.trim() });
      if (!response?.success) throw new Error(response?.message || "Could not update overtime hours");
      toast.success(`Approved OT updated to ${hoursLabel(totalMinutes)}`);
      setEditingAdjustment(null);
      await load();
      if (selectedEmployeeId) await loadEmployeeLog(selectedEmployeeId);
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Could not update overtime hours"));
    } finally { setSavingEdit(false); }
  };
  const beginCancelRequest = (request: Request) => {
    setCancellingRequest(request);
    setCancelReason("");
  };
  const submitCancelRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cancellingRequest) return;
    setSavingCancel(true);
    try {
      const response = await overtimeApi.cancel(cancellingRequest.id, cancelReason.trim() || undefined);
      if (!response?.success) throw new Error(response?.message || "Could not cancel overtime");
      toast.success(cancellingRequest.status === "APPROVED" ? "OT removed from the approved balance" : "Overtime request cancelled");
      setCancellingRequest(null);
      await load();
      if (selectedEmployeeId) await loadEmployeeLog(selectedEmployeeId);
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Could not cancel overtime"));
    } finally { setSavingCancel(false); }
  };
  const submitAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const totalMinutes = Number(hours) * 60 + Number(minutes);
    if (!Number.isInteger(totalMinutes) || totalMinutes < 1 || totalMinutes > 1440) {
      toast.error("Enter between 1 minute and 24 hours"); return;
    }
    if (!adjusting) return;
    setSaving(true);
    try {
      await overtimeApi.adjust({ employeeId: adjusting.id, minutes: totalMinutes, date, reason: reason.trim() });
      toast.success(`${hoursLabel(totalMinutes)} added to ${fullName(adjusting)}’s approved overtime`);
      setAdjusting(null);
      setMonth(date.slice(0, 7));
      setSelectedDate(date);
      setShowAllDates(false);
      await load();
      if (selectedEmployeeId === adjusting.id) await loadEmployeeLog(adjusting.id);
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Could not add overtime hours"));
    } finally { setSaving(false); }
  };

  return (
    <section className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm">
      <div className="relative overflow-visible bg-slate-950 px-6 py-7 text-white sm:px-8">
        <div className="pointer-events-none absolute inset-0 overflow-hidden"><div className="absolute -right-12 -top-24 h-64 w-64 rounded-full bg-indigo-500/25 blur-3xl" /></div>
        <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-200"><Users className="h-3.5 w-3.5" /> Team overview</div>
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">Overtime, at a glance.</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Review approved hours across your team and add a clearly logged adjustment when needed.</p>
          </div>
          <div ref={monthPickerRef} className="relative self-start md:self-auto">
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-sm text-white">
              <CalendarClock className="h-4 w-4 shrink-0 text-indigo-200" /><span className="text-xs font-semibold text-slate-200">Date</span>
              <button type="button" aria-label={`Filter overtime by date, currently ${monthLabel}`} aria-haspopup="dialog" aria-expanded={monthPickerOpen} onClick={() => setMonthPickerOpen((open) => !open)} className="wp-overtime-date-filter inline-flex min-w-[164px] items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none ring-1 ring-slate-300 transition hover:bg-indigo-50 focus:ring-2 focus:ring-indigo-300">
                <span className="wp-overtime-month-label">{monthLabel}</span><CalendarClock className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            {monthPickerOpen && <div role="dialog" aria-label="Choose overtime date" className="absolute right-0 top-full z-50 mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-[0_18px_55px_-20px_rgba(15,23,42,0.55)] ring-1 ring-black/5">
              <div className="mb-3 flex items-center justify-between">
                <button type="button" aria-label="Previous month" onClick={() => changeCalendarMonth(-1)} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"><ChevronLeft className="h-4 w-4" /></button>
                <p className="text-sm font-extrabold tracking-wide">{calendarMonthLabel}</p>
                <button type="button" aria-label="Next month" onClick={() => changeCalendarMonth(1)} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"><ChevronRight className="h-4 w-4" /></button>
              </div>
              <div aria-label="Weekdays" className="mb-1 grid grid-cols-7 text-center">{["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => <span key={day} className="py-2 text-[11px] font-bold text-slate-400">{day}</span>)}</div>
              <div role="group" aria-label={`Days in ${calendarMonthLabel}`} className="grid grid-cols-7 gap-1">
                {calendarCells.map((day, index) => {
                  if (day === null) return <span key={`empty-${index}`} aria-hidden="true" className="h-9" />;
                  const dayKey = `${month}-${String(day).padStart(2, "0")}`;
                  const selected = selectedDate === dayKey;
                  const today = todayKey() === dayKey;
                  return <button key={dayKey} type="button" aria-label={new Date(`${dayKey}T12:00:00`).toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric", year: "numeric" })} aria-pressed={selected} onClick={() => chooseDate(day)} className={`h-9 rounded-lg text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-indigo-400 ${selected ? "bg-indigo-600 text-white shadow-sm" : today ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200" : "text-slate-700 hover:bg-slate-100"}`}>{day}</button>;
                })}
              </div>
              <div className="mt-3 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => { setMonth(todayKey().slice(0, 7)); setShowAllDates(true); setSelectedDate(null); setMonthPickerOpen(false); }} className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-indigo-400 ${showAllDates ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"}`}>All dates</button>
                  <button type="button" onClick={() => { setSelectedDate(null); setShowAllDates(false); setMonthPickerOpen(false); }} className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-indigo-400 ${!showAllDates && !selectedDate ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"}`}>All days in {new Date(calendarYear, calendarMonth - 1, 1).toLocaleDateString("en", { month: "long" })}</button>
                  <button type="button" onClick={() => { const today = todayKey(); setMonth(today.slice(0, 7)); setSelectedDate(today); setShowAllDates(false); setMonthPickerOpen(false); }} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-400">Today</button>
                </div>
                <p className="mt-2 text-center text-[11px] text-slate-400">Choose a day, month, or all dates to filter team OT.</p>
              </div>
            </div>}
          </div>
        </div>
        <div className="relative mt-7 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4"><p className="text-xs font-medium text-slate-300">Approved team OT</p><p className="mt-2 text-2xl font-black tracking-tight">{hoursLabel(totals.minutes)}</p></div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4"><p className="text-xs font-medium text-slate-300">People with approved OT</p><p className="mt-2 text-2xl font-black tracking-tight">{totals.people}</p></div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4"><p className="text-xs font-medium text-slate-300">Waiting for review</p><p className="mt-2 text-2xl font-black tracking-tight">{totals.pending}<span className="ml-2 text-sm font-medium text-slate-400">requests</span></p></div>
        </div>
      </div>

      <div className="p-5 sm:p-7">
        {selectedEmployee && <section aria-live="polite" className="mb-6 overflow-hidden rounded-2xl border border-indigo-100 bg-indigo-50/50">
          <div className="flex flex-col justify-between gap-3 border-b border-indigo-100 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
            <div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-indigo-600">Overtime history · all dates</p><h3 className="mt-1 text-base font-extrabold text-slate-900">{fullName(selectedEmployee)}</h3><p className="mt-1 text-xs text-slate-600">{employeeEmail(selectedEmployee) || "Email not available"} · {selectedEmployee.employeeCode || "Employee"} · {selectedEmployee.branch?.name || "Unassigned branch"}</p><p className="mt-1.5 text-xs font-medium text-indigo-700">Approved entries can be edited. Pending entries are waiting for review.</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <a href={`/attendance?range=all&employee=${encodeURIComponent(selectedEmployee.id)}&employeeName=${encodeURIComponent(fullName(selectedEmployee))}`} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2">
                <ExternalLink className="h-3.5 w-3.5" /> View full attendance log
              </a>
              <button type="button" onClick={closeEmployeeLog} className="w-fit rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100">Close OT log</button>
            </div>
          </div>
          <div className="max-h-64 overflow-auto">
            {logLoading ? <div className="space-y-3 px-5 py-5" aria-label="Loading overtime history"><div className="skeleton-shimmer h-4 rounded-md" /><div className="skeleton-shimmer h-4 w-3/4 rounded-md" /></div> : logError ? <p role="alert" className="px-5 py-8 text-center text-sm font-medium text-rose-700">{logError}</p> : selectedEmployeeLog.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">No overtime requests or adjustments have been recorded for this employee.</p> : <ul className="divide-y divide-indigo-100">
              {selectedEmployeeLog.map((request) => <li key={request.id} className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold text-slate-800">{rowDate(request) ? new Date(rowDate(request)!).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date unavailable"}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${request.status === "APPROVED" ? "bg-emerald-100 text-emerald-700" : request.status === "PENDING" ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-600"}`}>{request.status}</span>{request.reason?.startsWith("Travel OT:") && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">Travel OT</span>}{request.reason?.startsWith("Manager adjustment:") && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">Manager adjustment</span>}</div>
                  <p className="mt-1 truncate text-xs text-slate-500">{request.reviewNote || request.reason || "Overtime request"}</p></div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs"><span className="text-slate-500">Requested {hoursLabel(Number(request.requestedMinutes || 0))}</span><strong className="text-indigo-800">{request.status === "APPROVED" ? hoursLabel(approvedMinutes(request)) : "—"}</strong>{request.status === "APPROVED" && <button type="button" onClick={() => beginEditAdjustment(request)} aria-label={`Edit overtime hours for ${fullName(selectedEmployee)}`} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-50"><Pencil className="h-3 w-3" />Edit OT</button>}{["PENDING", "APPROVED"].includes(request.status) && <button type="button" onClick={() => beginCancelRequest(request)} aria-label={`${request.status === "APPROVED" ? "Remove overtime for" : "Cancel overtime request for"} ${fullName(selectedEmployee)}`} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"><Trash2 className="h-3 w-3" />{request.status === "APPROVED" ? "Remove OT" : "Cancel request"}</button>}</div>
              </li>)}
            </ul>}
          </div>
          <EmployeeAttendanceAnalysis key={selectedEmployee.id} employeeId={selectedEmployee.id} />
        </section>}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h3 className="text-lg font-extrabold text-slate-900">Team hours</h3><p className="mt-1 text-xs text-slate-500">Click an employee to view their OT history. Filter by a day, month, or all dates; pending requests stay separate.</p></div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative block sm:w-56"><Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><span className="sr-only">Filter by branch</span><select aria-label="Filter by branch" value={branchId} onChange={(event) => setBranchId(event.target.value)} className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-8 text-sm font-semibold text-slate-700 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-50"><option value="all">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}{employees.some((employee) => !employee.branch?.id) && <option value="unassigned">Unassigned branch</option>}</select></label>
            <label className="relative block sm:w-64"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search people or employee ID" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-50" /></label>
          </div>
        </div>
        <div role="region" aria-label="Team overtime rows. Scroll to see more employees." tabIndex={0} className="max-h-[400px] overflow-auto overscroll-contain rounded-2xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-300">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500"><tr><th className="px-4 py-3.5">Employee</th><th className="px-4 py-3.5">Approved OT</th><th className="px-4 py-3.5">Requests</th><th className="px-4 py-3.5">Latest activity</th><th className="px-4 py-3.5 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? Array.from({ length: 4 }, (_, index) => <tr key={index}><td colSpan={5} className="px-4 py-5"><div className="skeleton-shimmer h-5 rounded-lg" /></td></tr>) : visibleRows.length === 0 ? <tr><td colSpan={5} className="px-4 py-12 text-center"><div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500"><Users className="h-5 w-5" /></div><p className="mt-3 font-bold text-slate-800">No team members found</p><p className="mt-1 text-xs text-slate-500">Try a different search or check your directory.</p></td></tr> : visibleRows.map(({ employee, approved, pending, count, latest }) => <tr key={employee.id} className="transition hover:bg-slate-50/80">
                <td className="px-4 py-4"><button type="button" onClick={() => showEmployeeLog(employee)} aria-label={`Show overtime log for ${fullName(employee)}`} aria-pressed={selectedEmployeeId === employee.id} className="group flex items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-sm font-black text-indigo-700 transition group-hover:bg-indigo-100">{fullName(employee).split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span className="min-w-0"><span className={`block font-bold ${selectedEmployeeId === employee.id ? "text-indigo-700" : "text-slate-900 group-hover:text-indigo-700"}`}>{fullName(employee)}</span><span className="mt-0.5 block max-w-[280px] truncate text-xs text-slate-600">{employeeEmail(employee) || "Email not available"}</span><span className="mt-0.5 block text-[11px] text-slate-500">{employee.employeeCode || "Employee"}{employee.department?.name ? ` · ${employee.department.name}` : ""}{employee.branch?.name ? ` · ${employee.branch.name}` : " · Unassigned branch"}</span><span className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-bold text-indigo-600 group-hover:text-indigo-800">View OT history <ChevronRight className="h-3 w-3" /></span></span></button></td>
                <td className="px-4 py-4"><span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1.5 font-extrabold text-indigo-800"><Clock3 className="h-3.5 w-3.5" />{hoursLabel(approved)}</span>{pending > 0 && <span className="ml-2 text-[11px] font-semibold text-amber-700">+{pending} pending</span>}</td>
                <td className="px-4 py-4 text-slate-600">{count}</td>
                <td className="px-4 py-4 text-slate-500">{latest ? new Date(latest).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                <td className="px-4 py-4 text-right"><button type="button" onClick={() => beginAdjustment(employee)} className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-50"><Plus className="h-3.5 w-3.5" /> Add OT</button></td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-slate-500"><ArrowDownToLine className="mt-0.5 h-3.5 w-3.5 shrink-0" />Adjustments are recorded as approved overtime entries with the date, reason, reviewer, and an audit log.</p>
        {adjustmentLogs.length > 0 && <div className="mt-7">
          <div className="mb-3 flex items-center justify-between"><div><h3 className="text-sm font-extrabold text-slate-900">Recent adjustments</h3><p className="mt-1 text-xs text-slate-500">{adjustmentLogs.length} manager credit{adjustmentLogs.length === 1 ? "" : "s"} recorded in {new Date(`${month}-01T12:00:00`).toLocaleString("en", { month: "long", year: "numeric" })}. Scroll to see all.</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">AUDIT LOGGED</span></div>
          <div role="region" aria-label="Overtime adjustment log. Scroll to see all entries." tabIndex={0} className="max-h-[320px] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-300">
            <div className="divide-y divide-slate-100">
              {adjustmentLogs.map((request) => <div key={request.id} className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center"><div><p className="text-sm font-bold text-slate-800">{fullName(request.employee)} <span className="font-medium text-slate-500">· {rowDate(request) ? new Date(rowDate(request)!).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""}</span></p><p className="mt-0.5 text-xs text-slate-500">{request.reviewNote || request.reason?.replace("Manager adjustment: ", "")}</p></div><span className="inline-flex w-fit rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-700">+{hoursLabel(approvedMinutes(request))}</span></div>)}
            </div>
          </div>
        </div>}
      </div>

      {adjusting && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setAdjusting(null); }}>
        <form onSubmit={submitAdjustment} className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-600">Overtime adjustment</p><h3 className="mt-1 text-xl font-black text-slate-950">Add hours for {fullName(adjusting)}</h3><p className="mt-1 text-xs text-slate-500">This will immediately add approved OT and create an audit entry.</p></div><button type="button" disabled={saving} onClick={() => setAdjusting(null)} aria-label="Close" className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-5 w-5" /></button></div>
          <div className="space-y-4 px-6 py-5">
            <div><label className="mb-1.5 block text-xs font-bold text-slate-700">Additional overtime</label><div className="grid grid-cols-2 gap-3"><label className="text-[11px] font-semibold text-slate-500">Hours<input type="number" min="0" max="24" value={hours} onChange={(event) => setHours(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base font-bold text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label><label className="text-[11px] font-semibold text-slate-500">Minutes<input type="number" min="0" max="59" step="1" value={minutes} onChange={(event) => setMinutes(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base font-bold text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label></div></div>
            <label className="block text-xs font-bold text-slate-700">Date<input required type="date" max={todayKey()} value={date} onChange={(event) => setDate(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none [color-scheme:light] focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
            <label className="block text-xs font-bold text-slate-700">Reason<textarea required minLength={3} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} placeholder="Why are these extra hours being credited?" className="mt-1.5 block w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4"><button type="button" disabled={saving} onClick={() => setAdjusting(null)} className="rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100">Cancel</button><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"><Plus className="h-4 w-4" />{saving ? "Adding hours…" : "Add approved OT"}</button></div>
        </form>
      </div>}
      {editingAdjustment && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingEdit) setEditingAdjustment(null); }}>
        <form onSubmit={submitEditAdjustment} className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-600">Approved overtime</p><h3 className="mt-1 text-xl font-black text-slate-950">Edit OT time</h3><p className="mt-1 text-xs text-slate-500">For {fullName(selectedEmployee || editingAdjustment.employee)}. This changes approved OT only; attendance punches stay the same.</p></div><button type="button" disabled={savingEdit} onClick={() => setEditingAdjustment(null)} aria-label="Close" className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-5 w-5" /></button></div>
          <div className="space-y-4 px-6 py-5">
            <div><label className="mb-1.5 block text-xs font-bold text-slate-700">Approved overtime</label><div className="grid grid-cols-2 gap-3"><label className="text-[11px] font-semibold text-slate-500">Hours<input type="number" min="0" max="24" value={editHours} onChange={(event) => setEditHours(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base font-bold text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label><label className="text-[11px] font-semibold text-slate-500">Minutes<input type="number" min="0" max="59" step="1" value={editMinutes} onChange={(event) => setEditMinutes(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base font-bold text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label></div><p className="mt-1 text-[11px] text-slate-500">{editingAdjustment.reason?.startsWith("Manager adjustment:") ? "Enter from 1 minute up to 24 hours." : `Requested OT limit: ${hoursLabel(Number(editingAdjustment.requestedMinutes || 0))}.`}</p></div>
            <label className="block text-xs font-bold text-slate-700">Reason for change<textarea required minLength={3} maxLength={1000} value={editReason} onChange={(event) => setEditReason(event.target.value)} rows={3} placeholder="Briefly explain why the approved OT is changing" className="mt-1.5 block w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4"><button type="button" disabled={savingEdit} onClick={() => setEditingAdjustment(null)} className="rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100">Cancel</button><button type="submit" disabled={savingEdit} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"><Pencil className="h-4 w-4" />{savingEdit ? "Saving changes…" : "Save OT changes"}</button></div>
        </form>
      </div>}
      {cancellingRequest && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingCancel) setCancellingRequest(null); }}>
        <form onSubmit={submitCancelRequest} className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-rose-600">{cancellingRequest.status === "APPROVED" ? "Remove approved overtime" : "Cancel overtime request"}</p><h3 className="mt-1 text-xl font-black text-slate-950">{cancellingRequest.status === "APPROVED" ? "Remove this OT?" : "Cancel this request?"}</h3><p className="mt-2 text-sm leading-5 text-slate-600">{cancellingRequest.status === "APPROVED" ? `${hoursLabel(approvedMinutes(cancellingRequest))} will be removed from ${fullName(selectedEmployee || cancellingRequest.employee)}’s approved balance.` : `This pending request for ${fullName(selectedEmployee || cancellingRequest.employee)} will be cancelled.`} The record will remain in history.</p></div><button type="button" disabled={savingCancel} onClick={() => setCancellingRequest(null)} aria-label="Close" className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-5 w-5" /></button></div>
          <div className="px-6 py-5"><label className="block text-xs font-bold text-slate-700">Reason <span className="font-medium text-slate-400">(optional)</span><textarea maxLength={1000} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} rows={3} placeholder="Add a reason for the audit history" className="mt-1.5 block w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium outline-none focus:border-rose-400 focus:ring-4 focus:ring-rose-50" /></label><p className="mt-2 text-[11px] text-slate-500">This action cannot be undone. The cancelled record stays visible for audit purposes.</p></div>
          <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4"><button type="button" disabled={savingCancel} onClick={() => setCancellingRequest(null)} className="rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100">Keep OT</button><button type="submit" disabled={savingCancel} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"><Trash2 className="h-4 w-4" />{savingCancel ? "Removing…" : cancellingRequest.status === "APPROVED" ? "Remove OT" : "Cancel request"}</button></div>
        </form>
      </div>}
    </section>
  );
}

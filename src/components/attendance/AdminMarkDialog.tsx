"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { attendanceApi, leavesApi } from "@/lib/api";
import type { AttendanceStatus } from "@/types";
import DatePicker from "@/components/ui/DatePicker";
import TimeSelect from "@/components/ui/TimeSelect";
import EmployeeCombobox, { type EmployeeOption } from "./EmployeeCombobox";
import { attendanceStatusForPunches, localDateKey } from "./attendanceUtils";
import Select from "@/components/ui/Select";
import Modal from "@/components/ui/Modal";

const STATUSES: { value: AttendanceStatus; label: string }[] = [
  { value: "PRESENT", label: "Present" },
  { value: "LATE", label: "Late" },
  { value: "HALF_DAY", label: "Half day" },
  { value: "SHORT_HOURS", label: "Short hours" },
  { value: "ON_LEAVE", label: "On leave" },
  { value: "ABSENT", label: "Absent" },
];

const NO_TIMES: AttendanceStatus[] = ["ON_LEAVE", "ABSENT"];
const leaveCodeLabel = (type: { code: string; isPaid?: boolean }) =>
  !type.isPaid && String(type.code).toUpperCase() === "LWP" ? "LOP" : type.code;

/**
 * The time pickers give wall-clock "HH:mm". Build the instant in the admin's
 * local time — appending "Z" (as before) stored 09:00 as 09:00 UTC, i.e. 2:30 PM IST.
 */
const toInstant = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();

const nextDate = (date: string) => {
  const value = new Date(`${date}T00:00:00`);
  value.setDate(value.getDate() + 1);
  return value.toISOString().slice(0, 10);
};

const localTimeKey = (date = new Date()) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

export interface AdminMarkInitial {
  employee?: EmployeeOption | null;
  date?: string;
  status?: AttendanceStatus;
  leaveTypeId?: string;
  inTime?: string;
  outTime?: string;
  breakMinutes?: number;
  lunchMinutes?: number;
}

export default function AdminMarkDialog({ open, initial, onClose, onSaved }: { open: boolean; initial?: AdminMarkInitial; onClose: () => void; onSaved: () => void }) {
  if (!open) return null;
  return <AdminMarkForm initial={initial} onClose={onClose} onSaved={onSaved} />;
}

function AdminMarkForm({ initial, onClose, onSaved }: { initial?: AdminMarkInitial; onClose: () => void; onSaved: () => void }) {
  const [employee, setEmployee] = useState<EmployeeOption | null>(initial?.employee || null);
  const [date, setDate] = useState(() => initial?.date || localDateKey(new Date()));
  const [status, setStatus] = useState<AttendanceStatus>(initial?.status || "PRESENT");
  const [leaveTypeId, setLeaveTypeId] = useState(initial?.leaveTypeId || "");
  const [leaveTypes, setLeaveTypes] = useState<Array<{ id: string; name: string; code: string; isPaid?: boolean }>>([]);
  const [inTime, setInTime] = useState(initial?.inTime || "09:30");
  const openPunchOut = Boolean(initial?.inTime && !initial?.outTime);
  const [outTime, setOutTime] = useState(initial?.outTime || (openPunchOut && initial?.date === localDateKey(new Date()) ? localTimeKey() : "18:30"));
  const [breakMinutes, setBreakMinutes] = useState(initial?.breakMinutes == null ? "" : String(initial.breakMinutes));
  const [lunchMinutes, setLunchMinutes] = useState(initial?.lunchMinutes == null ? "" : String(initial.lunchMinutes));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsTimes = !NO_TIMES.includes(status);

  useEffect(() => {
    let active = true;
    leavesApi.getTypes().then((res: any) => {
      const types = Array.isArray(res) ? res : res?.data || [];
      if (active) setLeaveTypes(types.filter((type: any) => type?.id));
    }).catch(() => {
      if (active) setLeaveTypes([]);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (status !== "ON_LEAVE") setLeaveTypeId("");
    else if (!leaveTypeId && leaveTypes.length) setLeaveTypeId(leaveTypes[0].id);
  }, [status, leaveTypeId, leaveTypes]);

  useEffect(() => {
    if (!needsTimes || !employee?.shift) return;
    const derivedStatus = attendanceStatusForPunches(inTime, outTime, employee.shift);
    if (derivedStatus) setStatus(derivedStatus);
  }, [employee, inTime, outTime, needsTimes]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!employee) return setError("Choose the employee you're marking attendance for.");
    if (status === "ON_LEAVE" && !leaveTypeId) return setError("Choose the paid or unpaid leave type.");
    if (reason.trim().length < 3) return setError("Add a short reason so the change is clear in the audit log.");
    for (const [label, value] of [["Break", breakMinutes], ["Lunch", lunchMinutes]] as const) {
      if (value !== "" && (!/^\d+$/.test(value) || Number(value) > 1440)) return setError(`${label} minutes must be a whole number between 0 and 1440.`);
    }

    setSaving(true);
    try {
      const res = await attendanceApi.adminMarkAttendance({
        employeeId: employee.id,
        date,
        status,
        ...(status === "ON_LEAVE" ? { leaveTypeId } : {}),
        ...(breakMinutes !== "" ? { breakMinutes: Number(breakMinutes) } : {}),
        ...(lunchMinutes !== "" ? { lunchMinutes: Number(lunchMinutes) } : {}),
        ...(needsTimes ? {
          checkIn: toInstant(date, inTime),
          // An earlier checkout time is an overnight checkout for flexible
          // and night shifts: 23 Nov 20:00 -> 24 Nov 01:00.
          checkOut: toInstant(outTime <= inTime ? nextDate(date) : date, outTime),
        } : {}),
        reason: reason.trim(),
      });
      if (res?.success === false) throw new Error(res?.message);
      toast.success(`Attendance saved for ${employee.name}`);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Couldn't save the attendance. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const field = "w-full rounded-lg bg-white px-3 py-2 text-sm text-slate-900 ring-1 ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500";
  const statusSelectValue = status === "ON_LEAVE" && leaveTypeId ? `ON_LEAVE:${leaveTypeId}` : status;
  const onStatusChange = (value: string) => {
    if (value.startsWith("ON_LEAVE:")) {
      setStatus("ON_LEAVE");
      setLeaveTypeId(value.slice("ON_LEAVE:".length));
      return;
    }
    setStatus(value as AttendanceStatus);
  };

  return (
    <Modal
      onClose={onClose}
      onSubmit={submit}
      busy={saving}
      title={openPunchOut ? "Complete punch-out" : initial?.employee ? "Correct attendance" : "Mark attendance"}
      description={openPunchOut ? "Close the employee’s open shift with the confirmed punch-out time. This is recorded in the audit log." : "Add or correct a day for an employee. This skips location rules and is recorded in the audit log."}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50">Cancel</button>
          <button type="submit" disabled={saving} className="keep-white inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold shadow-sm hover:bg-indigo-500 disabled:opacity-60">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {openPunchOut ? "Complete punch-out" : "Save attendance"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">Employee</label>
          <EmployeeCombobox value={employee} onChange={setEmployee} placeholder="Search by name or code" allowClear={false} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Date</label>
            <DatePicker value={date} onChange={setDate} placeholder="Select date" required />
          </div>
          <div>
            <label htmlFor="admin-mark-status" className="mb-1.5 block text-xs font-medium text-slate-700">Status</label>
            <Select id="admin-mark-status" value={statusSelectValue} onChange={(e) => onStatusChange(e.target.value)} className={field}>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              {leaveTypes.length > 0 && (
                <optgroup label="On leave — choose leave type">
                  {leaveTypes.map((type) => <option key={`status-leave-${type.id}`} value={`ON_LEAVE:${type.id}`}>{leaveCodeLabel(type)} — {type.name} ({type.isPaid === false ? "LOP" : "Paid"})</option>)}
                </optgroup>
              )}
            </Select>
            {employee?.shift && needsTimes && <p className="mt-1 text-[11px] text-slate-500">Calculated automatically from punch duration and shift target.</p>}
          </div>
        </div>

        {status === "ON_LEAVE" && (
          <div>
            <label htmlFor="admin-mark-leave-type" className="mb-1.5 block text-xs font-medium text-slate-700">Leave type</label>
            <Select id="admin-mark-leave-type" value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)} className={field}>
              {!leaveTypes.length && <option value="">Loading company leave types…</option>}
              {leaveTypes.filter((type) => type.isPaid !== false).length > 0 && (
                <optgroup label="Paid leave">
                  {leaveTypes.filter((type) => type.isPaid !== false).map((type) => <option key={type.id} value={type.id}>{leaveCodeLabel(type)} — {type.name} (Paid)</option>)}
                </optgroup>
              )}
              {leaveTypes.filter((type) => type.isPaid === false).length > 0 && (
                <optgroup label="Unpaid leave / LOP">
                  {leaveTypes.filter((type) => type.isPaid === false).map((type) => <option key={type.id} value={type.id}>{leaveCodeLabel(type)} — {type.name} (LOP)</option>)}
                </optgroup>
              )}
            </Select>
            <p className="mt-1 text-[11px] text-slate-500">This type is saved with the approved leave day and used by payroll.</p>
          </div>
        )}

        {needsTimes && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Punch in</label>
              <TimeSelect value={inTime} onChange={setInTime} defaultPeriod="AM" ariaLabel="Punch in time" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Punch out</label>
              <TimeSelect value={outTime} onChange={setOutTime} defaultPeriod="PM" ariaLabel="Punch out time" />
            </div>
          </div>
        )}

        <section aria-labelledby="admin-pause-correction-title" className="rounded-xl border border-orange-100 bg-orange-50/50 p-3">
          <h3 id="admin-pause-correction-title" className="text-xs font-semibold text-slate-800">Correct break time</h3>
          <p className="mt-1 text-[11px] leading-4 text-slate-500">Enter actual total minutes for the day. Leave blank to keep the recorded value.</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-slate-700">Break minutes{initial?.employee && <span className="font-normal text-slate-500"> (recorded: {Number(initial.breakMinutes || 0)} min)</span>}
              <input type="number" inputMode="numeric" min={0} max={1440} step={1} value={breakMinutes} onChange={(event) => setBreakMinutes(event.target.value)} placeholder="No change" className={`${field} mt-1`} />
            </label>
            <label className="text-xs font-medium text-slate-700">Lunch minutes{initial?.employee && <span className="font-normal text-slate-500"> (recorded: {Number(initial.lunchMinutes || 0)} min)</span>}
              <input type="number" inputMode="numeric" min={0} max={1440} step={1} value={lunchMinutes} onChange={(event) => setLunchMinutes(event.target.value)} placeholder="No change" className={`${field} mt-1`} />
            </label>
          </div>
        </section>

        <div>
          <label htmlFor="admin-mark-reason" className="mb-1.5 block text-xs font-medium text-slate-700">Reason</label>
          <input id="admin-mark-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Forgot to punch, confirmed by manager" maxLength={200} className={field} />
        </div>

        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-700" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

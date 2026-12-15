"use client";

import React, { useState } from "react";
import SubmitButton from "@/components/ui/SubmitButton";
import { correctionsApi } from "@/lib/api";
import { Attendance } from "@/types";
import { toast } from "sonner";
import { AlertCircle, Clock, LogIn, LogOut, X } from "lucide-react";
import { formatDate } from "@/lib/utils";
import Modal from "@/components/ui/Modal";

interface RegularizationModalProps {
  attendance: Attendance | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const QUICK_REASONS = [
  "Forgot to punch",
  "Biometric / device issue",
  "Network or app issue",
  "Client / site visit",
];
const PAUSE_REASONS = [
  "Extra break taken",
  "Break punch was missed",
  "Break duration was recorded incorrectly",
  "Lunch duration was recorded incorrectly",
];

function dateKeyOf(attendanceDate: string) {
  const dateKey = String(attendanceDate).match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  if (!dateKey) throw new Error("Attendance date is invalid. Please refresh and try again.");
  return dateKey;
}

function toRequestedTimestamp(attendanceDate: string, time: string) {
  if (!time) return undefined;
  const timestamp = new Date(`${dateKeyOf(attendanceDate)}T${time}:00`);
  if (Number.isNaN(timestamp.getTime())) throw new Error("Punch time is invalid.");
  return timestamp.toISOString();
}

function formatRecorded(value?: string) {
  if (!value) return "Not punched";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not punched";
  return date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

function TimeField({
  label,
  icon,
  recorded,
  value,
  onChange,
}: {
  label: string;
  icon: React.ReactNode;
  recorded?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-slate-800">
        {icon}
        {label}
      </div>
      <p className="mb-2 text-[11px] text-slate-500">
        Recorded: <span className="font-semibold text-slate-700">{formatRecorded(recorded)}</span>
      </p>
      <div className="flex items-center gap-2">
        <input
          type="time"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`Corrected ${label} time`}
          className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={`Clear ${label}`}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

// Keyed by record so a half-filled form never carries over to another day.
export default function RegularizationModal(props: RegularizationModalProps) {
  return <RegularizationForm key={props.attendance?.id || "closed"} {...props} />;
}

function RegularizationForm({
  attendance,
  isOpen,
  onClose,
  onSuccess,
}: RegularizationModalProps) {
  const [requestedCheckIn, setRequestedCheckIn] = useState("");
  const [requestedCheckOut, setRequestedCheckOut] = useState("");
  const [requestedBreakMinutes, setRequestedBreakMinutes] = useState("");
  const [requestedLunchMinutes, setRequestedLunchMinutes] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const hasPauseChange = requestedBreakMinutes !== "" || requestedLunchMinutes !== "";
  const quickReasons = hasPauseChange ? PAUSE_REASONS : QUICK_REASONS;

  if (!isOpen || !attendance) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestedCheckIn && !requestedCheckOut && requestedBreakMinutes === "" && requestedLunchMinutes === "") {
      toast.error("Enter a corrected punch time or break/lunch duration");
      return;
    }
    if (!reason.trim()) {
      toast.error("Please provide a reason for regularization");
      return;
    }

    setLoading(true);
    try {
      const res = await correctionsApi.request({
        attendanceId: attendance.id,
        date: attendance.date,
        requestedCheckIn: toRequestedTimestamp(attendance.date, requestedCheckIn),
        requestedCheckOut: toRequestedTimestamp(attendance.date, requestedCheckOut),
        requestedBreakMinutes: requestedBreakMinutes === "" ? undefined : Number(requestedBreakMinutes),
        requestedLunchMinutes: requestedLunchMinutes === "" ? undefined : Number(requestedLunchMinutes),
        reason: reason.trim(),
      });

      if (res?.success) {
        toast.success("Regularization sent to your manager for approval");
        setRequestedCheckIn("");
        setRequestedCheckOut("");
        setRequestedBreakMinutes("");
        setRequestedLunchMinutes("");
        setReason("");
        onSuccess();
        onClose();
      } else {
        toast.error(res?.message || "Failed to submit regularization");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to submit request");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title="Fix attendance"
      description={<>For date: <span className="font-semibold text-slate-700">{formatDate(attendance.date)}</span></>}
      icon={<span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-indigo-100 bg-indigo-50 text-indigo-600"><Clock className="h-5 w-5" /></span>}
      size="lg"
      onClose={onClose}
      busy={loading}
      onSubmit={handleSubmit}
      footer={<>
        <button type="button" onClick={onClose} disabled={loading} className="min-h-11 rounded-xl px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50">Cancel</button>
        <SubmitButton className="w-full sm:w-auto" loading={loading} loadingText="Submitting…">Submit for approval</SubmitButton>
      </>}
    >
      <div className="space-y-4 text-slate-900">

        <ol aria-label="Approval workflow" className="grid grid-cols-3 gap-2 text-center text-[10px] font-semibold leading-4 sm:text-[11px]">
          <li className="flex min-h-12 items-center justify-center rounded-xl bg-indigo-50 px-2 py-2 text-indigo-700">1. Submit request</li>
          <li className="flex min-h-12 items-center justify-center rounded-xl bg-slate-100 px-2 py-2 text-slate-600">2. Manager reviews</li>
          <li className="flex min-h-12 items-center justify-center rounded-xl bg-slate-100 px-2 py-2 text-slate-600">3. Attendance updates</li>
        </ol>

        <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-600">
          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <span>
            {hasPauseChange ? "Enter the actual total pause minutes for the day. Your manager reviews the request before attendance changes." : "Missed a punch or the device recorded it incorrectly? Enter only the time that needs fixing. Your manager reviews the request before attendance changes."}
          </span>
        </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TimeField
              label="Punch In"
              icon={<LogIn className="h-4 w-4 text-emerald-600" />}
              recorded={attendance.checkIn}
              value={requestedCheckIn}
              onChange={setRequestedCheckIn}
            />
            <TimeField
              label="Punch Out"
              icon={<LogOut className="h-4 w-4 text-rose-600" />}
              recorded={attendance.checkOut}
              value={requestedCheckOut}
              onChange={setRequestedCheckOut}
            />
          </div>

          <section aria-labelledby="pause-correction-title" className="rounded-2xl border border-orange-100 bg-orange-50/60 p-4">
            <h4 id="pause-correction-title" className="text-sm font-semibold text-slate-900">Correct break time</h4>
            <p className="mt-1 text-xs leading-5 text-slate-600">Enter the actual total minutes for the day. Leave blank if it does not need correction. Approval updates attendance and worked hours; original break punch timestamps remain in the event history. For today’s open session, punch out first, then request the correction.</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Break minutes <span className="font-normal text-slate-500">(recorded: {Number(attendance.breakMinutes || 0)} min)</span>
                <input type="number" inputMode="numeric" min={0} max={1440} step={1} value={requestedBreakMinutes} onChange={(event) => setRequestedBreakMinutes(event.target.value)} placeholder="Actual total minutes" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100" />
              </label>
              <label className="text-xs font-semibold text-slate-700">Lunch minutes <span className="font-normal text-slate-500">(recorded: {Number(attendance.lunchMinutes || 0)} min)</span>
                <input type="number" inputMode="numeric" min={0} max={1440} step={1} value={requestedLunchMinutes} onChange={(event) => setRequestedLunchMinutes(event.target.value)} placeholder="Actual total minutes" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100" />
              </label>
            </div>
          </section>

          <div>
            <label htmlFor="attendance-correction-reason" className="mb-1.5 block text-[13px] font-medium text-slate-700">
              Reason <span className="text-rose-500">*</span>
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {quickReasons.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setReason(item)}
                  className={`min-h-8 rounded-full border px-2.5 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${reason === item ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:border-indigo-300"}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <textarea
              id="attendance-correction-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Add details for your manager..."
              className="w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
              required
            />
          </div>

      </div>
    </Modal>
  );
}

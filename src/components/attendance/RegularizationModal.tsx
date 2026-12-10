"use client";

import React, { useState } from "react";
import SubmitButton from "@/components/ui/SubmitButton";
import { correctionsApi } from "@/lib/api";
import { Attendance } from "@/types";
import { toast } from "sonner";
import { AlertCircle, ArrowRight, Clock, LogIn, LogOut, X } from "lucide-react";
import { motion } from "framer-motion";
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

export default function RegularizationModal({
  attendance,
  isOpen,
  onClose,
  onSuccess,
}: RegularizationModalProps) {
  const [requestedCheckIn, setRequestedCheckIn] = useState("");
  const [requestedCheckOut, setRequestedCheckOut] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen || !attendance) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestedCheckIn && !requestedCheckOut) {
      toast.error("Enter a corrected Punch In or Punch Out time");
      return;
    }
    if (requestedCheckIn && requestedCheckOut && requestedCheckOut <= requestedCheckIn) {
      toast.error("Punch Out must be later than Punch In");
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
        reason: reason.trim(),
      });

      if (res?.success) {
        toast.success("Regularization sent to your manager for approval");
        setRequestedCheckIn("");
        setRequestedCheckOut("");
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
    <Modal>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:max-h-[calc(100dvh-3rem)] sm:p-8"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-6 right-6 p-2 rounded-xl text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-6 pr-12">
          <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-200">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">Fix Attendance</h3>
            <p className="text-xs text-slate-500">
              For date: <span className="font-semibold text-slate-700">{formatDate(attendance.date)}</span>
            </p>
          </div>
        </div>

        <ol className="mb-5 flex items-center gap-2 text-[11px] font-semibold text-slate-500">
          <li className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">1 Correct time</li>
          <ArrowRight className="h-3 w-3" />
          <li className="rounded-full bg-slate-100 px-2.5 py-1">2 Manager approves</li>
          <ArrowRight className="h-3 w-3" />
          <li className="rounded-full bg-slate-100 px-2.5 py-1">3 Attendance updated</li>
        </ol>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 mb-5 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <span>
            Missed a punch or the device was late? Enter only the time(s) that need fixing. Your manager reviews it before attendance changes.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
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

          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1.5">
              Reason <span className="text-rose-500">*</span>
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setReason(item)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${reason === item ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:border-indigo-300"}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Add details for your manager..."
              className="w-full bg-white border border-slate-300 rounded-xl p-3 text-xs resize-none text-slate-900 placeholder:text-slate-400"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <SubmitButton loading={loading} loadingText="Submitting…">Submit for Approval</SubmitButton>
          </div>
        </form>
      </motion.div>
    </Modal>
  );
}

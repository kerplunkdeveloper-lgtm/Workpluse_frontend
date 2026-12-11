"use client";

import React, { useState } from "react";
import { CalendarClock, CheckCircle2, Loader2, UserX } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/ui/Modal";
import { onboardingApi } from "@/lib/api";
import { confetti } from "@/lib/confetti";
import { formatDate, todayLocalKey } from "@/lib/utils";

export type JoiningAction = "joined" | "reschedule" | "noshow";

export interface JoiningActionTarget {
  id: string;
  name: string;
  /** The date HR expects them to start, shown for context (YYYY-MM-DD or ISO). */
  joiningDate?: string | null;
}

const FIELD =
  "w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 ring-1 ring-slate-200 placeholder:text-slate-400 transition hover:ring-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500";

const errorOf = (error: any, fallback: string) => error?.response?.data?.message || error?.message || fallback;

/**
 * The three things HR can do once an offer is accepted and the person is waiting to join:
 * confirm they joined (creates the account and welcomes them), move the date, or record a no-show.
 */
export default function JoiningActionModal({
  action,
  target,
  onClose,
  onDone,
}: {
  action: JoiningAction;
  target: JoiningActionTarget;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = todayLocalKey();
  const [date, setDate] = useState(action === "joined" ? today : "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const copy = {
    joined: {
      title: "Mark as joined",
      description: `Confirm that ${target.name} has started.`,
      icon: <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="h-5 w-5" /></span>,
      submit: "Confirm and activate",
      tone: "bg-emerald-600 hover:bg-emerald-500",
    },
    reschedule: {
      title: "Reschedule joining date",
      description: `Pick a new start date for ${target.name}.`,
      icon: <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><CalendarClock className="h-5 w-5" /></span>,
      submit: "Reschedule and notify",
      tone: "bg-indigo-600 hover:bg-indigo-500",
    },
    noshow: {
      title: "Mark as no-show",
      description: `${target.name} did not join on the confirmed date.`,
      icon: <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose-50 text-rose-600"><UserX className="h-5 w-5" /></span>,
      submit: "Mark as no-show",
      tone: "bg-rose-600 hover:bg-rose-500",
    },
  }[action];

  const valid = action === "joined" ? Boolean(date) : action === "reschedule" ? Boolean(date) && reason.trim().length >= 3 : reason.trim().length >= 3;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      if (action === "joined") {
        const res = await onboardingApi.markJoined(target.id, { actualJoiningDate: date });
        if (!res?.success) throw new Error(res?.message || "Could not activate the account");
        toast.success(`${target.name} is now an employee. Login details were emailed and the team was welcomed.`);
        confetti({ particleCount: 80, spread: 70 });
      } else if (action === "reschedule") {
        const res = await onboardingApi.rescheduleJoining(target.id, { joiningDate: date, reason: reason.trim() });
        if (!res?.success) throw new Error(res?.message || "Could not reschedule");
        toast.success(`Joining moved to ${formatDate(date)}. ${target.name} was emailed.`);
      } else {
        const res = await onboardingApi.markNoShow(target.id, reason.trim());
        if (!res?.success) throw new Error(res?.message || "Could not mark no-show");
        toast.success(`${target.name} marked as no-show`);
      }
      onDone();
    } catch (error) {
      toast.error(errorOf(error, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      title={copy.title}
      description={copy.description}
      icon={copy.icon}
      size="md"
      busy={busy}
      onSubmit={submit}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={busy} className="h-10 rounded-xl px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
          <button type="submit" disabled={!valid || busy} className={`inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white transition disabled:opacity-60 ${copy.tone}`}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}{copy.submit}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {action === "joined" && (
          <>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600">Date they joined</span>
              <input type="date" required value={date} max={today} onChange={(e) => setDate(e.target.value)} className={FIELD} />
            </label>
            <ul className="space-y-1.5 rounded-xl bg-emerald-50 p-3.5 text-xs leading-5 text-emerald-900">
              <li>Creates the employee account with the details from the offer.</li>
              <li>Emails their login details when a new login is created.</li>
              <li>Posts a welcome card on everyone&apos;s dashboard for 24 hours.</li>
            </ul>
          </>
        )}

        {action === "reschedule" && (
          <>
            {target.joiningDate && <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">Current joining date: <strong className="text-slate-800">{formatDate(target.joiningDate)}</strong></p>}
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600">New joining date</span>
              <input type="date" required autoFocus value={date} min={today} onChange={(e) => setDate(e.target.value)} className={FIELD} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600">Reason (kept in the record, not emailed)</span>
              <textarea required rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Serving a longer notice period" className={FIELD} />
            </label>
            <p className="text-xs text-slate-500">The candidate gets an email with the new date, and joining reminders restart from it.</p>
          </>
        )}

        {action === "noshow" && (
          <>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600">What happened?</span>
              <textarea required autoFocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Did not report and is not reachable" className={FIELD} />
            </label>
            <p className="rounded-xl bg-rose-50 p-3 text-xs leading-5 text-rose-800">The candidate&apos;s portal link stops working and no account is created.</p>
          </>
        )}
      </div>
    </Modal>
  );
}

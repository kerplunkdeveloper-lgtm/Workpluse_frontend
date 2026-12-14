"use client";

import React from "react";
import { AlertCircle, ArrowRight, Check, Loader2, Truck } from "lucide-react";
import { StatusPill } from "./RequestDetailModal";
import { CATEGORY_ICON, CompanyRequest, categoryLabel, fmtShortDay, inr } from "./requestMeta";
import { TurnAction, dueNote, myAction } from "./requestBoard";

export type CardProps = {
  r: CompanyRequest;
  today: string;
  busy: boolean;
  onOpen: () => void;
  onAct: (request: CompanyRequest, action: TurnAction) => void;
};

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

const price = (r: CompanyRequest) => (r.finalCost !== null ? inr(r.finalCost) : r.indicativePrice ? `~${inr(r.indicativePrice)}` : "No price yet");

function Due({ r, today }: { r: CompanyRequest; today: string }) {
  const note = dueNote(r, today);
  if (!note) return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${note.tone === "late" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
      <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />{note.text}
    </span>
  );
}

function ActionButton({ r, busy, onAct, className = "" }: Pick<CardProps, "r" | "busy" | "onAct"> & { className?: string }) {
  const action = myAction(r);
  if (!action) return null;
  const Icon = busy ? Loader2 : action.kind === "order" ? Truck : action.kind === "cost" ? ArrowRight : Check;
  return (
    <button type="button" disabled={busy} onClick={() => onAct(r, action)} className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60 ${className}`}>
      <Icon className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />{action.label}
    </button>
  );
}

/** A board card. The column already says which stage it is in, so the card does not repeat it. */
export function BoardCard({ r, today, busy, onOpen, onAct }: CardProps) {
  const Icon = CATEGORY_ICON[r.category] || CATEGORY_ICON.OTHER;
  return (
    <li className={`rounded-2xl border bg-white p-3 ${r.priority === "URGENT" && r.status !== "DELIVERED" ? "border-rose-200" : "border-slate-200"}`}>
      <button type="button" onClick={onOpen} className="block w-full rounded-lg text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100">
        <span className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-400">
          <span className="inline-flex items-center gap-1.5"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{r.reference}</span>
          {r.priority === "URGENT" && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">Urgent</span>}
        </span>
        <span className="mt-1.5 block break-words text-sm font-semibold leading-snug text-slate-900">
          {r.particulars}{r.quantity > 1 && <span className="ml-1 font-normal text-slate-400">× {r.quantity}</span>}
        </span>
        <span className="mt-2 flex items-center gap-2">
          <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[10px] font-bold text-indigo-700">{initials(r.requesterName)}</span>
          <span className="min-w-0 truncate text-xs text-slate-600">{r.requesterName} · {r.team}</span>
        </span>
        <span className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">{r.deliveryDate ? `Delivery ${fmtShortDay(r.deliveryDate)}` : r.requiredBy ? `Needed ${fmtShortDay(r.requiredBy)}` : "No date"}</span>
          <span className={`tabular-nums ${r.finalCost !== null ? "font-semibold text-slate-800" : "text-slate-400"}`}>{price(r)}</span>
        </span>
        <span className="mt-2 block empty:hidden"><Due r={r} today={today} /></span>
      </button>
      <ActionButton r={r} busy={busy} onAct={onAct} className="mt-3 w-full" />
    </li>
  );
}

/** A full-width row for the list view. */
export function ListRow({ r, today, busy, onOpen, onAct }: CardProps) {
  const Icon = CATEGORY_ICON[r.category] || CATEGORY_ICON.OTHER;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 px-4 py-3 first:border-t-0 hover:bg-indigo-50/30">
      <button type="button" onClick={onOpen} className="flex grow basis-56 items-center gap-3 rounded-lg text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600"><Icon className="h-4.5 w-4.5" aria-hidden="true" /></span>
        <span className="min-w-0">
          <span className="block break-words text-sm font-semibold text-slate-900">
            {r.particulars}{r.quantity > 1 && <span className="ml-1 font-normal text-slate-400">× {r.quantity}</span>}
            {r.priority === "URGENT" && <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Urgent</span>}
          </span>
          <span className="block text-xs text-slate-500">{r.reference} · {r.requesterName} · {r.team} · {categoryLabel(r.category)}</span>
          <span className="mt-1 block empty:hidden"><Due r={r} today={today} /></span>
        </span>
      </button>
      <span className="w-40 text-xs text-slate-500">
        <StatusPill status={r.status} />
        <span className="mt-1 block">{r.deliveryDate ? `Delivery ${fmtShortDay(r.deliveryDate)}` : r.requiredBy ? `Needed ${fmtShortDay(r.requiredBy)}` : "No date"}</span>
      </span>
      <span className={`w-24 text-right text-sm tabular-nums ${r.finalCost !== null ? "font-semibold text-slate-900" : "text-slate-400"}`}>{price(r)}</span>
      <span className="flex w-36 justify-end"><ActionButton r={r} busy={busy} onAct={onAct} /></span>
    </li>
  );
}

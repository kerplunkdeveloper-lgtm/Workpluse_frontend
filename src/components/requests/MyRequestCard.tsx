"use client";

import React from "react";
import {
  AppWindow, Armchair, ArrowRight, Camera, Coffee, HardDrive, Laptop, Lightbulb, Mouse, Package,
  Printer, Smartphone, Wifi, type LucideIcon,
} from "lucide-react";
import { Tracker, StatusPill } from "./RequestDetailModal";
import { CompanyRequest, categoryLabel, fmtShortDay, inr } from "./requestMeta";

const CATEGORY_ICON: Record<string, LucideIcon> = {
  HARDWARE: Laptop, STORAGE_MEDIA: HardDrive, MOBILE_DEVICE: Smartphone, ACCESSORY: Mouse, SOFTWARE: AppWindow,
  FURNITURE: Armchair, CAMERA_VIDEO: Camera, AUDIO_LIGHTING: Lightbulb, NETWORK: Wifi, STATIONERY: Printer,
  PANTRY: Coffee, OTHER: Package,
};

/** Icon tile and "what happens next" band share one tone per stage so the card reads at a glance. */
const STAGE_TONE: Record<CompanyRequest["status"], { tile: string; band: string }> = {
  SUBMITTED: { tile: "bg-sky-50 text-sky-700", band: "bg-sky-50 text-sky-900" },
  UNDER_REVIEW: { tile: "bg-amber-50 text-amber-700", band: "bg-amber-50 text-amber-900" },
  APPROVED: { tile: "bg-indigo-50 text-indigo-700", band: "bg-indigo-50 text-indigo-900" },
  SCHEDULED: { tile: "bg-violet-50 text-violet-700", band: "bg-violet-50 text-violet-900" },
  ORDERED: { tile: "bg-emerald-50 text-emerald-700", band: "bg-emerald-50 text-emerald-900" },
  DELIVERED: { tile: "bg-slate-100 text-slate-600", band: "bg-slate-50 text-slate-700" },
  REJECTED: { tile: "bg-rose-50 text-rose-700", band: "bg-rose-50 text-rose-900" },
  CANCELLED: { tile: "bg-slate-100 text-slate-500", band: "bg-slate-50 text-slate-600" },
};

export default function MyRequestCard({ r, onOpen }: { r: CompanyRequest; onOpen: () => void }) {
  const Icon = CATEGORY_ICON[r.category] || Package;
  const tone = STAGE_TONE[r.status];
  const closed = ["REJECTED", "CANCELLED", "DELIVERED"].includes(r.status);
  const message = r.status === "REJECTED" && r.decisionNote ? `Reason: ${r.decisionNote}` : r.nextStep;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone.tile}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
            <p className="min-w-0 break-words text-base font-semibold leading-snug text-slate-900">
              {r.particulars}
              {r.quantity > 1 && <span className="ml-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 align-middle text-xs font-semibold text-slate-600">× {r.quantity}</span>}
            </p>
            <StatusPill status={r.status} />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
            <span className="font-medium text-slate-700">{r.reference}</span><span aria-hidden="true">·</span>
            <span>{categoryLabel(r.category)}</span><span aria-hidden="true">·</span>
            <span>Raised {fmtShortDay(r.createdAt)}</span>
            {r.priority === "URGENT" && <span className="ml-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">Urgent</span>}
          </p>
        </div>
      </div>

      {r.status !== "REJECTED" && r.status !== "CANCELLED" && <Tracker status={r.status} />}

      <div className={`rounded-xl px-3.5 py-2.5 text-sm ${tone.band}`}>
        <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">{closed ? "Outcome" : "What happens next"}</p>
        <p className="mt-0.5 break-words font-medium">{message}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {r.deliveryDate && !closed && <span className="font-medium text-violet-700">Expected delivery {fmtShortDay(r.deliveryDate)}</span>}
          {r.finalCost !== null && <span>Cost <span className="font-semibold text-slate-700">{inr(r.finalCost)}</span></span>}
          {r.requiredBy && !closed && <span>Needed by {fmtShortDay(r.requiredBy)}</span>}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-indigo-600 group-hover:gap-1.5">View details<ArrowRight className="h-3.5 w-3.5 transition-all" aria-hidden="true" /></span>
      </div>
    </button>
  );
}

"use client";
import SubmitButton from "@/components/ui/SubmitButton";

import React, { useCallback, useEffect, useState } from "react";
import { Check, CheckCircle2, ExternalLink, Loader2, MessageSquareMore, RotateCcw, Truck, X } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/ui/Modal";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import { confirmDialog } from "@/components/ui/confirmDialog";
import { companyRequestsApi } from "@/lib/api";
import {
  CompanyRequest, EVENT_LABEL, STATUS_META, categoryLabel, dayInput, errorMessage, fmtDay, fmtWhen, inr,
} from "./requestMeta";

const inputClass = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100";
const secondary = "inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60";

export function StatusPill({ status }: { status: CompanyRequest["status"] }) {
  const meta = STATUS_META[status];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${meta.tone}`}>{meta.label}</span>;
}

const STEP_EVENTS = [
  { title: "Request raised", waiting: "", action: "SUBMITTED" },
  { title: "Team lead approval", waiting: "Waiting for a decision", action: "APPROVED" },
  { title: "Cost and delivery date", waiting: "Admin or finance adds these", action: "PLANNED" },
  { title: "Order placed", waiting: "Admin or finance places the order", action: "ORDERED" },
  { title: "Delivered", waiting: "Confirmed on arrival", action: "DELIVERED" },
];

/** The whole workflow top to bottom, with who did each step and when. */
function Progress({ r }: { r: CompanyRequest }) {
  const events = r.events || [];
  const closing = events.find((event) => event.action === "REJECTED" || event.action === "CANCELLED");
  const closed = r.status === "REJECTED" || r.status === "CANCELLED";
  // Steps finished so far; the one after them is in progress.
  const completed = closed ? 1 : STATUS_META[r.status].step + 1;
  const steps = closed
    ? [STEP_EVENTS[0], { title: r.status === "REJECTED" ? "Rejected" : "Cancelled", waiting: "", action: r.status }]
    : STEP_EVENTS;

  return (
    <ol aria-label="Request progress">
      {steps.map((step, index) => {
        const stopped = closed && index === 1;
        const done = index < completed;
        const current = !closed && index === completed;
        const event = stopped ? closing : events.find((item) => item.action === step.action);
        return (
          <li key={step.title} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${stopped ? "bg-rose-600 text-white" : done ? "bg-emerald-600 text-white" : current ? "bg-indigo-600 text-white ring-4 ring-indigo-100" : "bg-slate-100 text-slate-400"}`}>
                {stopped ? <X className="h-3.5 w-3.5" /> : done ? <Check className="h-3.5 w-3.5" /> : index + 1}
              </span>
              {index < steps.length - 1 && <span aria-hidden="true" className={`my-1 w-0.5 flex-1 ${index < completed - 1 ? "bg-emerald-500" : "bg-slate-200"}`} />}
            </div>
            <div className={`min-w-0 flex-1 pt-1 ${index < steps.length - 1 ? "pb-4" : ""}`}>
              <p className={`text-sm font-semibold ${done || current || stopped ? "text-slate-900" : "text-slate-400"}`}>{step.title}</p>
              {event ? (
                <p className="text-xs text-slate-500">{event.actorName || "System"} · {fmtWhen(event.createdAt)}</p>
              ) : (
                <p className="text-xs text-slate-400">{done ? "Skipped" : step.waiting}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-900">{children}</dd>
    </div>
  );
}

export default function RequestDetailModal({ id, onClose, onChanged, onRaiseAgain }: { id: string; onClose: () => void; onChanged: () => void; onRaiseAgain: (request: CompanyRequest) => void }) {
  const [request, setRequest] = useState<CompanyRequest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [cost, setCost] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [vendor, setVendor] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await companyRequestsApi.get(id);
      const data: CompanyRequest = response.data;
      setRequest(data);
      setCost(String(data.finalCost ?? data.indicativePrice ?? ""));
      setDeliveryDate(dayInput(data.deliveryDate) || dayInput(data.requiredBy));
      setVendor(data.vendor || "");
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessage(error, "This request could not be loaded."));
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, action: () => Promise<unknown>, success: string) => {
    setBusy(key);
    setFormError(null);
    try {
      await action();
      toast.success(success);
      setNote("");
      onChanged();
      await load();
    } catch (error) {
      setFormError(errorMessage(error, "That did not work. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  const reject = () => {
    if (!note.trim()) { setFormError("Add a short reason so the requester understands the decision."); return; }
    void run("reject", () => companyRequestsApi.decide(id, { decision: "REJECT", note }), "Request rejected");
  };
  const savePlan = () => {
    if (!cost || !(Number(cost.replace(/,/g, "")) >= 0)) { setFormError("Enter the total cost for all units."); return; }
    if (!deliveryDate) { setFormError("Choose the expected delivery date."); return; }
    void run("plan", () => companyRequestsApi.plan(id, { finalCost: cost, deliveryDate, vendor }), "Cost and delivery date saved");
  };
  const cancel = async () => {
    if (!(await confirmDialog({ title: "Cancel this request?", message: "You can raise it again later.", confirmLabel: "Cancel request" }))) return;
    void run("cancel", () => companyRequestsApi.cancel(id), "Request cancelled");
  };

  const r = request;
  const closed = r?.status === "REJECTED" || r?.status === "CANCELLED";
  const hasAction = r && (r.canDecide || r.canPlan || r.canMarkOrdered || r.canMarkDelivered || r.canCancel);
  // Once costed, the price fields are a correction, so they stay folded behind the next step.
  const costFields = r && (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-slate-600">Total cost (all {r.quantity} unit{r.quantity === 1 ? "" : "s"})
          <div className="relative mt-1"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">₹</span><input inputMode="decimal" className={`${inputClass} pl-7`} value={cost} onChange={(e) => setCost(e.target.value)} /></div>
        </label>
        <label className="text-xs font-medium text-slate-600">Delivery date<input type="date" className={`${inputClass} mt-1`} value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} /></label>
      </div>
      <label className="block text-xs font-medium text-slate-600">Vendor (optional)<input className={`${inputClass} mt-1`} value={vendor} onChange={(e) => setVendor(e.target.value)} maxLength={120} placeholder="e.g. Amazon Business" /></label>
      <SubmitButton type="button" disabled={Boolean(busy)} loading={busy === "plan"} loadingText="Saving…" onClick={savePlan}>Save cost &amp; date</SubmitButton>
    </div>
  );

  return (
    <Modal
      title={r ? <span>{r.particulars} <span className="font-normal text-slate-400">× {r.quantity}</span></span> : "Request"}
      description={r ? `${r.reference} · raised by ${r.requesterName} (${r.team})` : undefined}
      size="lg"
      placement="right"
      busy={Boolean(busy)}
      onClose={onClose}
    >
      {loadError ? (
        <div role="alert" className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-800">{loadError} <button className="ml-2 font-semibold underline" onClick={() => void load()}>Try again</button></div>
      ) : !r ? (
        <div className="space-y-3" aria-busy="true"><div className="h-10 animate-pulse rounded-xl bg-slate-100" /><div className="h-32 animate-pulse rounded-xl bg-slate-100" /></div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={r.status} />
            {r.priority === "URGENT" && <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">Urgent</span>}
            <p className="w-full text-sm text-slate-600">{r.nextStep}</p>
          </div>

          {r.decisionNote && (
            <div className="flex gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><MessageSquareMore className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><span><b className="font-semibold">Note from approver:</b> {r.decisionNote}</span></div>
          )}

          {hasAction && (
            <section className="space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4" aria-label="Actions">
              {r.canDecide && (
                <>
                  <p className="text-sm font-semibold text-slate-900">Your decision</p>
                  <textarea rows={2} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the requester (required if you reject)" maxLength={500} aria-label="Decision note" />
                  <div className="flex flex-wrap gap-2">
                    <SubmitButton type="button" disabled={Boolean(busy)} loading={busy === "approve"} loadingText="Approving…" icon={<Check className="h-4 w-4" />} onClick={() => void run("approve", () => companyRequestsApi.decide(id, { decision: "APPROVE", note }), "Request approved")}>Approve</SubmitButton>
                    {r.status === "SUBMITTED" && <button disabled={Boolean(busy)} onClick={() => void run("review", () => companyRequestsApi.decide(id, { decision: "REVIEW", note }), "Marked under review")} className={secondary}>Mark under review</button>}
                    <button disabled={Boolean(busy)} onClick={reject} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60">{busy === "reject" ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}Reject</button>
                  </div>
                </>
              )}

              {r.canPlan && r.status === "APPROVED" && (
                <>
                  <p className="text-sm font-semibold text-slate-900">Add cost and delivery date</p>
                  {costFields}
                </>
              )}

              {(r.canMarkOrdered || r.canMarkDelivered) && (
                <>
                  <p className="text-sm font-semibold text-slate-900">Next step</p>
                  <div className="flex flex-wrap gap-2">
                    {r.canMarkOrdered && <SubmitButton type="button" disabled={Boolean(busy)} loading={busy === "ordered"} loadingText="Updating…" icon={<Truck className="h-4 w-4" />} onClick={() => void run("ordered", () => companyRequestsApi.advance(id, { to: "ORDERED" }), "Marked as ordered")}>Mark as ordered</SubmitButton>}
                    {r.canMarkDelivered && <button disabled={Boolean(busy)} onClick={() => void run("delivered", () => companyRequestsApi.advance(id, { to: "DELIVERED" }), "Marked as delivered")} className={secondary}><CheckCircle2 className="h-4 w-4" />Mark as delivered</button>}
                  </div>
                </>
              )}

              {r.canPlan && r.status !== "APPROVED" && (
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium text-indigo-700">Change cost, date or vendor</summary>
                  <div className="mt-3">{costFields}</div>
                </details>
              )}

              {r.canCancel && (
                <button disabled={Boolean(busy)} onClick={() => void cancel()} className="text-sm font-medium text-rose-700 hover:underline disabled:opacity-60">Cancel this request</button>
              )}
              {formError && <p role="alert" className="text-sm font-medium text-rose-600">{formError}</p>}
            </section>
          )}

          {r.isOwner && closed && (
            <button type="button" onClick={() => onRaiseAgain(r)} className={secondary}><RotateCcw className="h-4 w-4" />Raise it again</button>
          )}

          <section aria-label="Progress" className="rounded-2xl border border-slate-200 p-4">
            <Progress r={r} />
          </section>

          <dl className="grid gap-4 rounded-2xl border border-slate-200 p-4 sm:grid-cols-2">
            <Row label="Category">{categoryLabel(r.category)}</Row>
            <Row label="Type">{r.requestType.charAt(0) + r.requestType.slice(1).toLowerCase()}</Row>
            <Row label="Required by">{fmtDay(r.requiredBy)}</Row>
            <Row label="Delivery date">{fmtDay(r.deliveryDate)}</Row>
            <Row label="Indicative price">{inr(r.indicativePrice)}</Row>
            <Row label="Total cost (final)">{inr(r.finalCost)}</Row>
            <Row label="Vendor">{r.vendor || "—"}</Row>
            <Row label="Reference">{r.referenceUrl ? <a href={r.referenceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline">Open link <ExternalLink className="h-3 w-3" /></a> : "—"}</Row>
            <div className="sm:col-span-2"><Row label="Purpose">{r.justification}</Row></div>
            {r.specification && <div className="sm:col-span-2"><Row label="Specific configuration">{r.specification}</Row></div>}
            {r.referenceImageUrl && (
              <div className="sm:col-span-2">
                <Row label="Product photo">
                  <AuthenticatedImage src={r.referenceImageUrl} alt={`Reference photo for ${r.particulars}`} className="mt-1 max-h-64 rounded-xl border border-slate-200 object-contain" fallback={<span className="text-slate-500">The photo could not be loaded.</span>} />
                </Row>
              </div>
            )}
          </dl>

          <details className="rounded-2xl border border-slate-200 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">Activity log ({(r.events || []).length})</summary>
            <ol className="mt-3 space-y-2">
              {(r.events || []).map((event) => (
                <li key={event.id} className="text-sm">
                  <span className="font-medium text-slate-900">{EVENT_LABEL[event.action] || event.action}</span>
                  <span className="text-slate-500"> · {event.actorName || "System"} · {fmtWhen(event.createdAt)}</span>
                  {event.note && <p className="text-xs text-slate-600">{event.note}</p>}
                </li>
              ))}
            </ol>
          </details>
        </div>
      )}
    </Modal>
  );
}

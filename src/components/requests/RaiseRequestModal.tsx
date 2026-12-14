"use client";

import React, { useEffect, useMemo, useState } from "react";
import SubmitButton from "@/components/ui/SubmitButton";
import { Minus, PackagePlus, Paperclip, Plus, X } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/ui/Modal";
import { companyRequestsApi } from "@/lib/api";
import { CATEGORIES, CompanyRequest, ITEM_SUGGESTIONS, categoryLabel, errorMessage } from "./requestMeta";

const PRIORITIES = [
  { value: "LOW", label: "Low", hint: "Can wait" },
  { value: "NORMAL", label: "Normal", hint: "Needed soon" },
  { value: "URGENT", label: "Urgent", hint: "Blocking my work" },
];
const TYPES = [
  { value: "NEW", label: "New" },
  { value: "REPLACEMENT", label: "Replacement" },
  { value: "REPAIR", label: "Repair" },
];

const inputClass = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100";

function Field({ label, hint, error, optional, children }: { label: string; hint?: string; error?: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label className="mb-1.5 block text-[13px] font-medium text-slate-700">
        {label} {optional ? <span className="font-normal text-slate-400">(optional)</span> : <span className="text-rose-500">*</span>}
      </label>
      {children}
      {error ? <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{error}</p> : hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function Chips({ options, value, onChange, label }: { options: { value: string; label: string }[]; value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${value === option.value ? "border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-100" : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300"}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** `initial` pre-fills the form from a rejected or cancelled request. The date and photo are chosen again. */
export default function RaiseRequestModal({ onClose, onCreated, initial }: { onClose: () => void; onCreated: () => void; initial?: CompanyRequest | null }) {
  const [category, setCategory] = useState(initial?.category ?? "");
  const [particulars, setParticulars] = useState(initial?.particulars ?? "");
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const [requiredBy, setRequiredBy] = useState("");
  const [priority, setPriority] = useState<string>(initial?.priority ?? "NORMAL");
  const [requestType, setRequestType] = useState<string>(initial?.requestType ?? "NEW");
  const [specification, setSpecification] = useState(initial?.specification ?? "");
  const [justification, setJustification] = useState(initial?.justification ?? "");
  const [indicativePrice, setIndicativePrice] = useState(String(initial?.indicativePrice ?? ""));
  const [referenceUrl, setReferenceUrl] = useState(initial?.referenceUrl ?? "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const suggestions = ITEM_SUGGESTIONS[category] || [];
  const today = useMemo(() => new Date().toLocaleDateString("en-CA"), []);
  const entryDate = useMemo(() => new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }), []);

  useEffect(() => {
    if (!photo) { setPhotoPreview(null); return undefined; }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const choosePhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // lets the same file be picked again after removing it
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setErrors((current) => ({ ...current, photo: "Choose a JPG, PNG or WebP photo." }));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrors((current) => ({ ...current, photo: "That photo is over 5 MB. Choose a smaller one." }));
      return;
    }
    setErrors((current) => { const { photo: _removed, ...rest } = current; return rest; });
    setPhoto(file);
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (!category) next.category = "Pick the closest category.";
    if (!particulars.trim()) next.particulars = "Tell us what you need, for example “27-inch monitor”.";
    if (!justification.trim()) next.justification = "A short reason helps your team lead approve quickly.";
    if (requiredBy && requiredBy < today) next.requiredBy = "Choose today or a later date.";
    if (indicativePrice && !(Number(indicativePrice.replace(/,/g, "")) >= 0)) next.indicativePrice = "Enter a number, for example 9500.";
    if (referenceUrl && !/^https?:\/\/\S+$/i.test(referenceUrl.trim())) next.referenceUrl = "Paste a full link starting with https://";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !validate()) return;
    setSaving(true);
    try {
      const form = new FormData();
      const fields: Record<string, string> = {
        category, particulars, quantity: String(quantity), requiredBy, priority, requestType,
        specification, justification, indicativePrice, referenceUrl: referenceUrl.trim(),
      };
      Object.entries(fields).forEach(([key, value]) => { if (value) form.append(key, value); });
      if (photo) form.append("referenceImage", photo);
      const response = await companyRequestsApi.create(form);
      toast.success(`${response?.data?.reference || "Request"} sent to your team lead for approval`);
      onCreated();
      onClose();
    } catch (error) {
      toast.error(errorMessage(error, "The request could not be submitted. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Raise a request"
      description="Tell us what you need. Your team lead approves it, then admin arranges it."
      icon={<div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-2.5 text-indigo-600"><PackagePlus className="h-5 w-5" /></div>}
      size="xl"
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <p className="mr-auto self-center text-xs text-slate-500">Goes to your team lead for approval</p>
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
          <SubmitButton loading={saving} loadingText="Submitting…">Submit request</SubmitButton>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="Category" error={errors.category}>
          <Chips label="Category" options={CATEGORIES} value={category} onChange={setCategory} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-[1fr_170px]">
          <Field label="What do you need?" error={errors.particulars}>
            <input className={inputClass} value={particulars} onChange={(e) => setParticulars(e.target.value)} maxLength={160} placeholder={suggestions[0] ? `e.g. ${suggestions[0]}` : "Type the item name"} />
            {category && suggestions.length > 0 && (
              <div className="mt-2" role="group" aria-label="Suggested items">
                <p className="mb-1 text-[11px] font-medium text-slate-500">Quick picks for {categoryLabel(category)} — or type your own</p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => { setParticulars(item); setErrors((current) => { const { particulars: _removed, ...rest } = current; return rest; }); }}
                      className={`rounded-full border px-2.5 py-1 text-xs transition ${particulars === item ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700"}`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!category && <p className="mt-1 text-xs text-slate-500">Pick a category above to see quick picks.</p>}
          </Field>
          <Field label="Quantity">
            <div className="flex h-[42px] items-center justify-between rounded-xl border border-slate-300 bg-white px-1">
              <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity((q) => Math.max(1, q - 1))} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Minus className="h-4 w-4" /></button>
              <span className="min-w-8 text-center text-sm font-semibold" aria-live="polite">{quantity}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => setQuantity((q) => Math.min(1000, q + 1))} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Plus className="h-4 w-4" /></button>
            </div>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Entry date" hint="Filled in automatically">
            <input className={`${inputClass} bg-slate-100 text-slate-500`} value={entryDate} readOnly tabIndex={-1} />
          </Field>
          <Field label="Required by" optional error={errors.requiredBy} hint="Admin will confirm the actual delivery date">
            <input type="date" min={today} className={inputClass} value={requiredBy} onChange={(e) => setRequiredBy(e.target.value)} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="How soon?">
            <Chips label="Priority" options={PRIORITIES.map((p) => ({ value: p.value, label: p.label }))} value={priority} onChange={setPriority} />
            <p className="mt-1 text-xs text-slate-500">{PRIORITIES.find((p) => p.value === priority)?.hint}</p>
          </Field>
          <Field label="Type">
            <Chips label="Type" options={TYPES} value={requestType} onChange={setRequestType} />
          </Field>
        </div>

        <Field label="Specific configuration" optional hint="Size, model, speed, colour — anything that helps buy the right one">
          <textarea rows={3} className={`${inputClass} resize-y`} value={specification} onChange={(e) => setSpecification(e.target.value)} maxLength={1500} placeholder="e.g. 2 TB portable SSD, USB-C, minimum 1,000 MB/s read speed" />
        </Field>

        <Field label="Purpose / justification" error={errors.justification}>
          <input className={inputClass} value={justification} onChange={(e) => setJustification(e.target.value)} maxLength={500} placeholder="e.g. Current drive is full; archiving 2026 shoot footage" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Indicative price" optional error={errors.indicativePrice} hint="Your rough estimate for the whole request. Admin fixes the final cost.">
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">₹</span>
              <input inputMode="decimal" className={`${inputClass} pl-7`} value={indicativePrice} onChange={(e) => setIndicativePrice(e.target.value)} placeholder="9,500" />
            </div>
          </Field>
          <Field label="Reference link" optional error={errors.referenceUrl} hint="A product page that shows what you mean">
            <input type="url" className={inputClass} value={referenceUrl} onChange={(e) => setReferenceUrl(e.target.value)} placeholder="https://…" />
          </Field>
        </div>

        <Field label="Product photo" optional error={errors.photo} hint="JPG, PNG or WebP, up to 5 MB. A photo or screenshot helps buy the right item.">
          {photo && photoPreview ? (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoPreview} alt="Selected product photo" className="h-16 w-16 rounded-lg object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{photo.name}</p>
                <p className="text-xs text-slate-500">{(photo.size / 1024).toFixed(0)} KB</p>
              </div>
              <button type="button" onClick={() => setPhoto(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600" aria-label="Remove photo"><X className="h-4 w-4" /></button>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-4 text-sm font-medium text-slate-600 transition hover:border-indigo-400 hover:bg-indigo-50/40 focus-within:ring-4 focus-within:ring-indigo-100">
              <Paperclip className="h-4 w-4" />Attach a photo
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={choosePhoto} />
            </label>
          )}
        </Field>
      </div>
    </Modal>
  );
}

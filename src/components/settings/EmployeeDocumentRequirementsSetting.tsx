"use client";

import { useEffect, useState } from "react";
import { FileCheck2, Loader2, Save, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { orgApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const DOCUMENTS = [
  ["AADHAAR", "Aadhaar Card"],
  ["PAN", "PAN Card"],
  ["PASSPORT", "Passport"],
  ["DRIVING_LICENCE", "Driving Licence"],
  ["EDUCATION_CERTIFICATE", "Education Certificate"],
  ["EXPERIENCE_LETTER", "Experience / Relieving Letter"],
  ["OFFER_LETTER", "Offer Letter"],
  ["EMPLOYMENT_CONTRACT", "Employment Contract"],
  ["BANK_DOCUMENT", "Bank Document"],
  ["OTHER", "Other Document"],
] as const;

export default function EmployeeDocumentRequirementsSetting() {
  const { role } = useAuth();
  const [selected, setSelected] = useState<string[]>([]);
  const [customDocuments, setCustomDocuments] = useState<Array<{ type: string; label: string; description: string; hasExpiry: boolean }>>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newHasExpiry, setNewHasExpiry] = useState(false);
  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    orgApi.get().then((res) => {
      setSelected(res?.data?.mandatoryEmployeeDocuments || []);
      setCustomDocuments(res?.data?.customEmployeeDocuments || []);
    }).catch(() => toast.error("Could not load document requirements.")).finally(() => setLoading(false));
  }, []);

  const toggle = (type: string) => setSelected((current) => current.includes(type) ? current.filter((item) => item !== type) : [...current, type]);

  const save = async () => {
    setSaving(true);
    try {
      await orgApi.update({ mandatoryEmployeeDocuments: selected, customEmployeeDocuments: customDocuments });
      toast.success("Document requirements saved");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Could not save document requirements.");
    } finally {
      setSaving(false);
    }
  };

  const addCustomDocument = () => {
    const label = newLabel.trim();
    if (!label) return toast.error("Enter a document name");
    const type = `CUSTOM_${label.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")}`;
    if (customDocuments.some((item) => item.type === type)) return toast.error("A document with this name already exists");
    setCustomDocuments((current) => [...current, { type, label, description: "Custom employee document", hasExpiry: newHasExpiry }]);
    setSelected((current) => [...current, type]);
    setNewLabel("");
    setNewHasExpiry(false);
    setCustomFormOpen(false);
  };

  const canCreateCustom = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN";

  return (
    <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8" aria-labelledby="employee-document-requirements-title">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-indigo-50 p-2.5 text-indigo-600"><FileCheck2 className="h-5 w-5" /></div>
          <div>
            <h3 id="employee-document-requirements-title" className="text-base font-semibold text-slate-900">Mandatory employee documents</h3>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">Select which document slots are required for every employee. The checklist, compliance dashboard and missing-document reports use this setting.</p>
          </div>
        </div>
        <button type="button" onClick={() => void save()} disabled={loading || saving} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60">
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save requirements
        </button>
      </div>
      {loading ? <div className="space-y-2 py-2" aria-busy="true" aria-label="Loading document options">{[0, 1, 2, 3].map((item) => <div key={item} className="skeleton-shimmer h-12 rounded-xl" />)}</div> : (
        <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {DOCUMENTS.map(([type, label]) => {
            const mandatory = selected.includes(type);
            return <label key={type} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-sm transition ${mandatory ? "border-indigo-200 bg-indigo-50/60" : "border-slate-200 bg-slate-50/40 hover:border-slate-300"}`}>
              <span className="font-semibold text-slate-800">{label}</span>
              <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500"><input type="checkbox" checked={mandatory} onChange={() => toggle(type)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" /> Mandatory</span>
            </label>;
          })}
          {customDocuments.map((document) => {
            const mandatory = selected.includes(document.type);
            return <div key={document.type} className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-sm transition ${mandatory ? "border-indigo-200 bg-indigo-50/60" : "border-slate-200 bg-slate-50/40"}`}><button type="button" onClick={() => toggle(document.type)} className="min-w-0 flex-1 text-left"><span className="block truncate font-semibold text-slate-800">{document.label}</span><span className="text-[11px] text-slate-500">Custom document{document.hasExpiry ? " · expiry tracked" : ""}</span></button><div className="flex items-center gap-2"><label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500"><input type="checkbox" checked={mandatory} onChange={() => toggle(document.type)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" /> Mandatory</label>{canCreateCustom && <button type="button" onClick={() => { setCustomDocuments((current) => current.filter((item) => item.type !== document.type)); setSelected((current) => current.filter((item) => item !== document.type)); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title={`Remove ${document.label}`}><Trash2 className="h-3.5 w-3.5" /></button>}</div></div>;
          })}
        </div>
      )}
      {canCreateCustom && !loading && <div className="mt-4 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/30 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold text-slate-800">Need another document?</p><p className="text-[11px] text-slate-500">Create a custom requirement for your organization.</p></div><button type="button" onClick={() => setCustomFormOpen((open) => !open)} className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"><Plus className="h-3.5 w-3.5" /> New custom document</button></div>{customFormOpen && <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end"><label className="text-xs font-semibold text-slate-700">Document name<input value={newLabel} onChange={(event) => setNewLabel(event.target.value)} placeholder="e.g. Police verification" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-indigo-500" maxLength={80} /></label><label className="flex items-center gap-2 pb-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={newHasExpiry} onChange={(event) => setNewHasExpiry(event.target.checked)} className="h-4 w-4 accent-indigo-600" /> Has expiry</label><button type="button" onClick={addCustomDocument} className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800">Add document</button></div>}</div>}
      <p className="mt-4 text-[11px] text-slate-500">Only Company Admin can create or remove custom document types. HR and Managers can use the configured checklist according to their access.</p>
    </section>
  );
}

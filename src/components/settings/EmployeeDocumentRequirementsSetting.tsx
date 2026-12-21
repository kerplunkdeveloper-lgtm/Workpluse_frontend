"use client";

import { useEffect, useState } from "react";
import { FileCheck2, Loader2, Save, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { orgApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { SettingsCard, Switch, inputClass, primaryButtonClass, secondaryButtonClass } from "@/components/settings/SettingsUI";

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

const toPoints = (value: string | number) => Math.min(100, Math.max(0, Math.round(Number(value) || 0)));

export default function EmployeeDocumentRequirementsSetting() {
  const { role } = useAuth();
  const [selected, setSelected] = useState<string[]>([]);
  const [customDocuments, setCustomDocuments] = useState<Array<{ type: string; label: string; description: string; hasExpiry: boolean; kpiPoints?: number }>>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newHasExpiry, setNewHasExpiry] = useState(false);
  const [newKpiPoints, setNewKpiPoints] = useState("");
  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);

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

  // Saves straight away, so the new document exists for employees as soon as this button is pressed.
  const addCustomDocument = async () => {
    const label = newLabel.trim();
    if (!label) return toast.error("Enter a document name");
    const points = toPoints(newKpiPoints);
    const slug = label.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    // A name with no English letters or digits (for example Tamil only) still needs a valid key.
    const type = `CUSTOM_${slug || Date.now().toString(36).toUpperCase()}`;
    if (customDocuments.some((item) => item.type === type || item.label.toLowerCase() === label.toLowerCase())) return toast.error("A document with this name already exists");
    const nextCustom = [...customDocuments, { type, label, description: points ? "Skill document" : "Custom employee document", hasExpiry: newHasExpiry, kpiPoints: points }];
    // Skill documents are optional extras that earn KPI points; an ordinary custom document is required from everyone.
    const nextSelected = points ? selected : [...selected, type];
    setAdding(true);
    try {
      await orgApi.update({ mandatoryEmployeeDocuments: nextSelected, customEmployeeDocuments: nextCustom });
      setCustomDocuments(nextCustom);
      setSelected(nextSelected);
      setNewLabel("");
      setNewHasExpiry(false);
      setNewKpiPoints("");
      setCustomFormOpen(false);
      toast.success(points ? `${label} added as a skill document (+${points} KPI points). Employees can upload it now.` : `${label} added. Employees can upload it now.`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Could not add this document. Please try again.");
    } finally {
      setAdding(false);
    }
  };

  const canCreateCustom = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN";

  const tile = (mandatory: boolean) =>
    `flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${mandatory ? "border-indigo-300 bg-indigo-50" : "border-slate-200 bg-white hover:border-slate-300"}`;

  return (
    <SettingsCard
      id="documents"
      icon={<FileCheck2 className="h-5 w-5" />}
      title="Mandatory employee documents"
      description="Choose the documents every employee must provide. The checklist, compliance dashboard and missing-document reports use this setting."
      meta={!loading && <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{selected.length} mandatory</span>}
      footer={
        <button type="button" onClick={() => void save()} disabled={loading || saving} className={primaryButtonClass}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save requirements
        </button>
      }
    >
      {loading ? <div className="space-y-2" aria-busy="true" aria-label="Loading document options">{[0, 1, 2, 3].map((item) => <div key={item} className="skeleton-shimmer h-14 rounded-xl" />)}</div> : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {DOCUMENTS.map(([type, label]) => {
            const mandatory = selected.includes(type);
            return (
              <div key={type} className={tile(mandatory)}>
                <span className="text-sm font-semibold text-slate-800">{label}</span>
                <Switch label={`${label} is mandatory`} checked={mandatory} onChange={() => toggle(type)} />
              </div>
            );
          })}
          {customDocuments.map((document) => {
            const mandatory = selected.includes(document.type);
            return (
              <div key={document.type} className={tile(mandatory)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800">{document.label}</span>
                  <span className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span>{document.kpiPoints ? "Skill" : "Custom"}{document.hasExpiry ? " · expiry tracked" : ""}</span>
                    {canCreateCustom && (
                      <label className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        KPI +
                        <input type="number" min={0} max={100} aria-label={`KPI points for ${document.label}`} value={document.kpiPoints ?? 0} onChange={(event) => setCustomDocuments((current) => current.map((item) => item.type === document.type ? { ...item, kpiPoints: toPoints(event.target.value) } : item))} className="w-14 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-800" />
                      </label>
                    )}
                    {!canCreateCustom && document.kpiPoints ? <span className="font-semibold text-emerald-700">+{document.kpiPoints} KPI</span> : null}
                  </span>
                </span>
                {canCreateCustom && <button type="button" onClick={() => { setCustomDocuments((current) => current.filter((item) => item.type !== document.type)); setSelected((current) => current.filter((item) => item !== document.type)); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${document.label}`} title={`Remove ${document.label}`}><Trash2 className="h-4 w-4" /></button>}
                <Switch label={`${document.label} is mandatory`} checked={mandatory} onChange={() => toggle(document.type)} />
              </div>
            );
          })}
        </div>
      )}
      {canCreateCustom && !loading && (
        <div className="mt-4 rounded-xl border border-dashed border-indigo-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-800">Need another document?</p>
              <p className="text-xs text-slate-500">Only Company Admins can add or remove custom types.</p>
            </div>
            <button type="button" aria-expanded={customFormOpen} onClick={() => setCustomFormOpen((open) => !open)} className={secondaryButtonClass}><Plus className="h-3.5 w-3.5" /> New custom document</button>
          </div>
          {customFormOpen && (
            <div className="mt-4 space-y-3">
              <input aria-label="Document name" value={newLabel} onChange={(event) => setNewLabel(event.target.value)} placeholder="Document name, e.g. Police verification" className={inputClass} maxLength={80} />
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700">Skill document? KPI points added when HR verifies it <span className="font-normal text-slate-400">(leave empty for an ordinary document)</span></span>
                <input type="number" min={0} max={100} inputMode="numeric" aria-label="KPI points" value={newKpiPoints} onChange={(event) => setNewKpiPoints(event.target.value)} placeholder="e.g. 5" className={inputClass} />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-700"><Switch label="Document has an expiry date" checked={newHasExpiry} onChange={setNewHasExpiry} /> Has expiry date</span>
                <button type="button" onClick={() => void addCustomDocument()} disabled={adding} className={primaryButtonClass}>{adding && <Loader2 className="h-4 w-4 animate-spin" />}Add document</button>
              </div>
            </div>
          )}
        </div>
      )}
    </SettingsCard>
  );
}

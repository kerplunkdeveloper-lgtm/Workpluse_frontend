"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Loader2, Plus, RotateCcw, Save, Upload, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { orgApi } from "@/lib/api";
import AuthenticatedImage, { invalidateAuthenticatedImage } from "@/components/ui/AuthenticatedImage";
import { useAuth } from "@/context/AuthContext";

type Templates = Record<string, any>;
const TYPES = [
  ["FF_STATEMENT", "Full & Final Statement"],
  ["CLEARANCE_CERTIFICATE", "No-Dues Certificate"],
  ["RELIEVING_LETTER", "Relieving Letter"],
  ["EXPERIENCE_LETTER", "Experience Certificate"],
] as const;

const fieldLabels: Record<string, string> = {
  title: "Document title",
  subtitle: "Subtitle",
  paymentMode: "Payment mode",
  introduction: "Introduction",
  closing: "Closing statement",
  subject: "Subject",
  greeting: "Greeting",
  paragraph1: "Paragraph 1",
  paragraph2: "Paragraph 2",
  paragraph3: "Paragraph 3",
  paragraph4: "Paragraph 4",
  signatoryTitle: "Signatory title",
  signatorySubtitle: "Signatory subtitle",
  closingLabel: "Closing label",
  acceptanceTitle: "Employee signature label",
  leftSignatoryTitle: "Left signature title",
  rightSignatoryTitle: "Right signature title",
  signatoryName: "Authorized signatory name",
  name: "Template name",
  body: "Complete document body",
};

const placeholderHelp = "Available placeholders: {{companyName}}, {{employeeName}}, {{employeeCode}}, {{designation}}, {{department}}, {{branch}}, {{joiningDate}}, {{lastWorkingDay}}, {{resignationDate}}";

export default function ExitDocumentTemplatesSetting() {
  const [templates, setTemplates] = useState<Templates | null>(null);
  const [selected, setSelected] = useState<string>(TYPES[0][0]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadingAsset, setUploadingAsset] = useState<"signature" | "stamp" | "background" | null>(null);
  const [company, setCompany] = useState<{ name?: string; address?: string | null; email?: string | null; phone?: string | null } | null>(null);
  const { role } = useAuth();
  const companyName = company?.name || "Your Company";
  const customTemplates = templates?.customTemplates || [];
  const selectedTemplate = templates?.[selected] || customTemplates.find((item: any) => item.id === selected);
  const experienceBody = [selectedTemplate?.paragraph1, selectedTemplate?.paragraph2, selectedTemplate?.paragraph3, selectedTemplate?.paragraph4].filter(Boolean).join("\n\n");
  const previewBody = selectedTemplate?.body?.trim() || (selected === "EXPERIENCE_LETTER" ? experienceBody : selectedTemplate?.introduction || selectedTemplate?.paragraph1 || selectedTemplate?.closing || "Your customized document content will appear here.");
  const contactLine = [company?.email, company?.phone].filter(Boolean).join(" · ");
  const missing = company ? [!company.address && "address", !company.phone && "phone", !company.email && "email"].filter(Boolean) : [];

  // The letterhead comes from the company profile. Re-read it on focus so an edit made in another tab shows up.
  useEffect(() => {
    const loadCompany = () => orgApi.get().then((res) => setCompany(res?.data || null)).catch(() => undefined);
    void loadCompany();
    window.addEventListener("focus", loadCompany);
    return () => window.removeEventListener("focus", loadCompany);
  }, []);

  useEffect(() => {
    orgApi.getExitDocumentTemplates()
      .then((res) => setTemplates(res?.data || null))
      .catch(() => toast.error("Could not load exit document templates."))
      .finally(() => setLoading(false));
  }, []);

  const update = (section: string, field: string, value: string) => {
    setTemplates((current) => {
      if (!current) return current;
      if (current.customTemplates?.some((item: any) => item.id === section)) {
        return { ...current, customTemplates: current.customTemplates.map((item: any) => item.id === section ? { ...item, [field]: value } : item) };
      }
      return { ...current, [section]: { ...current[section], [field]: value } };
    });
  };

  const addTemplate = () => {
    if (!templates) return;
    if (customTemplates.length >= 20) return toast.error("You can add up to 20 custom exit document templates.");
    const id = `CUSTOM_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const item = { id, name: "New custom document", enabled: true, title: "Custom Exit Document", subtitle: "Official employee separation document", body: "This document confirms the separation of {{employeeName}} ({{employeeCode}}) from {{companyName}}. Their last working day was {{lastWorkingDay}}.", signatoryTitle: "Authorized Signatory" };
    setTemplates({ ...templates, customTemplates: [...customTemplates, item] });
    setSelected(id);
  };

  const removeTemplate = (id: string) => {
    if (!templates) return;
    const remaining = customTemplates.filter((item: any) => item.id !== id);
    setTemplates({ ...templates, customTemplates: remaining });
    if (selected === id) setSelected(TYPES[0][0]);
  };

  const toggleTemplate = (id: string, enabled: boolean) => {
    setTemplates((current) => current ? ({ ...current, customTemplates: current.customTemplates.map((item: any) => item.id === id ? { ...item, enabled } : item) }) : current);
  };

  const save = async () => {
    if (!templates) return;
    setSaving(true);
    try {
      const response = await orgApi.updateExitDocumentTemplates(templates);
      if (!response?.success || !response.data) {
        throw new Error(response?.message || "Could not save exit document templates.");
      }
      setTemplates(response.data);
      toast.success("Exit document templates saved.");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || "Could not save exit document templates.");
    } finally { setSaving(false); }
  };

  const reset = async () => {
    setLoading(true);
    try {
      const res = await orgApi.updateExitDocumentTemplates({});
      setTemplates(res?.data || null);
      toast.success("Templates reset to the standard wording.");
    } catch { toast.error("Could not reset templates."); }
    finally { setLoading(false); }
  };

  const uploadBrandAsset = async (kind: "signature" | "stamp" | "background", file?: File) => {
    if (!file || !templates) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      toast.error("Choose a PNG, JPG, or WEBP image under 5 MB.");
      return;
    }
    setUploadingAsset(kind);
    try {
      const res = await orgApi.uploadExitDocumentAsset(kind, file);
      const field = kind === "signature" ? "signatureImageUrl" : kind === "stamp" ? "stampImageUrl" : "backgroundImageUrl";
      invalidateAuthenticatedImage(templates.branding[field]);
      const uploadedUrl = String(res?.data?.url || "");
      const cacheVersion = `${file.lastModified}-${file.size}-${encodeURIComponent(file.name)}`;
      const previewUrl = uploadedUrl.startsWith("/api/") ? `${uploadedUrl}#${cacheVersion}` : uploadedUrl;
      setTemplates((current) => current ? ({ ...current, branding: { ...current.branding, [field]: previewUrl } }) : current);
      toast.success(`${kind === "signature" ? "Signature" : kind === "stamp" ? "Company stamp" : "PDF background template"} uploaded.`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || `Could not upload ${kind}.`);
    } finally { setUploadingAsset(null); }
  };

  const removeBrandAsset = async (kind: "signature" | "stamp" | "background") => {
    const field = kind === "signature" ? "signatureImageUrl" : kind === "stamp" ? "stampImageUrl" : "backgroundImageUrl";
    try {
      await orgApi.removeExitDocumentAsset(kind);
      invalidateAuthenticatedImage(templates?.branding?.[field]);
      setTemplates((current) => current ? ({ ...current, branding: { ...current.branding, [field]: "" } }) : current);
      toast.success(`${kind === "signature" ? "Signature" : kind === "stamp" ? "Company stamp" : "PDF background template"} removed.`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || `Could not remove ${kind}.`);
    }
  };

  return (
    <section id="document-templates" className="min-w-0 w-full max-w-full scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600"><FileText className="h-5 w-5" /></span>
          <div><h2 className="text-base font-semibold text-slate-900">Exit document templates</h2><p className="mt-1 text-xs text-slate-500">Customize the four standard documents or add enabled custom documents to the offboarding workflow.</p></div>
        </div>
        <div className="flex gap-2"><button type="button" onClick={reset} disabled={loading || saving} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" /> Reset</button><button type="button" onClick={save} disabled={!templates || loading || saving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save templates</button></div>
      </div>
      {loading || !templates ? <div className="space-y-3 py-3" aria-busy="true" aria-label="Loading document templates"><div className="skeleton-shimmer h-10 rounded-xl" /><div className="skeleton-shimmer h-32 rounded-2xl" /><div className="skeleton-shimmer h-20 rounded-2xl" /></div> : <>
        <div className="mt-6 flex flex-wrap items-center gap-2">{TYPES.map(([key, label]) => <button key={key} type="button" onClick={() => setSelected(key)} className={`rounded-xl px-3 py-2 text-xs font-semibold ${selected === key ? "bg-indigo-600 text-white" : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-white"}`}>{label}</button>)}{customTemplates.map((item: any) => <button key={item.id} type="button" onClick={() => setSelected(item.id)} className={`rounded-xl px-3 py-2 text-xs font-semibold ${selected === item.id ? "bg-indigo-600 text-white" : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-white"}`}>{item.name || "Custom document"}{!item.enabled && <span className="ml-1.5 opacity-70">(Off)</span>}</button>)}<button type="button" onClick={addTemplate} disabled={customTemplates.length >= 20} className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-indigo-300 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"><Plus className="h-3.5 w-3.5" /> Add template</button></div>
        {customTemplates.some((item: any) => item.id === selected) && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"><label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={Boolean(selectedTemplate?.enabled)} onChange={(event) => toggleTemplate(selected, event.target.checked)} className="h-4 w-4 accent-indigo-600" /> Enable this document in the offboarding documents workflow</label><button type="button" onClick={() => removeTemplate(selected)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /> Remove template</button></div>}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {Object.entries(selectedTemplate || {}).filter(([field]) => field !== "enabled" && field !== "id" && !(selected === "EXPERIENCE_LETTER" && selectedTemplate?.body?.trim() && /^paragraph[1-4]$/.test(field))).map(([field, value]) => <label key={field} className="block space-y-1.5"><span className="text-xs font-semibold text-slate-700">{fieldLabels[field] || field}</span>{field.startsWith("paragraph") || field === "introduction" || field === "closing" || field === "body" ? <><textarea value={String(value)} onChange={(e) => update(selected, field, e.target.value)} rows={field === "body" ? 12 : 5} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-5 outline-none focus:border-indigo-500 focus:bg-white" />{field === "body" && <span className="block text-[10px] leading-4 text-slate-500">{selected === "EXPERIENCE_LETTER" ? "Edit all certificate paragraphs here. Separate paragraphs with a blank line. When filled, this body replaces the individual paragraph fields." : "Edit the complete document wording here. Separate paragraphs with a blank line."}</span>}</> : <input value={String(value)} onChange={(e) => update(selected, field, e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs outline-none focus:border-indigo-500 focus:bg-white" />}</label>)}
        </div>
        <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 p-3 shadow-inner">
          <div className="mb-2 flex items-center justify-between px-1"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Live preview</p><span className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-slate-500 shadow-sm">Sample document</span></div>
          <div className="relative mx-auto max-w-2xl overflow-hidden rounded-xl border-t-4 p-5 shadow-lg" style={{ borderTopColor: templates.branding.primaryColor, backgroundColor: templates.branding.backgroundColor || "#ffffff" }}>
            <AuthenticatedImage src={templates.branding.backgroundImageUrl} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
            <div className="relative z-10">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4"><div className="min-w-0"><p className="text-sm font-black text-slate-900">{companyName}</p>{company?.address && <p className="mt-0.5 break-words text-[10px] text-slate-500">{company.address}</p>}{contactLine && <p className="mt-0.5 break-words text-[10px] text-slate-500">{contactLine}</p>}</div><span className="rounded-lg px-2 py-1 text-[9px] font-bold text-white" style={{ backgroundColor: templates.branding.primaryColor }}>OFFICIAL</span></div>
            <div className="py-5 text-center"><h3 className="text-base font-black uppercase tracking-wide text-slate-900">{selectedTemplate?.title}</h3><p className="mt-1 text-[10px] text-slate-400">{selectedTemplate?.subtitle}</p></div>
            <div className="space-y-3 text-xs leading-5 text-slate-600">{String(previewBody).split(/\n\s*\n/).filter(Boolean).map((line: string, index: number) => <p key={index}>{line.replaceAll("{{employeeName}}", "Employee Name").replaceAll("{{companyName}}", companyName).replaceAll("{{employeeCode}}", "EMP-001")}</p>)}<p className="text-slate-400">Employee and company profile details are inserted automatically in the final document.</p></div>
            <div className="mt-8 flex items-end justify-between border-t border-slate-100 pt-4"><div className="flex items-end gap-3">{templates.branding.signatureImageUrl && <AuthenticatedImage src={templates.branding.signatureImageUrl} alt="Authorized signature preview" className="h-12 max-w-32 object-contain" />}{templates.branding.stampImageUrl && <AuthenticatedImage src={templates.branding.stampImageUrl} alt="Company stamp preview" className="h-14 w-14 object-contain" />}<span className="text-[10px] text-slate-500">{templates.branding.signatoryName}</span></div><span className="text-right text-[10px] text-slate-400">{templates.branding.footer}</span></div>
            </div>
          </div>
        </div>
        <div className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[11px] leading-5 ${missing.length ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-600"}`}>
          <p>{missing.length ? `Company ${missing.join(", ")} not set, so letters are printed without it.` : "Company name, address, email and phone on the letterhead come from your company profile."}</p>
          {role === "COMPANY_ADMIN" ? (
            <Link href="/settings#company" target="_blank" className="shrink-0 font-semibold text-indigo-600 hover:underline">Edit company details</Link>
          ) : (
            <span className="shrink-0 font-semibold">Only authorized admins and HR can change these.</span>
          )}
        </div>
        <p className="mt-4 rounded-xl bg-indigo-50 px-3 py-2.5 text-[11px] leading-5 text-indigo-800">{placeholderHelp}</p>
        <div className="mt-5 min-w-0 border-t border-slate-100 pt-5"><h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Shared PDF branding</h3><div className="mt-3 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4"><label className="space-y-1.5"><span className="text-xs font-semibold text-slate-700">Accent color</span><input type="color" value={templates.branding.primaryColor} onChange={(e) => setTemplates((c) => c ? ({ ...c, branding: { ...c.branding, primaryColor: e.target.value } }) : c)} className="h-10 w-full rounded-xl border border-slate-200 bg-white p-1" /></label><label className="space-y-1.5"><span className="text-xs font-semibold text-slate-700">PDF page background</span><input type="color" value={templates.branding.backgroundColor || "#ffffff"} onChange={(e) => setTemplates((c) => c ? ({ ...c, branding: { ...c.branding, backgroundColor: e.target.value } }) : c)} className="h-10 w-full rounded-xl border border-slate-200 bg-white p-1" /></label><label className="space-y-1.5"><span className="text-xs font-semibold text-slate-700">Signatory name</span><input value={templates.branding.signatoryName} onChange={(e) => setTemplates((c) => c ? ({ ...c, branding: { ...c.branding, signatoryName: e.target.value } }) : c)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs outline-none focus:border-indigo-500 focus:bg-white" /></label><label className="space-y-1.5"><span className="text-xs font-semibold text-slate-700">Footer</span><input value={templates.branding.footer} onChange={(e) => setTemplates((c) => c ? ({ ...c, branding: { ...c.branding, footer: e.target.value } }) : c)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs outline-none focus:border-indigo-500 focus:bg-white" /></label></div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">{([["signature", "Authorized signature", templates.branding.signatureImageUrl], ["stamp", "Company stamp", templates.branding.stampImageUrl]] as const).map(([kind, label, imageUrl]) => <div key={kind} className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold text-slate-700">{label}</p><p className="mt-1 text-[10px] text-slate-500">PNG, JPG, or WEBP · Maximum 5 MB</p></div>{imageUrl && <AuthenticatedImage src={imageUrl} alt={`${label} preview`} className="h-12 max-w-24 object-contain" />}</div><div className="mt-3 flex gap-2"><label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold !text-white hover:bg-indigo-500">{uploadingAsset === kind ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{imageUrl ? "Replace" : "Upload"}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploadingAsset !== null} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void uploadBrandAsset(kind, file); }} /></label>{imageUrl && <button type="button" onClick={() => void removeBrandAsset(kind)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Remove</button>}</div></div>)}</div>
          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold text-slate-700">PDF page template</p><p className="mt-1 text-[10px] text-slate-500">Upload a PNG, JPG, or WEBP page design to use behind exit document content. Maximum 5 MB.</p></div>{templates.branding.backgroundImageUrl && <AuthenticatedImage src={templates.branding.backgroundImageUrl} alt="PDF page template preview" className="h-16 w-24 rounded border border-slate-200 object-cover" />}</div><div className="mt-3 flex gap-2"><label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold !text-white hover:bg-indigo-500">{uploadingAsset === "background" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{templates.branding.backgroundImageUrl ? "Replace template" : "Upload template"}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploadingAsset !== null} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void uploadBrandAsset("background", file); }} /></label>{templates.branding.backgroundImageUrl && <button type="button" onClick={() => void removeBrandAsset("background")} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Remove template</button>}</div></div>
        </div>
      </>}
    </section>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Braces,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  ImageIcon,
  LayoutTemplate,
  Loader2,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  ScrollText,
  ShieldCheck,
  Trash2,
  Upload,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { orgApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import {
  CUSTOM_TEMPLATE_PRESETS,
  detectLetterheadMargins,
  EXPERIENCE_PARAGRAPHS,
  PLACEHOLDERS,
  STANDARD_DOCS,
  STANDARD_FIELDS,
  experienceBody,
  imageAspect,
  imageHeightAtA4Width,
  isStandardDoc,
  newCustomTemplateId,
  sampleDocumentData,
  templateTextIssues,
  unknownPlaceholders,
  type CustomExitTemplate,
  type ExitAssetKind,
  type ExitBranding,
  type ExitTemplates,
  type LetterheadMode,
  type StandardDocType,
} from "@/lib/exitDocuments";
import AuthenticatedImage, { resolveImageForCanvas } from "@/components/ui/AuthenticatedImage";
import ExitDocumentPaper from "./ExitDocumentPaper";
import { useFitZoom } from "./useFitZoom";

type Company = { name?: string; address?: string | null; email?: string | null; phone?: string | null; logoUrl?: string | null };
type Tab = "content" | "letterhead" | "signature";

const DOC_ICONS: Record<string, typeof FileText> = {
  FF_STATEMENT: Wallet,
  CLEARANCE_CERTIFICATE: ShieldCheck,
  RELIEVING_LETTER: ScrollText,
  EXPERIENCE_LETTER: Award,
};

const ASSET_FIELD: Record<ExitAssetKind, keyof ExitBranding> = {
  signature: "signatureImageUrl",
  stamp: "stampImageUrl",
  background: "backgroundImageUrl",
  header: "headerImageUrl",
  footer: "footerImageUrl",
};

const ASSET_LABEL: Record<ExitAssetKind, string> = {
  signature: "Signature",
  stamp: "Company stamp",
  background: "Full-page letterhead",
  header: "Header image",
  footer: "Footer image",
};

const LETTERHEAD_MODES: Array<{ id: LetterheadMode; label: string; description: string }> = [
  { id: "STANDARD", label: "Standard", description: "Logo, name, address and contact from your company profile." },
  { id: "HEADER_FOOTER", label: "Header & footer", description: "Upload your letterhead's top and bottom strips. They repeat on every page." },
  { id: "FULL_PAGE", label: "Full page", description: "Upload a complete A4 letterhead. Text is placed inside the margins you set." },
];

const inputClass = "w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10";

const HEADING_KEYS = new Set(["title", "subtitle", "name"]);
const SIGN_KEYS = new Set(["signatoryTitle", "signatorySubtitle", "acceptanceTitle", "leftSignatoryTitle", "rightSignatoryTitle", "closingLabel"]);

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{title}</h3>
        {hint && <p className="mt-1 text-[11px] leading-4 text-slate-500">{hint}</p>}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

export default function ExitTemplateStudio() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { role } = useAuth();
  const [templates, setTemplates] = useState<ExitTemplates | null>(null);
  const [saved, setSaved] = useState<ExitTemplates | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [selected, setSelected] = useState<string>(searchParams.get("doc") || "FF_STATEMENT");
  const [tab, setTab] = useState<Tab>("content");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<ExitAssetKind | null>(null);
  const [showGuides, setShowGuides] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const presetMenu = useRef<HTMLDivElement | null>(null);
  const focusedField = useRef<{ element: HTMLInputElement | HTMLTextAreaElement; apply: (value: string) => void } | null>(null);
  const { ref: previewRef, zoom } = useFitZoom<HTMLDivElement>(44);

  const dirty = useMemo(() => Boolean(templates && saved && JSON.stringify(templates) !== JSON.stringify(saved)), [templates, saved]);

  useEffect(() => {
    orgApi.getExitDocumentTemplates()
      .then((res) => {
        const data = res?.data as ExitTemplates | undefined;
        if (!data) throw new Error("missing");
        setTemplates(clone(data));
        setSaved(clone(data));
      })
      .catch(() => toast.error("Could not load exit document templates."))
      .finally(() => setLoading(false));
  }, []);

  // The built-in letterhead comes from the company profile. Re-read it on focus so an edit made in another tab shows up.
  useEffect(() => {
    const loadCompany = () => orgApi.get().then((res) => setCompany(res?.data || null)).catch(() => undefined);
    void loadCompany();
    window.addEventListener("focus", loadCompany);
    return () => window.removeEventListener("focus", loadCompany);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!presetsOpen) return;
    const close = (event: MouseEvent) => { if (!presetMenu.current?.contains(event.target as Node)) setPresetsOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setPresetsOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", escape); };
  }, [presetsOpen]);

  useEffect(() => {
    if (!confirmReset) return;
    const id = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmReset]);

  const customTemplates = templates?.customTemplates || [];
  const selectedCustom = customTemplates.find((item) => item.id === selected) || null;
  // A deep link to a deleted or unknown custom template falls back to the first document.
  useEffect(() => {
    if (templates && !isStandardDoc(selected) && !selectedCustom) setSelected("FF_STATEMENT");
  }, [templates, selected, selectedCustom]);

  const selectDoc = (id: string) => {
    setSelected(id);
    setTab("content");
    router.replace(`/offboarding/templates?doc=${encodeURIComponent(id)}`, { scroll: false });
  };

  const updateStandard = (doc: StandardDocType, field: string, value: string) => {
    setTemplates((current) => {
      if (!current) return current;
      const section = { ...current[doc], [field]: value };
      // The experience letter is edited as one body; its legacy paragraphs are cleared so they never print as well.
      if (doc === "EXPERIENCE_LETTER" && field === "body") for (const key of EXPERIENCE_PARAGRAPHS) section[key] = "";
      return { ...current, [doc]: section };
    });
  };

  const updateCustom = (id: string, patch: Partial<CustomExitTemplate>) => {
    setTemplates((current) => current ? { ...current, customTemplates: current.customTemplates.map((item) => item.id === id ? { ...item, ...patch } : item) } : current);
  };

  const updateBranding = (patch: Partial<ExitBranding>) => {
    setTemplates((current) => current ? { ...current, branding: { ...current.branding, ...patch } } : current);
  };

  const addFromPreset = (presetKey: string) => {
    if (!templates) return;
    if (customTemplates.length >= 20) {
      toast.error("You can keep up to 20 custom documents.");
      return;
    }
    const preset = CUSTOM_TEMPLATE_PRESETS.find((item) => item.key === presetKey) || CUSTOM_TEMPLATE_PRESETS[CUSTOM_TEMPLATE_PRESETS.length - 1];
    const id = newCustomTemplateId();
    setTemplates({ ...templates, customTemplates: [...customTemplates, { id, enabled: true, ...preset.template }] });
    setPresetsOpen(false);
    selectDoc(id);
  };

  const duplicateCustom = (item: CustomExitTemplate) => {
    if (!templates || customTemplates.length >= 20) {
      toast.error("You can keep up to 20 custom documents.");
      return;
    }
    const id = newCustomTemplateId();
    setTemplates({ ...templates, customTemplates: [...customTemplates, { ...item, id, name: `${item.name} (copy)`.slice(0, 80) }] });
    selectDoc(id);
  };

  const removeCustom = (id: string) => {
    if (!templates) return;
    setTemplates({ ...templates, customTemplates: customTemplates.filter((item) => item.id !== id) });
    selectDoc("FF_STATEMENT");
    toast.message("Document removed. Save to confirm, or reload the page to undo.");
  };

  const issues = useMemo(() => {
    if (!templates) return [];
    const list: Array<{ doc: string; docLabel: string; field: string; tokens: string[] }> = [];
    const customLabels: Record<string, string> = { name: "Name", title: "Document title", subtitle: "Subtitle", subject: "Subject line", body: "Letter body", closingLabel: "Closing line", signatoryTitle: "Signatory title" };
    for (const doc of STANDARD_DOCS) {
      for (const issue of templateTextIssues(templates[doc.id])) {
        const label = STANDARD_FIELDS[doc.id].find((meta) => meta.key === issue.field)?.label || (issue.field.startsWith("paragraph") ? "Letter body" : issue.field);
        list.push({ doc: doc.id, docLabel: doc.label, tokens: issue.tokens, field: label });
      }
    }
    for (const item of templates.customTemplates) {
      for (const issue of templateTextIssues(item as unknown as Record<string, unknown>)) list.push({ doc: item.id, docLabel: item.name, tokens: issue.tokens, field: customLabels[issue.field] || issue.field });
    }
    for (const issue of templateTextIssues({ footer: templates.branding.footer })) list.push({ doc: selected, docLabel: "Letterhead", tokens: issue.tokens, field: "Footer note" });
    return list;
  }, [templates, selected]);

  const save = async () => {
    if (!templates) return;
    setSaving(true);
    try {
      const res = await orgApi.updateExitDocumentTemplates(templates);
      const next = (res?.data || templates) as ExitTemplates;
      setTemplates(clone(next));
      setSaved(clone(next));
      if (issues.length) toast.warning("Saved. Unknown placeholders are left blank in printed documents. Fix them when you can.");
      else toast.success("Templates saved. New documents use them right away.");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Could not save exit document templates.");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    setSaving(true);
    try {
      const res = await orgApi.updateExitDocumentTemplates({});
      const next = res?.data as ExitTemplates;
      setTemplates(clone(next));
      setSaved(clone(next));
      selectDoc("FF_STATEMENT");
      toast.success("Wording and layout reset to the standard templates. Uploaded images were kept.");
    } catch {
      toast.error("Could not reset templates.");
    } finally {
      setSaving(false);
    }
  };

  /** Uploads are stored right away. Layout changes that follow an upload wait for Save. */
  const uploadAsset = async (kind: ExitAssetKind, file?: File) => {
    if (!file || !templates) return;
    const letterhead = kind === "header" || kind === "footer" || kind === "background";
    const limit = letterhead ? 5 : 2;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > limit * 1024 * 1024) {
      toast.error(`Choose a PNG, JPG or WEBP image under ${limit} MB.`);
      return;
    }
    const fittedHeight = kind === "header" || kind === "footer" ? await imageHeightAtA4Width(file) : null;
    const aspect = kind === "background" ? await imageAspect(file) : null;
    const artwork = kind === "background" ? await detectLetterheadMargins(file) : null;
    setUploading(kind);
    try {
      const res = await orgApi.uploadExitDocumentAsset(kind, file);
      const url = String(res?.data?.url || "");
      const field = ASSET_FIELD[kind];
      setSaved((current) => current ? { ...current, branding: { ...current.branding, [field]: url } } : current);
      const patch: Partial<ExitBranding> = { [field]: url } as Partial<ExitBranding>;
      if (kind === "header" && fittedHeight) patch.headerHeightMm = Math.min(90, Math.max(10, fittedHeight));
      if (kind === "footer" && fittedHeight) patch.footerHeightMm = Math.min(70, Math.max(6, fittedHeight));
      if (kind === "header" || kind === "footer") patch.letterheadMode = "HEADER_FOOTER";
      if (kind === "background") {
        patch.letterheadMode = "FULL_PAGE";
        // Start the text below the header artwork and stop above the footer artwork, with a small gap.
        if (artwork) {
          patch.marginTopMm = Math.min(120, Math.max(6, Math.ceil(artwork.topMm + 6)));
          patch.marginBottomMm = Math.min(100, Math.max(6, Math.ceil(artwork.bottomMm + 6)));
          setShowGuides(true);
        }
      }
      updateBranding(patch);
      if (aspect && Math.abs(aspect - 210 / 297) > 0.05) toast.warning("This image is not A4 shaped (210 × 297 mm), so it will be cropped to fit the page.");
      if (kind === "background" && artwork) toast.success(`Letterhead uploaded. Text area set to start ${patch.marginTopMm} mm from the top and end ${patch.marginBottomMm} mm from the bottom. Check the guides, then save.`);
      else toast.success(letterhead ? `${ASSET_LABEL[kind]} uploaded. Check the preview, then save to apply the layout.` : `${ASSET_LABEL[kind]} uploaded.`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || `Could not upload the ${ASSET_LABEL[kind].toLowerCase()}.`);
    } finally {
      setUploading(null);
    }
  };

  /** Re-measures the saved full-page letterhead and sets the text area to clear its artwork. */
  const autoFitMargins = async () => {
    const src = branding.backgroundImageUrl;
    if (!src) return;
    try {
      const url = await resolveImageForCanvas(src);
      if (!url) throw new Error("fetch");
      const blob = await (await fetch(url)).blob();
      const artwork = await detectLetterheadMargins(blob);
      if (!artwork) throw new Error("measure");
      const top = Math.min(120, Math.max(6, Math.ceil(artwork.topMm + 6)));
      const bottom = Math.min(100, Math.max(6, Math.ceil(artwork.bottomMm + 6)));
      updateBranding({ marginTopMm: top, marginBottomMm: bottom });
      setShowGuides(true);
      toast.success(`Text area set: ${top} mm from the top, ${bottom} mm from the bottom. Check the guides, then save.`);
    } catch {
      toast.error("Could not measure the letterhead. Set the top and bottom margins with the sliders.");
    }
  };

  const removeAsset = async (kind: ExitAssetKind) => {
    const field = ASSET_FIELD[kind];
    try {
      await orgApi.removeExitDocumentAsset(kind);
      setSaved((current) => current ? { ...current, branding: { ...current.branding, [field]: "" } } : current);
      updateBranding({ [field]: "" } as Partial<ExitBranding>);
      toast.success(`${ASSET_LABEL[kind]} removed.`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || `Could not remove the ${ASSET_LABEL[kind].toLowerCase()}.`);
    }
  };

  const insertPlaceholder = (key: string) => {
    const target = focusedField.current;
    if (!target || !document.body.contains(target.element)) {
      toast.message("Click inside a text field first, then choose the placeholder to insert.");
      return;
    }
    const { element, apply } = target;
    const token = `{{${key}}}`;
    const start = element.selectionStart ?? element.value.length;
    const end = element.selectionEnd ?? start;
    apply(element.value.slice(0, start) + token + element.value.slice(end));
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const previewData = useMemo(() => templates ? sampleDocumentData(templates, selectedCustom ? selectedCustom.id : selected, company) : null, [templates, selected, selectedCustom, company]);
  const selectedLabel = selectedCustom ? selectedCustom.name : STANDARD_DOCS.find((doc) => doc.id === selected)?.label || "Document";
  const missingCompany = company ? [!company.address && "address", !company.phone && "phone", !company.email && "email"].filter(Boolean) as string[] : [];

  if (loading || !templates || !saved) {
    return (
      <div className="mx-auto max-w-[1500px] space-y-4 pb-12" aria-busy="true" aria-label="Loading document templates">
        <div className="skeleton-shimmer h-20 rounded-2xl" />
        <div className="grid gap-4 lg:grid-cols-2"><div className="skeleton-shimmer h-[520px] rounded-2xl" /><div className="skeleton-shimmer h-[520px] rounded-2xl" /></div>
      </div>
    );
  }

  const branding = templates.branding;

  const field = (props: { id: string; label: string; value: string; onChange: (value: string) => void; multiline?: boolean; rows?: number; hint?: string; placeholder?: string }) => (
    <TemplateField key={props.id} {...props} onFocusField={(element) => { focusedField.current = { element, apply: props.onChange }; }} />
  );

  const switcherTab = (id: string, label: string, Icon: typeof FileText, extra?: ReactNode) => {
    const active = selected === id;
    return (
      <button key={id} type="button" onClick={() => selectDoc(id)} aria-current={active ? "page" : undefined} className={`group inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition ${active ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
        <Icon className={`h-4 w-4 ${active ? "text-indigo-300" : "text-slate-400 group-hover:text-slate-600"}`} />
        {label}
        {extra}
      </button>
    );
  };

  const docSwitcher = (
    <div className="flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {STANDARD_DOCS.map((doc) => switcherTab(doc.id, doc.label, DOC_ICONS[doc.id]))}
        {customTemplates.length > 0 && <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" />}
        {customTemplates.map((item) => switcherTab(item.id, item.name || "Untitled", FileText, !item.enabled ? <span className="rounded bg-white/20 px-1.5 text-[10px] font-semibold opacity-80">Hidden</span> : null))}
      </div>
      <div ref={presetMenu} className="relative shrink-0 border-l border-slate-200 pl-1.5">
        <button type="button" onClick={() => setPresetsOpen((open) => !open)} disabled={customTemplates.length >= 20} aria-expanded={presetsOpen} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3.5 py-2 text-[13px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50">
          <Plus className="h-4 w-4" /> New document
        </button>
        {presetsOpen && (
          <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl">
            <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Start from a template</p>
            {CUSTOM_TEMPLATE_PRESETS.map((preset) => (
              <button key={preset.key} type="button" onClick={() => addFromPreset(preset.key)} className="block w-full rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-50">
                <span className="block text-[13px] font-semibold text-slate-900">{preset.label}</span>
                <span className="block text-[11px] leading-4 text-slate-500">{preset.description}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const contentPanel = selectedCustom ? (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
        <label className="flex items-center gap-2.5 text-[13px] font-semibold text-slate-800">
          <input type="checkbox" checked={selectedCustom.enabled} onChange={(event) => updateCustom(selectedCustom.id, { enabled: event.target.checked })} className="h-4 w-4 accent-indigo-600" />
          Show on exit cases
        </label>
        <div className="flex gap-1">
          <button type="button" onClick={() => duplicateCustom(selectedCustom)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white"><Copy className="h-3.5 w-3.5" /> Duplicate</button>
          <button type="button" onClick={() => removeCustom(selectedCustom.id)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
        </div>
      </div>
      <Section title="Heading">
        {field({ id: "name", label: "Name in the documents list", value: selectedCustom.name, onChange: (value) => updateCustom(selectedCustom.id, { name: value }) })}
        {field({ id: "title", label: "Document title", value: selectedCustom.title, onChange: (value) => updateCustom(selectedCustom.id, { title: value }) })}
        {field({ id: "subtitle", label: "Subtitle", value: selectedCustom.subtitle, hint: "Leave empty to remove it.", onChange: (value) => updateCustom(selectedCustom.id, { subtitle: value }) })}
      </Section>
      <Section title="Letter">
        {field({ id: "subject", label: "Subject line", value: selectedCustom.subject, hint: "Printed as “Sub: …”. Leave empty to remove it.", onChange: (value) => updateCustom(selectedCustom.id, { subject: value }) })}
        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 px-3.5 py-3 text-[13px] text-slate-700">
          <input type="checkbox" checked={selectedCustom.addressTo === "EMPLOYEE"} onChange={(event) => updateCustom(selectedCustom.id, { addressTo: event.target.checked ? "EMPLOYEE" : "NONE" })} className="mt-0.5 h-4 w-4 accent-indigo-600" />
          <span><span className="block font-semibold text-slate-900">Address the letter to the employee</span><span className="block text-[11px] text-slate-500">Prints their name, designation and department above the text.</span></span>
        </label>
        {field({ id: "body", label: "Letter body", value: selectedCustom.body, multiline: true, rows: 12, hint: "Leave a blank line between paragraphs.", onChange: (value) => updateCustom(selectedCustom.id, { body: value }) })}
      </Section>
      <Section title="Closing">
        {field({ id: "closingLabel", label: "Closing line", value: selectedCustom.closingLabel, onChange: (value) => updateCustom(selectedCustom.id, { closingLabel: value }) })}
        {field({ id: "signatoryTitle", label: "Signatory title", value: selectedCustom.signatoryTitle, onChange: (value) => updateCustom(selectedCustom.id, { signatoryTitle: value }) })}
      </Section>
    </div>
  ) : isStandardDoc(selected) ? (
    <div className="space-y-7">
      {([["Heading", (k: string) => HEADING_KEYS.has(k)], ["Content", (k: string) => !HEADING_KEYS.has(k) && !SIGN_KEYS.has(k)], ["Signatures", (k: string) => SIGN_KEYS.has(k)]] as Array<[string, (k: string) => boolean]>).map(([title, match]) => {
        const fields = STANDARD_FIELDS[selected].filter((meta) => match(meta.key));
        if (!fields.length) return null;
        return (
          <Section key={title} title={title}>
            {fields.map((meta) => {
              const value = selected === "EXPERIENCE_LETTER" && meta.key === "body" ? experienceBody(templates.EXPERIENCE_LETTER) : String(templates[selected]?.[meta.key] ?? "");
              return field({ id: meta.key, label: meta.label, value, multiline: meta.multiline, rows: meta.key === "body" ? 12 : 4, hint: meta.hint, onChange: (next) => updateStandard(selected, meta.key, next) });
            })}
          </Section>
        );
      })}
      {selected === "FF_STATEMENT" && <p className="rounded-xl bg-indigo-50/70 px-3.5 py-3 text-[11px] leading-5 text-indigo-900">Amounts come from the calculated settlement. Lines with no amount are left out of the printed statement.</p>}
      {selected === "CLEARANCE_CERTIFICATE" && <p className="rounded-xl bg-indigo-50/70 px-3.5 py-3 text-[11px] leading-5 text-indigo-900">The clearance table lists the exit case&apos;s department sign-offs and their status.</p>}
    </div>
  ) : null;

  const placeholderPanel = (
    <div>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"><Braces className="h-3.5 w-3.5 text-indigo-600" /> Insert employee details</p>
      <p className="mt-1 text-[11px] leading-4 text-slate-500">Click in a field, then choose a detail. It is filled in from the exit case when the document is printed.</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {PLACEHOLDERS.map((item) => (
          <button key={item.key} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insertPlaceholder(item.key)} title={`{{${item.key}}}`} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800">
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );

  const assetCard = (kind: ExitAssetKind, description: string) => {
    const url = String(branding[ASSET_FIELD[kind]] || "");
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800">{ASSET_LABEL[kind]}</p>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500">{description}</p>
          </div>
          {url ? (
            <AuthenticatedImage src={url} alt={`${ASSET_LABEL[kind]} preview`} className={`shrink-0 rounded-lg border border-slate-200 bg-white object-contain ${kind === "background" ? "h-20 w-14" : kind === "header" || kind === "footer" ? "h-10 w-28" : "h-12 w-24"}`} />
          ) : (
            <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 text-slate-300"><ImageIcon className="h-5 w-5" /></span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 ${uploading ? "pointer-events-none opacity-60" : ""}`}>
            {uploading === kind ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {url ? "Replace" : "Upload"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploading !== null} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void uploadAsset(kind, file); }} />
          </label>
          {url && <button type="button" onClick={() => void removeAsset(kind)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Remove</button>}
        </div>
      </div>
    );
  };

  const slider = (label: string, key: "headerHeightMm" | "footerHeightMm" | "marginTopMm" | "marginBottomMm" | "marginSideMm", min: number, max: number, hint?: string) => (
    <label className="block">
      <span className="flex items-center justify-between text-xs font-semibold text-slate-700"><span>{label}</span><span className="tabular-nums text-slate-500">{branding[key]} mm</span></span>
      <input type="range" min={min} max={max} step={1} value={branding[key]} onChange={(event) => updateBranding({ [key]: Number(event.target.value) } as Partial<ExitBranding>)} className="mt-2 w-full accent-indigo-600" />
      {hint && <span className="mt-1 block text-[11px] leading-4 text-slate-500">{hint}</span>}
    </label>
  );

  const toggle = (label: string, key: "showReference" | "showDate" | "showEmployeePhoto", hint?: string) => (
    <label className="flex items-start gap-2.5 rounded-xl px-1 py-1.5">
      <input type="checkbox" checked={Boolean(branding[key])} onChange={(event) => updateBranding({ [key]: event.target.checked } as Partial<ExitBranding>)} className="mt-0.5 h-4 w-4 accent-indigo-600" />
      <span><span className="block text-xs font-semibold text-slate-700">{label}</span>{hint && <span className="block text-[11px] leading-4 text-slate-500">{hint}</span>}</span>
    </label>
  );

  const letterheadPanel = (
    <div className="space-y-5">
      <section>
        <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Letterhead</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {LETTERHEAD_MODES.map((mode) => {
            const active = branding.letterheadMode === mode.id;
            return (
              <button key={mode.id} type="button" onClick={() => updateBranding({ letterheadMode: mode.id })} aria-pressed={active} className={`relative rounded-2xl border p-3 text-left transition ${active ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/15" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                {active && <Check className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-indigo-600" />}
                <LetterheadThumb mode={mode.id} />
                <span className="mt-2 block text-[13px] font-semibold text-slate-900">{mode.label}</span>
                <span className="block text-[11px] leading-4 text-slate-500">{mode.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      {branding.letterheadMode !== "FULL_PAGE" && branding.letterheadMode !== "HEADER_FOOTER" && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-800">Letterhead content</h3>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500">Printed at the top and bottom of every page. Company name, address, email and phone come from your company profile.</p>
          </div>
          <label className="flex items-start gap-2.5 rounded-xl px-1 py-1">
            <input type="checkbox" checked={branding.showLogo !== false} onChange={(event) => updateBranding({ showLogo: event.target.checked })} className="mt-0.5 h-4 w-4 accent-indigo-600" />
            <span><span className="block text-xs font-semibold text-slate-700">Show company logo</span><span className="block text-[11px] leading-4 text-slate-500">Uses the logo from your company profile.</span></span>
          </label>
          {field({ id: "tagline", label: "Tagline", value: branding.tagline || "", placeholder: "For example: Digital marketing agency", hint: "A short line under the company name. Leave empty to hide it.", onChange: (value) => updateBranding({ tagline: value }) })}
          {field({ id: "website", label: "Website", value: branding.website || "", placeholder: "www.yourcompany.com", hint: "Printed with the email and phone at the top right.", onChange: (value) => updateBranding({ website: value }) })}
          {field({ id: "registration", label: "Registration details", value: branding.registration || "", placeholder: "GSTIN: 33ABCDE1234F1Z5 · CIN: U74999TN2020PTC000000", hint: "Printed in small text at the bottom of every page, above the footer note.", onChange: (value) => updateBranding({ registration: value }) })}
        </section>
      )}

      {branding.letterheadMode === "STANDARD" && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[11px] leading-5 ${missingCompany.length ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-600"}`}>
          <p>{missingCompany.length ? `Your company ${missingCompany.join(", ")} is not set, so the letterhead prints without it.` : "Logo, name, address, email and phone come from your company profile."}</p>
          {role === "COMPANY_ADMIN" && <Link href="/settings#company" target="_blank" className="shrink-0 font-semibold text-indigo-600 hover:underline">Edit company details</Link>}
        </div>
      )}

      {branding.letterheadMode === "HEADER_FOOTER" && (
        <section className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {assetCard("header", "The top strip of your letterhead, designed for the full page width.")}
            {assetCard("footer", "The bottom strip: address, registration number, website.")}
          </div>
          <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
            {slider("Header height", "headerHeightMm", 10, 90, "Set automatically from the uploaded image.")}
            {slider("Footer height", "footerHeightMm", 6, 70, "Set automatically from the uploaded image.")}
          </div>
          {!branding.headerImageUrl && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-900">Until a header image is uploaded, the standard letterhead is printed in its place.</p>}
        </section>
      )}

      {branding.letterheadMode === "FULL_PAGE" && (
        <section className="space-y-3">
          {assetCard("background", "A complete A4 page (2480 × 3508 px works well) with your logo, header and footer artwork.")}
          {!branding.backgroundImageUrl && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-900">Until a letterhead is uploaded, the standard letterhead is printed in its place.</p>}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-800">Content area</h3>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
              {branding.letterheadMode === "FULL_PAGE" ? "Move the dashed guides in the preview until the text clears your letterhead artwork." : "Space between the letterhead and the text, and the left and right margins."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {branding.letterheadMode === "FULL_PAGE" && branding.backgroundImageUrl && (
              <button type="button" onClick={autoFitMargins} className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100">Auto-fit to letterhead</button>
            )}
            <button type="button" onClick={() => setShowGuides((value) => !value)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
              {showGuides ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {showGuides ? "Hide" : "Show"} guides
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {slider("Top", "marginTopMm", 6, 120)}
          {slider("Bottom", "marginBottomMm", 6, 100)}
          {slider("Left and right", "marginSideMm", 8, 45)}
        </div>
      </section>

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-700">Accent colour</span>
          <input type="color" value={branding.primaryColor} onChange={(event) => updateBranding({ primaryColor: event.target.value })} className="h-10 w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-1" />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-700">Page colour</span>
          <input type="color" value={branding.backgroundColor || "#ffffff"} onChange={(event) => updateBranding({ backgroundColor: event.target.value })} className="h-10 w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-1" />
        </label>
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-700">Typeface</span>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(["SANS", "SERIF"] as const).map((font) => (
              <button key={font} type="button" onClick={() => updateBranding({ fontFamily: font })} className={`rounded-lg py-1.5 text-xs font-semibold ${branding.fontFamily === font ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`} style={{ fontFamily: font === "SERIF" ? "Georgia, serif" : undefined }}>
                {font === "SANS" ? "Modern" : "Classic"}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-xs font-semibold text-slate-800">Printed details</h3>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {toggle("Reference number", "showReference", "For example EXIT-EMP-1042-A1B2C3.")}
          {toggle("Issue date", "showDate")}
          {toggle("Employee photo on the F&F statement", "showEmployeePhoto")}
        </div>
        <div className="mt-3">
          {field({ id: "footer", label: "Footer note", value: branding.footer, hint: branding.letterheadMode === "STANDARD" ? "Printed at the bottom of every page. Leave empty to remove it." : "Printed only when no footer artwork is uploaded, so it never overlaps your letterhead.", onChange: (value) => updateBranding({ footer: value }) })}
        </div>
      </section>
    </div>
  );

  const signaturePanel = (
    <div className="space-y-4">
      {field({ id: "signatoryName", label: "Authorized signatory name", value: branding.signatoryName, hint: "Printed under the signature on every document. Leave empty to print only the title.", placeholder: "For example: Anitha Kumar", onChange: (value) => updateBranding({ signatoryName: value }) })}
      <div className="grid gap-3 sm:grid-cols-2">
        {assetCard("signature", "Scanned signature on a white or transparent background. PNG works best.")}
        {assetCard("stamp", "Company seal, printed beside the signature.")}
      </div>
      <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-5 text-slate-600">Each document&apos;s signatory title is edited on its Wording tab.</p>
    </div>
  );

  const tabs: Array<[Tab, string, typeof FileText]> = [["content", "Wording", FileText], ["letterhead", "Letterhead & layout", LayoutTemplate], ["signature", "Signature", PenLine]];
  const guidesOn = showGuides && tab === "letterhead";

  return (
    <div className="mx-auto max-w-[1600px] pb-16">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white px-5 py-4 shadow-sm lg:sticky lg:top-3 lg:z-30 lg:bg-white/90 lg:backdrop-blur">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/offboarding" aria-label="Back to offboarding" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /></Link>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-600">Offboarding studio</p>
            <h1 className="truncate text-lg font-semibold tracking-tight text-slate-950">Exit document templates</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ${dirty ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${dirty ? "animate-pulse bg-amber-500" : "bg-emerald-500"}`} /> {dirty ? "Unsaved changes" : "All changes saved"}
          </span>
          {dirty && <button type="button" onClick={() => setTemplates(clone(saved))} disabled={saving} className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Discard</button>}
          <button type="button" onClick={() => void reset()} disabled={saving} className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${confirmReset ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
            <RotateCcw className="h-3.5 w-3.5" /> {confirmReset ? "Click again to confirm" : "Reset to standard"}
          </button>
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-indigo-500 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(67,56,202,0.5),inset_0_1px_0_rgba(255,255,255,0.18)] transition hover:from-indigo-500 hover:to-indigo-700 disabled:opacity-50">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save templates
          </button>
        </div>
      </div>

      <div className="mb-5">{docSwitcher}</div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section className="min-w-0 space-y-4">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 bg-gradient-to-b from-slate-50 to-white px-5 pb-4 pt-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Editing</p>
              <h2 className="mt-0.5 text-base font-semibold text-slate-950">{selectedLabel}</h2>
              <div role="tablist" className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {tabs.map(([id, label, Icon]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition ${tab === id ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
                    <Icon className="h-3.5 w-3.5" /> <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="p-5 sm:p-6">
              {tab === "content" && (
                <>
                  {contentPanel}
                  <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">{placeholderPanel}</div>
                </>
              )}
              {tab === "letterhead" && (
                <>
                  <p className="mb-5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11px] leading-5 text-slate-600">Letterhead and layout apply to every exit document.</p>
                  {letterheadPanel}
                </>
              )}
              {tab === "signature" && signaturePanel}
            </div>
          </div>

          {issues.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
              <p className="flex items-center gap-1.5 text-xs font-semibold"><AlertTriangle className="h-3.5 w-3.5" /> Placeholders that will print blank</p>
              <ul className="mt-2 space-y-1 text-[11px] leading-4">
                {issues.map((issue) => (
                  <li key={`${issue.doc}-${issue.field}`}>
                    <button type="button" onClick={() => selectDoc(issue.doc)} className="text-left hover:underline">
                      <strong>{issue.docLabel}</strong> · {issue.field}: {issue.tokens.map((token) => token.startsWith("unclosed") ? token : `{{${token}}}`).join(", ")}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="min-w-0 lg:sticky lg:top-[5.5rem]">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-100 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <p className="truncate text-xs font-semibold text-slate-700">Live preview · A4</p>
              </div>
              <div className="flex items-center gap-2">
                {tab === "letterhead" && (
                  <button type="button" onClick={() => setShowGuides((value) => !value)} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${showGuides ? "bg-rose-50 text-rose-700" : "text-slate-600 hover:bg-slate-100"}`}>
                    {showGuides ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} Margin guides
                  </button>
                )}
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-500">Sample employee</span>
              </div>
            </div>
            <div ref={previewRef} className="flex max-h-[calc(100vh-11rem)] min-h-[420px] justify-center overflow-y-auto overflow-x-hidden p-5 [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px]">
              {previewData && (
                <div className="h-fit shadow-[0_18px_50px_-12px_rgba(15,23,42,0.35)] ring-1 ring-slate-900/5" style={{ zoom }}>
                  <ExitDocumentPaper data={previewData} variant="preview" showGuides={guidesOn} />
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function TemplateField({ id, label, value, onChange, multiline, rows = 4, hint, placeholder, onFocusField }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  rows?: number;
  hint?: string;
  placeholder?: string;
  onFocusField: (element: HTMLInputElement | HTMLTextAreaElement) => void;
}) {
  const unknown = unknownPlaceholders(value);
  const inputId = `tpl-${id}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-[13px] font-semibold text-slate-800">{label}</label>
      {multiline ? (
        <textarea id={inputId} value={value} rows={rows} placeholder={placeholder} onFocus={(event) => onFocusField(event.currentTarget)} onChange={(event) => onChange(event.target.value)} className={`${inputClass} resize-y leading-6`} />
      ) : (
        <input id={inputId} value={value} placeholder={placeholder} onFocus={(event) => onFocusField(event.currentTarget)} onChange={(event) => onChange(event.target.value)} className={inputClass} />
      )}
      {unknown.length > 0 ? (
        <p className="text-[11px] leading-4 text-rose-600">Unknown placeholder{unknown.length > 1 ? "s" : ""}: {unknown.map((token) => `{{${token}}}`).join(", ")}. Use the employee details list below.</p>
      ) : hint ? <p className="text-[11px] leading-4 text-slate-500">{hint}</p> : null}
    </div>
  );
}

/** Small drawing of each letterhead layout, so the choice is visible before uploading anything. */
function LetterheadThumb({ mode }: { mode: LetterheadMode }): ReactNode {
  return (
    <span className="relative block h-16 w-12 overflow-hidden rounded-md border border-slate-200 bg-white">
      {mode === "STANDARD" && <span className="absolute left-1.5 right-1.5 top-1.5 h-2 border-b border-indigo-400"><span className="block h-1.5 w-1.5 rounded-sm bg-indigo-500" /></span>}
      {mode === "HEADER_FOOTER" && (<><span className="absolute inset-x-0 top-0 h-2.5 bg-indigo-500/80" /><span className="absolute inset-x-0 bottom-0 h-1.5 bg-indigo-500/60" /></>)}
      {mode === "FULL_PAGE" && <span className="absolute inset-0 bg-gradient-to-br from-indigo-100 via-white to-indigo-200" />}
      <span className="absolute left-1.5 right-1.5 top-6 space-y-1">
        <span className="block h-0.5 rounded bg-slate-300" />
        <span className="block h-0.5 rounded bg-slate-300" />
        <span className="block h-0.5 w-2/3 rounded bg-slate-300" />
      </span>
    </span>
  );
}

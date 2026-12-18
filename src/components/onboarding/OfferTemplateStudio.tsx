"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FocusEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Braces, Check, Copy, FileText, ImageIcon, Layers, LayoutTemplate,
  Loader2, PenLine, Plus, RefreshCw, RotateCcw, Save, Star, Trash2, Upload,
} from "lucide-react";
import { toast } from "sonner";
import { offerTemplatesApi } from "@/lib/api";
import { detectLetterheadMargins } from "@/lib/exitDocuments";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import {
  BLOCK_LABEL, IMAGE_FIELD, MAX_BLOCKS, MAX_TEMPLATES, MAX_TERMS, OFFER_PLACEHOLDERS, PDF_FIELD_SUGGESTIONS, STANDARD_WORDING, STARTERS,
  block, newPdfField, unknownOfferPlaceholders,
  type BlockType, type OfferBlock, type OfferImageKind, type OfferTemplate, type OfferTemplateItem, type OfferTemplateList, type PdfField,
} from "@/lib/offerLetter";

type Tab = "content" | "letterhead" | "signature" | "pdfform";
type TextEl = HTMLInputElement | HTMLTextAreaElement;
type Row = PdfField & { id: string; key: string };
type Saved = { name: string; template: OfferTemplate };

const inputClass = "w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10";
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
let rowSeed = 0;
const toRows = (fields: Record<string, PdfField> | undefined): Row[] => Object.entries(fields || {}).map(([key, field]) => ({ ...field, key, id: `row-${++rowSeed}` }));
const toFields = (rows: Row[]) => Object.fromEntries(rows.filter((row) => row.key.trim()).map((row) => [row.key.trim(), { page: row.page, x: row.x, y: row.y, fontSize: row.fontSize, color: row.color, maxWidth: row.maxWidth }]));
const withFields = (template: OfferTemplate): OfferTemplate => ({ ...template, pdfFields: template.pdfFields || {} });

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div><h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{title}</h3>{hint && <p className="mt-1 text-[11px] leading-4 text-slate-500">{hint}</p>}</div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-600" />
      <span><span className="block text-[13px] font-semibold text-slate-900">{label}</span>{hint && <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{hint}</span>}</span>
    </label>
  );
}

function Choice<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: Array<[T, string]> }) {
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-1" role="radiogroup">
      {options.map(([id, label]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${value === id ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{label}</button>
      ))}
    </div>
  );
}

function Field({ id, label, value, onChange, onFocusField, multiline, rows, hint, placeholder }: {
  id: string; label: string; value: string; onChange: (value: string) => void; onFocusField: (element: TextEl) => void;
  multiline?: boolean; rows?: number; hint?: string; placeholder?: string;
}) {
  const unknown = unknownOfferPlaceholders(value);
  const props = {
    id: `offer-${id}`, value, placeholder,
    onFocus: (event: FocusEvent<TextEl>) => onFocusField(event.currentTarget),
    onChange: (event: ChangeEvent<TextEl>) => onChange(event.target.value),
  };
  return (
    <div className="space-y-1.5">
      <label htmlFor={`offer-${id}`} className="block text-[13px] font-semibold text-slate-800">{label}</label>
      {multiline ? <textarea {...props} rows={rows || 4} className={`${inputClass} resize-y leading-6`} /> : <input {...props} className={inputClass} />}
      {unknown.length ? <p className="text-[11px] leading-4 text-rose-600">Unknown detail {unknown.map((token) => `{{${token}}}`).join(", ")}. It will print blank. Pick one from the list below.</p> : hint ? <p className="text-[11px] leading-4 text-slate-500">{hint}</p> : null}
    </div>
  );
}

export default function OfferTemplateStudio() {
  const [list, setList] = useState<OfferTemplateList | null>(null);
  const [activeId, setActiveId] = useState("");
  const [name, setName] = useState("");
  const [draft, setDraft] = useState<OfferTemplate | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [tab, setTab] = useState<Tab>("content");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const focused = useRef<{ element: TextEl; apply: (value: string) => void } | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const activate = (item: OfferTemplateItem) => {
    setActiveId(item.id);
    setName(item.name);
    setDraft(clone(withFields(item.template)));
    setRows(toRows(item.template.pdfFields));
    setSaved(clone({ name: item.name, template: withFields(item.template) }));
    setPreviewUrl(null);
    setPreviewError(null);
    setTab(item.template.pdf ? "pdfform" : "content");
  };

  useEffect(() => {
    offerTemplatesApi.list()
      .then((res) => {
        const data = res?.data as OfferTemplateList | undefined;
        if (!data?.items?.length) throw new Error("missing");
        setList(data);
        activate(data.items.find((item) => item.id === data.defaultId) || data.items[0]);
      })
      .catch((error) => toast.error(error?.response?.data?.message || "Could not load the offer letter templates."))
      .finally(() => setLoading(false));
  }, []);

  const hasPdfForm = Boolean(draft?.pdf);
  const body = useMemo(() => (draft ? { ...draft, pdfFields: toFields(rows) } : null), [draft, rows]);
  const bodyJson = body ? JSON.stringify(body) : "";
  const dirty = Boolean(saved && body && (name !== saved.name || bodyJson !== JSON.stringify(saved.template)));
  const activeItem = list?.items.find((item) => item.id === activeId) || null;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!confirm) return;
    const id = window.setTimeout(() => setConfirm(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirm]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", escape); };
  }, [menuOpen]);

  // Live preview: the server renders the same PDF candidates receive, from the unsaved draft.
  useEffect(() => {
    if (!bodyJson || !activeId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const blob = await offerTemplatesApi.preview(activeId, JSON.parse(bodyJson), controller.signal);
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = url;
        setPreviewUrl(url);
        setPreviewError(null);
      } catch {
        if (!controller.signal.aborted) setPreviewError("The preview could not be generated. Check your uploaded files and try again.");
      } finally {
        if (!controller.signal.aborted) setPreviewLoading(false);
      }
    }, 900);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [bodyJson, activeId, refreshTick]);
  useEffect(() => () => { if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current); }, []);

  const update = <K extends keyof OfferTemplate>(key: K, value: OfferTemplate[K]) => setDraft((current) => (current ? { ...current, [key]: value } : current));
  const patch = (changes: Partial<OfferTemplate>) => setDraft((current) => (current ? { ...current, ...changes } : current));
  const onFocusField = (apply: (value: string) => void) => (element: TextEl) => { focused.current = { element, apply }; };

  /** Stored files change on the server right away; mirror them in the draft, the saved copy and the list. */
  const patchStored = (changes: Partial<OfferTemplate>) => {
    setDraft((current) => (current ? { ...current, ...changes } : current));
    setSaved((current) => (current ? { ...current, template: { ...current.template, ...changes } } : current));
    setList((current) => (current ? { ...current, items: current.items.map((item) => (item.id === activeId ? { ...item, template: { ...item.template, ...changes } } : item)) } : current));
  };

  const guardDirty = () => {
    if (!dirty) return false;
    toast.error("Save or discard your changes first.");
    return true;
  };

  const selectTemplate = (id: string) => {
    if (id === activeId || guardDirty()) return;
    const item = list?.items.find((entry) => entry.id === id);
    if (item) activate(item);
  };

  const apply = (data: OfferTemplateList & { id?: string }, nextId?: string) => {
    setList({ defaultId: data.defaultId, items: data.items });
    const target = data.items.find((item) => item.id === (nextId || activeId)) || data.items[0];
    activate(target);
  };

  const createTemplate = async (starterKey?: string, fromId?: string) => {
    if (guardDirty()) return;
    setMenuOpen(false);
    if ((list?.items.length || 0) >= MAX_TEMPLATES) return void toast.error(`You can keep up to ${MAX_TEMPLATES} templates.`);
    const starter = STARTERS.find((item) => item.key === starterKey);
    setBusy("create");
    try {
      const res = await offerTemplatesApi.create({ name: starter ? starter.label : undefined, fromId });
      const data = res?.data as OfferTemplateList & { id: string };
      apply(data, data.id);
      if (starter) {
        setDraft((current) => (current ? { ...current, ...clone(starter.patch) } as OfferTemplate : current));
        setTab("content");
      }
      toast.success(fromId ? "Template duplicated." : "Template created. Edit it, then save.");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Could not create the template.");
    } finally { setBusy(null); }
  };

  const makeDefault = async () => {
    if (guardDirty()) return;
    setBusy("default");
    try {
      const res = await offerTemplatesApi.setDefault(activeId);
      apply(res.data as OfferTemplateList);
      toast.success("New offers will use this template.");
    } catch (error: any) { toast.error(error?.response?.data?.message || "Could not change the default."); }
    finally { setBusy(null); setMenuOpen(false); }
  };

  const deleteTemplate = async () => {
    if (confirm !== "delete") return setConfirm("delete");
    setConfirm(null);
    setBusy("delete");
    try {
      const res = await offerTemplatesApi.remove(activeId);
      const data = res.data as OfferTemplateList;
      apply(data, data.defaultId);
      toast.success("Template deleted.");
    } catch (error: any) { toast.error(error?.response?.data?.message || "Could not delete the template."); }
    finally { setBusy(null); setMenuOpen(false); }
  };

  const save = async () => {
    if (!body) return;
    setSaving(true);
    try {
      const res = await offerTemplatesApi.update(activeId, { name, template: body });
      if (!res?.success) throw new Error(res?.message || "Could not save");
      apply(res.data as OfferTemplateList);
      toast.success("Saved. New offers use it right away. Offers already sent keep their original copy.");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || "Could not save the template.");
    } finally { setSaving(false); }
  };

  // ── Files ────────────────────────────────────────────────────────────────

  const uploadImage = async (kind: OfferImageKind, file?: File) => {
    if (!file || !activeId) return;
    const limit = kind === "signature" || kind === "stamp" ? 2 : 5;
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size > limit * 1024 * 1024) return void toast.error(`Choose a PNG or JPG image under ${limit} MB.`);
    const artwork = kind === "background" ? await detectLetterheadMargins(file) : null;
    setBusy(`image-${kind}`);
    try {
      const res = await offerTemplatesApi.uploadImage(activeId, kind, file);
      const field = IMAGE_FIELD[kind];
      patchStored({ [field]: res.data.template[field] } as Partial<OfferTemplate>);
      if (artwork) {
        // Start the text below the header artwork and stop above the footer artwork, with a small gap.
        patch({ marginTopMm: Math.min(120, Math.max(6, Math.ceil(artwork.topMm + 6))), marginBottomMm: Math.min(100, Math.max(6, Math.ceil(artwork.bottomMm + 6))) });
        toast.success("Uploaded. Margins were set to clear your artwork. Check the preview, then save.");
      } else toast.success("Image uploaded.");
    } catch (error: any) { toast.error(error?.response?.data?.message || "Could not upload the image."); }
    finally { setBusy(null); }
  };

  const removeImage = async (kind: OfferImageKind) => {
    setBusy(`image-${kind}`);
    try {
      await offerTemplatesApi.removeImage(activeId, kind);
      patchStored({ [IMAGE_FIELD[kind]]: "" } as Partial<OfferTemplate>);
    } catch (error: any) { toast.error(error?.response?.data?.message || "Could not remove the image."); }
    finally { setBusy(null); }
  };

  const uploadPdf = async (role: "form" | "letterhead", file?: File) => {
    if (!file || !activeId) return;
    if (file.type !== "application/pdf") return void toast.error("Choose a PDF file.");
    setBusy(`pdf-${role}`);
    try {
      const res = await offerTemplatesApi.uploadPdf(activeId, role, file);
      if (role === "form") { patchStored({ pdf: res.data.template.pdf }); setTab("pdfform"); toast.success("PDF form uploaded. Fillable fields are filled automatically. For a flat PDF, set the field positions."); }
      else { patchStored({ letterheadPdf: res.data.template.letterheadPdf }); toast.success("Letterhead PDF uploaded. Its first page is used behind every page. Set the top and bottom margins to clear the artwork."); }
    } catch (error: any) { toast.error(error?.response?.data?.message || "Could not upload the PDF."); }
    finally { setBusy(null); }
  };

  const removePdf = async (role: "form" | "letterhead") => {
    if (role === "form" && confirm !== "pdf") return setConfirm("pdf");
    setConfirm(null);
    setBusy(`pdf-${role}`);
    try {
      await offerTemplatesApi.removePdf(activeId, role);
      if (role === "form") { patchStored({ pdf: null, pdfFields: {} }); setRows([]); setTab("content"); toast.success("PDF form removed. Offers use the built-in letter."); }
      else patchStored({ letterheadPdf: null });
    } catch (error: any) { toast.error(error?.response?.data?.message || "Could not remove the PDF."); }
    finally { setBusy(null); }
  };

  // ── Content helpers ──────────────────────────────────────────────────────

  const insertPlaceholder = (key: string) => {
    const target = focused.current;
    if (!target || !document.body.contains(target.element)) return void toast.message("Click inside a text field first, then choose a detail to insert.");
    const { element, apply: set } = target;
    const token = `{{${key}}}`;
    const start = element.selectionStart ?? element.value.length;
    const end = element.selectionEnd ?? start;
    set(element.value.slice(0, start) + token + element.value.slice(end));
    requestAnimationFrame(() => { element.focus(); element.setSelectionRange(start + token.length, start + token.length); });
  };

  const updateBlock = (id: string, changes: Partial<OfferBlock>) => patch({ blocks: draft!.blocks.map((item) => (item.id === id ? { ...item, ...changes } : item)) });
  const moveBlock = (index: number, direction: -1 | 1) => {
    const blocks = [...draft!.blocks];
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    patch({ blocks });
  };
  const addBlock = (type: BlockType) => {
    if (draft!.blocks.length >= MAX_BLOCKS) return void toast.error(`A letter can have up to ${MAX_BLOCKS} blocks.`);
    patch({ blocks: [...draft!.blocks, block(type)] });
  };
  const applyStarter = (key: string) => {
    const starter = STARTERS.find((item) => item.key === key);
    if (!starter) return;
    if (confirm !== `starter-${key}` && ((draft!.layout === "CUSTOM" && draft!.blocks.length > 0) || draft!.layout === "STANDARD")) return setConfirm(`starter-${key}`);
    setConfirm(null);
    patch(clone(starter.patch));
    toast.message(`"${starter.label}" loaded. Edit the text, then save.`);
  };

  const warnings = useMemo(() => {
    if (!draft) return [] as string[];
    const out: string[] = [];
    const check = (label: string, text: string) => { const bad = unknownOfferPlaceholders(text); if (bad.length) out.push(`${label}: ${bad.map((token) => `{{${token}}}`).join(", ")} is not a known detail and will print blank.`); };
    check("Title", draft.title); check("Greeting", draft.greeting); check("Introduction", draft.introduction); check("Footer note", draft.footer);
    check("Date line", draft.dateLine); check("Closing", draft.closingText); check("Acceptance text", draft.acceptanceText);
    draft.terms.forEach((term, index) => check(`Term ${index + 1}`, term));
    draft.blocks.forEach((item, index) => check(`Block ${index + 1}`, item.text));
    const keys = rows.map((row) => row.key.trim()).filter(Boolean);
    const duplicate = keys.find((key, index) => keys.indexOf(key) !== index);
    if (duplicate) out.push(`Field position "${duplicate}" is listed twice. Only the last one is used.`);
    if (draft.layout === "CUSTOM" && draft.blocks.length === 0) out.push("This custom letter has no content yet. Add a paragraph below.");
    return out;
  }, [draft, rows]);

  if (loading || !list || !draft || !saved) {
    return (
      <div className="mx-auto max-w-[1600px] space-y-4 pb-12" aria-busy="true" aria-label="Loading offer letter templates">
        <div className="skeleton-shimmer h-20 rounded-3xl" />
        <div className="grid gap-4 lg:grid-cols-2"><div className="skeleton-shimmer h-[560px] rounded-3xl" /><div className="skeleton-shimmer h-[560px] rounded-3xl" /></div>
      </div>
    );
  }

  const text = (id: string, label: string, value: string, onChange: (value: string) => void, opts: { multiline?: boolean; rows?: number; hint?: string; placeholder?: string } = {}) => (
    <Field key={id} id={id} label={label} value={value} onChange={onChange} onFocusField={onFocusField(onChange)} {...opts} />
  );

  const uploadButton = (label: string, kind: string, accept: string, onPick: (file?: File) => void) => (
    <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 ${busy ? "pointer-events-none opacity-60" : ""}`}>
      {busy === kind ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{label}
      <input type="file" accept={accept} className="hidden" disabled={Boolean(busy)} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; onPick(file); }} />
    </label>
  );

  const imageCard = (kind: OfferImageKind, title: string, description: string, extra?: ReactNode) => {
    const url = String(draft[IMAGE_FIELD[kind]] || "");
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><p className="text-[13px] font-semibold text-slate-900">{title}</p><p className="mt-0.5 text-[11px] leading-4 text-slate-500">{description}</p></div>
          {url ? <AuthenticatedImage src={url} alt={`${title} preview`} className={`shrink-0 rounded-lg border border-slate-200 bg-white object-contain ${kind === "background" ? "h-20 w-14" : "h-12 max-w-[7.5rem]"}`} /> : <span className="flex h-12 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 text-slate-300"><ImageIcon className="h-5 w-5" /></span>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {uploadButton(url ? "Replace" : "Upload", `image-${kind}`, "image/png,image/jpeg", (file) => void uploadImage(kind, file))}
          {url && <button type="button" onClick={() => void removeImage(kind)} disabled={Boolean(busy)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-3.5 w-3.5" />Remove</button>}
          {url && extra}
        </div>
      </div>
    );
  };

  const slider = (label: string, key: "marginTopMm" | "marginBottomMm" | "marginSideMm", min: number, max: number) => (
    <label className="block">
      <span className="flex items-center justify-between text-xs font-semibold text-slate-700"><span>{label}</span><span className="tabular-nums text-slate-500">{draft[key]} mm</span></span>
      <input type="range" min={min} max={max} step={1} value={draft[key]} onChange={(event) => update(key, Number(event.target.value))} className="mt-2 w-full accent-indigo-600" />
    </label>
  );

  const placeholderPanel = (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"><Braces className="h-3.5 w-3.5 text-indigo-600" /> Insert candidate details</p>
      <p className="mt-1 text-[11px] leading-4 text-slate-500">Click inside any text box, then choose a detail. It is filled in for each candidate when the offer is created.</p>
      {(["Candidate", "Job", "Pay", "Company"] as const).map((group) => (
        <div key={group} className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{group}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {OFFER_PLACEHOLDERS.filter((item) => item.group === group).map((item) => (
              <button key={item.key} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insertPlaceholder(item.key)} title={`{{${item.key}}}`} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800">{item.label}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  // ── Content tab ──────────────────────────────────────────────────────────

  const termsEditor = (
    <Section title="Terms and conditions" hint={`Printed as a bulleted list. ${draft.terms.length} of ${MAX_TERMS} used.`}>
      {draft.terms.map((term, index) => (
        <div key={index} className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-600">{index + 1}</span>
            <button type="button" onClick={() => update("terms", draft.terms.filter((_, i) => i !== index))} disabled={draft.terms.length <= 1} aria-label="Delete term" className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          {text(`term-${index}`, `Term ${index + 1}`, term, (value) => update("terms", draft.terms.map((entry, i) => (i === index ? value : entry))), { multiline: true, rows: 2 })}
        </div>
      ))}
      <button type="button" onClick={() => update("terms", [...draft.terms, ""])} disabled={draft.terms.length >= MAX_TERMS} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"><Plus className="h-3.5 w-3.5" /> Add term</button>
    </Section>
  );

  const blocksEditor = (
    <Section title="Letter content" hint="Write the letter as headings, paragraphs and bullet points. A page break starts a new page, for example before an Annexure.">
      {draft.blocks.length === 0 && <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500">No content yet. Add a paragraph below, or load a sample letter above.</p>}
      {draft.blocks.map((item, index) => (
        <div key={item.id} className={`rounded-2xl border bg-white p-3 ${item.type === "pagebreak" ? "border-dashed border-indigo-300 bg-indigo-50/40" : "border-slate-200"}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-600">{index + 1}</span>
              <select value={item.type} onChange={(event) => updateBlock(item.id, { type: event.target.value as BlockType })} aria-label="Block type" className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500">
                {(Object.keys(BLOCK_LABEL) as BlockType[]).map((type) => <option key={type} value={type}>{BLOCK_LABEL[type]}</option>)}
              </select>
            </div>
            <div className="flex gap-0.5">
              <button type="button" onClick={() => moveBlock(index, -1)} disabled={index === 0} aria-label="Move up" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => moveBlock(index, 1)} disabled={index === draft.blocks.length - 1} aria-label="Move down" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => patch({ blocks: draft.blocks.filter((entry) => entry.id !== item.id) })} aria-label="Delete block" className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          {item.type === "pagebreak" || item.type === "spacer" ? (
            <p className="mt-2 text-[11px] text-slate-500">{item.type === "pagebreak" ? "Everything after this starts on a new page." : "Adds an empty line."}</p>
          ) : (
            <div className="mt-2">{text(`block-${item.id}`, BLOCK_LABEL[item.type], item.text, (value) => updateBlock(item.id, { text: value }), { multiline: true, rows: item.type === "heading" ? 1 : 4 })}</div>
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5">
        {([["paragraph", "Paragraph"], ["heading", "Heading"], ["bullet", "Bullet point"], ["pagebreak", "Page break"], ["spacer", "Blank space"]] as Array<[BlockType, string]>).map(([type, label]) => (
          <button key={type} type="button" onClick={() => addBlock(type)} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"><Plus className="h-3 w-3" />{label}</button>
        ))}
      </div>
    </Section>
  );

  const contentPanel = (
    <div className="space-y-7">
      <Section title="Start from a sample" hint="Loads ready-made content you can edit. It replaces the current content.">
        <div className="grid gap-2 sm:grid-cols-2">
          {STARTERS.map((starter) => (
            <button key={starter.key} type="button" onClick={() => applyStarter(starter.key)} className={`rounded-2xl border p-3 text-left transition ${confirm === `starter-${starter.key}` ? "border-rose-300 bg-rose-50" : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40"}`}>
              <span className="block text-[13px] font-semibold text-slate-900">{confirm === `starter-${starter.key}` ? "Click again to replace the content" : starter.label}</span>
              <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{starter.description}</span>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Heading">
        <Toggle checked={draft.showTitle} onChange={(value) => update("showTitle", value)} label="Show a title at the top" />
        {draft.showTitle && text("title", "Title", draft.title, (value) => update("title", value))}
        {draft.layout === "CUSTOM" && (
          <>
            <Toggle checked={draft.showDate} onChange={(value) => update("showDate", value)} label="Show the offer date" hint="Printed on the right, under the title." />
            {draft.showDate && text("dateLine", "Date line", draft.dateLine, (value) => update("dateLine", value), { hint: "For example: Date : {{offerDate}}" })}
          </>
        )}
      </Section>

      {draft.layout === "STANDARD" ? (
        <>
          <Section title="Opening">
            {text("greeting", "Greeting", draft.greeting, (value) => update("greeting", value))}
            {text("introduction", "Introduction", draft.introduction, (value) => update("introduction", value), { multiline: true, rows: 4 })}
            <Toggle checked={draft.includeDetailsTable} onChange={(value) => update("includeDetailsTable", value)} label="Show the offer details table" hint="Designation, department, location, joining date and salary." />
          </Section>
          {termsEditor}
        </>
      ) : (
        <>
          {blocksEditor}
          <Toggle checked={draft.includeDetailsTable} onChange={(value) => update("includeDetailsTable", value)} label="Show the offer details table before the content" hint="Usually off for a written letter, because the details are in the text." />
        </>
      )}

      <Section title="Candidate acceptance" hint="A block at the end for the candidate to sign.">
        <Toggle checked={draft.acceptanceEnabled} onChange={(value) => update("acceptanceEnabled", value)} label="Add an acceptance statement with Signature and Date lines" />
        {draft.acceptanceEnabled && text("acceptance", "Acceptance statement", draft.acceptanceText, (value) => update("acceptanceText", value), { multiline: true, rows: 3 })}
      </Section>

      {placeholderPanel}
    </div>
  );

  const layoutPicker = (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Letter style">
      {([
        ["CUSTOM", "Write my own letter", "Headings, paragraphs, bullets, page breaks. Best for a full offer letter with an Annexure."],
        ["STANDARD", "Standard layout", "Greeting, introduction, details table and terms. Quick to set up."],
      ] as const).map(([id, label, description]) => (
        <button key={id} type="button" role="radio" aria-checked={draft.layout === id} onClick={() => patch(id === "CUSTOM" ? { layout: "CUSTOM", includeDetailsTable: draft.layout === "CUSTOM" ? draft.includeDetailsTable : false, blocks: draft.blocks.length ? draft.blocks : [block("paragraph", "Dear {{candidateName}},"), block("paragraph", "")] } : { layout: "STANDARD", includeDetailsTable: true })} className={`relative rounded-2xl border p-3 text-left transition ${draft.layout === id ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/15" : "border-slate-200 bg-white hover:border-slate-300"}`}>
          {draft.layout === id && <Check className="absolute right-3 top-3 h-3.5 w-3.5 text-indigo-600" />}
          <span className="block text-[13px] font-semibold text-slate-900">{label}</span>
          <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{description}</span>
        </button>
      ))}
    </div>
  );

  // ── Letterhead tab ───────────────────────────────────────────────────────

  const letterheadPdfUrl = draft.letterheadPdf;
  const letterheadPanel = (
    <div className="space-y-7">
      <Section title="Letterhead layers" hint="Use any combination. Each layer is uploaded on its own, so a header can repeat on every page while the footer artwork appears on the last page only.">
        {imageCard("header", "Header image", "The strip across the top of the page. PNG or JPG, full page width.", (
          <Choice value={draft.headerPages} onChange={(value) => update("headerPages", value)} options={[["ALL", "Every page"], ["FIRST", "First page only"]]} />
        ))}
        {imageCard("footer", "Footer image", "The strip across the bottom, such as address and contact details.", (
          <Choice value={draft.footerPages} onChange={(value) => update("footerPages", value)} options={[["ALL", "Every page"], ["LAST", "Last page only"]]} />
        ))}
        {imageCard("background", "Full-page background", "A watermark or a complete A4 design behind every page (2480 × 3508 px works well). Margins are set to clear your artwork when you upload it.")}
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><p className="text-[13px] font-semibold text-slate-900">Letterhead PDF</p><p className="mt-0.5 text-[11px] leading-4 text-slate-500">Use the first page of a PDF as the letterhead on every page. Useful when your designer sent a PDF, not images.</p></div>
            <span className={`flex h-12 w-14 shrink-0 items-center justify-center rounded-lg ${letterheadPdfUrl ? "bg-emerald-50 text-emerald-700" : "border border-dashed border-slate-200 text-slate-300"}`}><FileText className="h-5 w-5" /></span>
          </div>
          {letterheadPdfUrl && <p className="mt-2 truncate text-[11px] font-semibold text-emerald-700">{letterheadPdfUrl.fileName || "letterhead.pdf"}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {uploadButton(letterheadPdfUrl ? "Replace PDF" : "Upload PDF", "pdf-letterhead", "application/pdf", (file) => void uploadPdf("letterhead", file))}
            {letterheadPdfUrl && <button type="button" onClick={() => void removePdf("letterhead")} disabled={Boolean(busy)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-3.5 w-3.5" />Remove</button>}
          </div>
        </div>
        <Toggle checked={draft.standardHeader} onChange={(value) => update("standardHeader", value)} label="Print company logo, name and address at the top" hint="From your company profile. Turn this off when your uploaded design already has them." />
      </Section>

      <Section title="Text area" hint="Header and footer image heights are added automatically. Space for the footer is kept on every page.">
        <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
          {slider("Top", "marginTopMm", 6, 120)}
          {slider("Bottom", "marginBottomMm", 6, 100)}
          {slider("Left and right", "marginSideMm", 8, 45)}
        </div>
      </Section>

      <Section title="Text style">
        <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
          <div className="space-y-1.5"><span className="text-xs font-semibold text-slate-700">Typeface</span>
            <Choice value={draft.fontFamily} onChange={(value) => update("fontFamily", value)} options={[["SANS", "Modern"], ["SERIF", "Classic"]]} /></div>
          <label className="block"><span className="flex items-center justify-between text-xs font-semibold text-slate-700"><span>Text size</span><span className="tabular-nums text-slate-500">{draft.fontSizePt} pt</span></span>
            <input type="range" min={9} max={13} step={0.5} value={draft.fontSizePt} onChange={(event) => update("fontSizePt", Number(event.target.value))} className="mt-2 w-full accent-indigo-600" /></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold text-slate-700">Accent colour</span>
            <input type="color" value={draft.primaryColor} onChange={(event) => update("primaryColor", event.target.value)} className="h-9 w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-1" /></label>
        </div>
        <Toggle checked={draft.showPageNumbers} onChange={(value) => update("showPageNumbers", value)} label="Show page numbers" hint="Printed as Page 1 of 3 at the bottom right." />
        {text("footer", "Footer note", draft.footer, (value) => update("footer", value), { hint: "Small text at the bottom. It is left out when a footer image, background or letterhead PDF is used, so it never overlaps your design." })}
      </Section>
    </div>
  );

  // ── Signature tab ────────────────────────────────────────────────────────

  const signaturePanel = (
    <div className="space-y-7">
      <Section title="Closing">
        {text("closing", "Closing line", draft.closingText, (value) => update("closingText", value), { hint: "For example: Sincerely, — leave empty to skip it." })}
        {text("signatoryName", "Signatory name", draft.signatoryName, (value) => update("signatoryName", value), { placeholder: "Leave empty to print the company name", hint: "For example: Aswathkumar M" })}
        {text("signatoryTitle", "Signatory title", draft.signatoryTitle, (value) => update("signatoryTitle", value), { hint: "For example: Managing Partner" })}
        <Toggle checked={draft.showCompanyUnderSignature} onChange={(value) => update("showCompanyUnderSignature", value)} label="Print the company name under the signature" />
      </Section>
      <Section title="Signature and stamp" hint="Optional. Printed above the signatory name.">
        <div className="grid gap-3 sm:grid-cols-2">
          {imageCard("signature", "Signature", "A scanned signature on a white or transparent background.")}
          {imageCard("stamp", "Company stamp", "Printed beside the signature.")}
        </div>
      </Section>
    </div>
  );

  // ── PDF form tab (advanced) ──────────────────────────────────────────────

  const updateRow = (id: string, changes: Partial<Row>) => setRows((current) => current.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  const addRow = (key: string) => setRows((current) => [...current, { ...newPdfField(), id: `row-${++rowSeed}`, key }]);

  const pdfFormPanel = (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-[11px] leading-5 text-amber-900">
        <p className="font-semibold">Advanced: fill your own PDF form</p>
        <p className="mt-0.5">Use this only if you already have a finished offer letter PDF with blank spaces or form fields. Candidate details are written into it, and the content and letterhead settings are not used. To use your design as a letterhead and still write the content here, use the <strong>Letterhead</strong> tab instead.</p>
      </div>
      <div className={`rounded-2xl border p-5 ${hasPdfForm ? "border-emerald-200 bg-emerald-50/60" : "border-dashed border-slate-300 bg-slate-50/60"}`}>
        <div className="flex items-start gap-3">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${hasPdfForm ? "bg-emerald-100 text-emerald-700" : "bg-white text-slate-400 ring-1 ring-slate-200"}`}><FileText className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-900">{hasPdfForm ? draft.pdf?.fileName || "PDF form" : "No PDF form uploaded"}</p><p className="mt-0.5 text-[11px] leading-5 text-slate-600">{hasPdfForm ? "Every offer is made from this PDF." : "Upload a PDF to fill in."}</p></div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {uploadButton(hasPdfForm ? "Replace PDF" : "Upload PDF", "pdf-form", "application/pdf", (file) => void uploadPdf("form", file))}
          {hasPdfForm && <button type="button" onClick={() => void removePdf("form")} className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${confirm === "pdf" ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><Trash2 className="h-3.5 w-3.5" />{confirm === "pdf" ? "Click again to remove" : "Use the built-in letter instead"}</button>}
        </div>
      </div>
      {hasPdfForm && (
        <>
          <p className="rounded-xl bg-indigo-50/70 px-3.5 py-3 text-[11px] leading-5 text-indigo-900"><strong>Fillable PDF:</strong> fields named like candidate_name or joining date are filled automatically. <strong>Flat PDF:</strong> add each detail below with its position, measured in points from the top-left (an A4 page is about 595 × 842).</p>
          <div className="flex flex-wrap gap-1.5">
            {OFFER_PLACEHOLDERS.filter((item) => !rows.some((row) => row.key === item.key)).slice(0, 12).map((item) => (
              <button key={item.key} type="button" onClick={() => addRow(item.key)} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"><Plus className="h-3 w-3" />{item.label}</button>
            ))}
            <button type="button" onClick={() => addRow("")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"><Plus className="h-3 w-3" />Custom PDF field</button>
          </div>
          <datalist id="pdf-field-names">{PDF_FIELD_SUGGESTIONS.map((key) => <option key={key} value={key} />)}</datalist>
          {rows.map((row) => (
            <div key={row.id} className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-2">
                <input list="pdf-field-names" value={row.key} onChange={(event) => updateRow(row.id, { key: event.target.value })} placeholder="Detail or PDF field name" aria-label="Detail" className={`${inputClass} font-medium`} />
                <button type="button" onClick={() => setRows((current) => current.filter((entry) => entry.id !== row.id))} aria-label="Remove position" className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {([["page", "Page"], ["x", "Left"], ["y", "Top"], ["fontSize", "Size"], ["maxWidth", "Width"]] as const).map(([key, label]) => (
                  <label key={key} className="block"><span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</span><input type="number" min={key === "fontSize" ? 6 : key === "page" ? 1 : 0} value={row[key]} onChange={(event) => updateRow(row.id, { [key]: Number(event.target.value) } as Partial<Row>)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-1.5 text-xs outline-none focus:border-indigo-500 focus:bg-white" /></label>
                ))}
                <label className="block"><span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Colour</span><input type="color" value={row.color} onChange={(event) => updateRow(row.id, { color: event.target.value })} className="mt-1 h-[30px] w-full cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5" /></label>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );

  const tabs: Array<[Tab, string, typeof FileText]> = [["content", "Content", FileText], ["letterhead", "Letterhead", LayoutTemplate], ["signature", "Signature", PenLine], ["pdfform", "PDF form", Layers]];

  return (
    <div className="mx-auto max-w-[1600px] pb-16">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white px-5 py-4 shadow-sm lg:sticky lg:top-3 lg:z-30 lg:bg-white/90 lg:backdrop-blur">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/onboarding" aria-label="Back to onboarding" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /></Link>
          <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-600">Onboarding studio</p><h1 className="truncate text-lg font-semibold tracking-tight text-slate-950">Offer letter templates</h1></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ${dirty ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"}`}><span className={`h-1.5 w-1.5 rounded-full ${dirty ? "animate-pulse bg-amber-500" : "bg-emerald-500"}`} />{dirty ? "Unsaved changes" : "All changes saved"}</span>
          {dirty && <button type="button" onClick={() => { const item = list.items.find((entry) => entry.id === activeId); if (item) activate(item); }} disabled={saving} className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Discard</button>}
          {!hasPdfForm && draft.layout === "STANDARD" && <button type="button" onClick={() => { if (confirm !== "reset") return setConfirm("reset"); setConfirm(null); patch({ ...STANDARD_WORDING, terms: [...STANDARD_WORDING.terms] }); toast.message("Standard wording restored. Save to keep it."); }} className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${confirm === "reset" ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><RotateCcw className="h-3.5 w-3.5" />{confirm === "reset" ? "Click again to confirm" : "Reset wording"}</button>}
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-indigo-500 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(67,56,202,0.5),inset_0_1px_0_rgba(255,255,255,0.18)] transition hover:from-indigo-500 hover:to-indigo-700 disabled:opacity-50">{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}Save template</button>
        </div>
      </div>

      <div className="mb-5 flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {list.items.map((item) => {
            const active = item.id === activeId;
            return (
              <button key={item.id} type="button" onClick={() => selectTemplate(item.id)} aria-current={active ? "page" : undefined} className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition ${active ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
                <FileText className={`h-4 w-4 ${active ? "text-indigo-300" : "text-slate-400"}`} />{active ? name || item.name : item.name}
                {item.isDefault && <Star className={`h-3.5 w-3.5 ${active ? "fill-amber-300 text-amber-300" : "fill-amber-400 text-amber-400"}`} aria-label="Default template" />}
              </button>
            );
          })}
        </div>
        <div ref={menuRef} className="relative shrink-0 border-l border-slate-200 pl-1.5">
          <button type="button" onClick={() => setMenuOpen((open) => !open)} disabled={list.items.length >= MAX_TEMPLATES || busy === "create"} aria-expanded={menuOpen} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3.5 py-2 text-[13px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50">{busy === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}New template</button>
          {menuOpen && (
            <div className="absolute right-0 z-30 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl">
              <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Start from</p>
              {STARTERS.map((starter) => (
                <button key={starter.key} type="button" onClick={() => void createTemplate(starter.key)} className="block w-full rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-50"><span className="block text-[13px] font-semibold text-slate-900">{starter.label}</span><span className="block text-[11px] leading-4 text-slate-500">{starter.description}</span></button>
              ))}
              <div className="my-1 border-t border-slate-100" />
              <button type="button" onClick={() => void createTemplate(undefined, activeId)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-semibold text-slate-700 hover:bg-slate-50"><Copy className="h-4 w-4 text-slate-400" />Duplicate the current template</button>
            </div>
          )}
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section className="min-w-0 space-y-4">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 bg-gradient-to-b from-slate-50 to-white px-5 pb-4 pt-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <label htmlFor="template-name" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Template name</label>
                  <input id="template-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} className="mt-1 w-full rounded-lg border border-transparent bg-transparent px-0 text-base font-semibold text-slate-950 outline-none transition hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:px-2" />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {activeItem?.isDefault ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200"><Star className="h-3 w-3 fill-amber-400 text-amber-400" />Default for new offers</span>
                    : <button type="button" onClick={() => void makeDefault()} disabled={busy === "default"} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"><Star className="h-3 w-3" />Use for new offers</button>}
                  {!activeItem?.isDefault && list.items.length > 1 && <button type="button" onClick={() => void deleteTemplate()} disabled={busy === "delete"} aria-label="Delete template" className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold ${confirm === "delete" ? "bg-rose-50 text-rose-700" : "text-slate-400 hover:bg-rose-50 hover:text-rose-600"}`}>{confirm === "delete" ? "Click again to delete" : <Trash2 className="h-4 w-4" />}</button>}
                </div>
              </div>
              {hasPdfForm && tab !== "pdfform" && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-900">A PDF form is active, so the content and letterhead settings are not used. Open the <button type="button" onClick={() => setTab("pdfform")} className="font-semibold underline">PDF form</button> tab to remove it.</p>}
              <div role="tablist" className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
                {tabs.map(([id, label, Icon]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition ${tab === id ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}><Icon className="h-3.5 w-3.5" /><span className="truncate">{label}</span></button>
                ))}
              </div>
            </div>
            <div className="p-5 sm:p-6">
              {tab === "content" && <div className="space-y-7">{layoutPicker}{contentPanel}</div>}
              {tab === "letterhead" && letterheadPanel}
              {tab === "signature" && signaturePanel}
              {tab === "pdfform" && pdfFormPanel}
            </div>
          </div>

          {warnings.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
              <p className="flex items-center gap-1.5 text-xs font-semibold"><AlertTriangle className="h-3.5 w-3.5" />Check before saving</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-4">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
            </div>
          )}
        </section>

        <section className="min-w-0 lg:sticky lg:top-[5.5rem]">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-100 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
              <div className="flex min-w-0 items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${previewLoading ? "animate-pulse bg-amber-500" : previewError ? "bg-rose-500" : "bg-emerald-500"}`} /><p className="truncate text-xs font-semibold text-slate-700">{previewLoading ? "Updating preview…" : "Live preview · the PDF candidates receive"}</p></div>
              <div className="flex items-center gap-2"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-500">Sample candidate</span><button type="button" onClick={() => setRefreshTick((n) => n + 1)} aria-label="Refresh preview" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><RefreshCw className={`h-3.5 w-3.5 ${previewLoading ? "animate-spin" : ""}`} /></button></div>
            </div>
            <div className="relative h-[calc(100vh-11rem)] min-h-[520px] [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px]">
              {previewUrl && <iframe key={previewUrl} src={`${previewUrl}#toolbar=0&navpanes=0&view=FitH`} title="Offer letter preview" className={`h-full w-full border-0 transition-opacity ${previewLoading ? "opacity-50" : "opacity-100"}`} />}
              {!previewUrl && !previewError && <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Preparing preview…</div>}
              {previewError && (
                <div className="absolute inset-x-6 top-6 rounded-2xl border border-rose-200 bg-white p-4 text-xs text-rose-700 shadow-lg"><p className="font-semibold">Preview unavailable</p><p className="mt-1 leading-5">{previewError}</p><button type="button" onClick={() => setRefreshTick((n) => n + 1)} className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">Try again</button></div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

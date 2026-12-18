"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Award, FileText, Loader2, Palette, Printer, RefreshCw, ScrollText, ShieldCheck, Wallet } from "lucide-react";
import { offboardingApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { STANDARD_DOCS, isStandardDoc, type ExitDocumentData } from "@/lib/exitDocuments";
import ExitDocumentPaper from "./ExitDocumentPaper";
import { useFitZoom } from "./useFitZoom";

const DOC_ICONS: Record<string, typeof FileText> = {
  FF_STATEMENT: Wallet,
  CLEARANCE_CERTIFICATE: ShieldCheck,
  RELIEVING_LETTER: ScrollText,
  EXPERIENCE_LETTER: Award,
};

const TEMPLATE_EDITORS = new Set(["SUPER_ADMIN", "COMPANY_ADMIN", "HR"]);
const OPEN_STATUSES = new Set(["RESIGNED", "UNDER_HR_REVIEW", "NOTICE_PERIOD", "CLEARANCE_IN_PROGRESS"]);
const CLOSED_STATUSES = new Set(["REJECTED", "WITHDRAWN"]);

/*
 * Printing: the browser prints its own header and footer (page title, URL, date, page number)
 * into the page margin. A zero @page margin leaves no room for them, and the document supplies
 * its own margins in millimetres. This stylesheet is mounted only while this page is open.
 */
const PRINT_CSS = `
@page { size: A4; margin: 0; }
@media print {
  html, body { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
  body * { visibility: hidden !important; }
  .wpdoc-print-root, .wpdoc-print-root * { visibility: visible !important; }
  .wpdoc-viewer { display: block !important; min-height: 0 !important; height: auto !important; padding: 0 !important; background: #ffffff !important; }
  .wpdoc-viewer-stage { padding: 0 !important; overflow: visible !important; background: #ffffff !important; }
  .wpdoc-print-root { position: absolute !important; left: 0 !important; top: 0 !important; margin: 0 !important; zoom: 1 !important; box-shadow: none !important; }
  .wpdoc-print-root .wpdoc { min-height: 0 !important; overflow: visible !important; }
  .wpdoc-print-root .wpdoc-fixed { position: fixed !important; }
  .no-print { display: none !important; }
}
`;

export default function ExitDocumentViewer() {
  const params = useParams<{ exitId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { role } = useAuth();
  const exitId = String(params?.exitId || "");
  const requestedType = searchParams.get("type") || "FF_STATEMENT";
  const [docType, setDocType] = useState(requestedType);
  const [data, setData] = useState<ExitDocumentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { ref: stageRef, zoom } = useFitZoom<HTMLDivElement>(48);

  useEffect(() => setDocType(requestedType), [requestedType]);

  const load = useCallback(async (type: string) => {
    if (!exitId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await offboardingApi.getDocument(exitId, type);
      if (!res?.success || !res.data) throw new Error("Document data was not returned.");
      setData(res.data);
    } catch (err: any) {
      setData(null);
      setError(err?.response?.data?.message || err?.message || "Could not load this document.");
    } finally {
      setLoading(false);
    }
  }, [exitId]);

  useEffect(() => { void load(docType); }, [docType, load]);

  const customDocs = useMemo(() => (data?.template?.customTemplates || []).filter((item) => item.enabled), [data]);
  const docs = useMemo(() => [
    ...STANDARD_DOCS.map((doc) => ({ id: doc.id as string, label: doc.label })),
    ...customDocs.map((doc) => ({ id: doc.id, label: doc.name || doc.title })),
  ], [customDocs]);
  const activeLabel = docs.find((doc) => doc.id === docType)?.label || "Document";
  const employeeName = data?.employee?.name || "Employee";

  const selectDoc = (id: string) => {
    setDocType(id);
    router.replace(`/offboarding/${exitId}/documents?type=${encodeURIComponent(id)}`, { scroll: false });
  };

  // Chrome and Edge use the page title as the suggested PDF file name.
  useEffect(() => {
    if (!data) return;
    const previous = document.title;
    document.title = `${activeLabel} - ${employeeName}${data.employee?.code ? ` (${data.employee.code})` : ""}`;
    return () => { document.title = previous; };
  }, [activeLabel, data, employeeName]);

  const warnings: string[] = [];
  if (data) {
    const status = data.exit?.status || "";
    if (docType === "FF_STATEMENT" && !data.settlement) warnings.push("The full and final settlement has not been calculated yet. Calculate it before issuing this statement.");
    if (docType === "CLEARANCE_CERTIFICATE") {
      const pending = (data.clearances || []).filter((item) => item.status !== "CLEARED" && item.status !== "WAIVED").length;
      if (pending) warnings.push(`${pending} clearance item${pending === 1 ? " is" : "s are"} still pending. The certificate will show them as pending.`);
    }
    if (CLOSED_STATUSES.has(status)) warnings.push("This exit was rejected or withdrawn. Exit documents should not be issued for it.");
    else if ((docType === "RELIEVING_LETTER" || docType === "EXPERIENCE_LETTER" || !isStandardDoc(docType)) && OPEN_STATUSES.has(status)) {
      warnings.push("This employee is still serving notice or completing clearance. Relieving and experience letters are usually issued after the last working day.");
    }
  }

  const print = () => {
    if (!data) return;
    window.print();
  };

  return (
    <div className="wpdoc-viewer flex min-h-screen flex-col bg-[#eef0f5]">
      <style>{PRINT_CSS}</style>

      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Link href={`/offboarding/${encodeURIComponent(exitId)}?tab=DOCUMENTS`} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to exit case
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-600">Exit documents</p>
            <h1 className="truncate text-sm font-semibold text-slate-900">{loading && !data ? "Loading…" : `${activeLabel} · ${employeeName}`}</h1>
          </div>
          <div className="flex items-center gap-2">
            {role && TEMPLATE_EDITORS.has(role) && (
              <Link href={`/offboarding/templates?doc=${encodeURIComponent(docType)}`} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Palette className="h-3.5 w-3.5" /> Edit template
              </Link>
            )}
            <button type="button" onClick={print} disabled={!data || loading} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50">
              <Printer className="h-3.5 w-3.5" /> Print / Save as PDF
            </button>
          </div>
        </div>
        <nav aria-label="Documents" className="mx-auto flex max-w-[1400px] gap-1.5 overflow-x-auto px-4 pb-3 sm:px-6">
          {docs.map((doc) => {
            const Icon = DOC_ICONS[doc.id] || FileText;
            const active = doc.id === docType;
            return (
              <button key={doc.id} type="button" onClick={() => selectDoc(doc.id)} aria-current={active ? "page" : undefined} className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
                <Icon className="h-3.5 w-3.5" /> {doc.label}
              </button>
            );
          })}
        </nav>
      </header>

      {warnings.length > 0 && (
        <div className="no-print mx-auto mt-4 w-full max-w-[860px] space-y-2 px-4">
          {warnings.map((warning) => (
            <p key={warning} className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {warning}
            </p>
          ))}
        </div>
      )}

      <main ref={stageRef} className="wpdoc-viewer-stage flex flex-1 justify-center overflow-x-hidden px-4 py-6 sm:py-8">
        {loading && !data ? (
          <div className="flex h-64 items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Preparing document…</div>
        ) : error ? (
          <div className="no-print mt-10 max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <p className="text-sm font-semibold text-slate-900">This document could not be opened</p>
            <p className="mt-1 text-xs text-slate-500">{error}</p>
            <button type="button" onClick={() => void load(docType)} className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw className="h-3.5 w-3.5" /> Try again</button>
          </div>
        ) : data ? (
          <div className={`wpdoc-print-root shadow-[0_10px_40px_rgba(15,23,42,0.18)] transition-opacity ${loading ? "opacity-60" : ""}`} style={{ zoom }}>
            <ExitDocumentPaper data={data} />
          </div>
        ) : null}
      </main>
    </div>
  );
}

"use client";

import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import AuthenticatedImage, { resolveImageForCanvas } from "@/components/ui/AuthenticatedImage";
import {
  EXPERIENCE_PARAGRAPHS,
  PLACEHOLDERS,
  fillPlaceholders,
  formatInr,
  humanize,
  isStandardDoc,
  placeholderValues,
  rupeesInWords,
  type ExitBranding,
  type ExitDocumentData,
} from "@/lib/exitDocuments";
import "./exitDocument.css";

const FOOTNOTE_MM = 14;
const KNOWN = new Set(PLACEHOLDERS.map((item) => item.key));
const TOKEN = /(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/g;

/** Where the content area starts and ends for the chosen letterhead, in millimetres. */
export function letterheadLayout(branding: ExitBranding) {
  const mode = branding.letterheadMode || "STANDARD";
  const headerImage = mode === "HEADER_FOOTER" && Boolean(branding.headerImageUrl);
  const footerImage = mode === "HEADER_FOOTER" && Boolean(branding.footerImageUrl);
  const background = mode === "FULL_PAGE" && Boolean(branding.backgroundImageUrl);
  // The built-in letterhead appears only when no uploaded design already carries the company details.
  const builtInHeader = mode === "STANDARD" || (mode === "HEADER_FOOTER" && !headerImage) || (mode === "FULL_PAGE" && !background);
  const footnote = Boolean(branding.footer?.trim() || branding.registration?.trim()) && (mode === "STANDARD" || (mode === "HEADER_FOOTER" && !footerImage) || (mode === "FULL_PAGE" && !background));
  const top = (headerImage ? branding.headerHeightMm : 0) + branding.marginTopMm;
  const bottom = (footerImage ? branding.footerHeightMm : footnote ? FOOTNOTE_MM : 0) + branding.marginBottomMm;
  return { mode, headerImage, footerImage, background, builtInHeader, footnote, top, bottom, side: branding.marginSideMm };
}

/** Resolves the full-page letterhead to a URL a CSS background can use (private images need the session token). */
function usePageBackground(src: string, enabled: boolean) {
  const [loaded, setLoaded] = useState<{ src: string; url: string | null }>({ src: "", url: null });
  useEffect(() => {
    if (!enabled || !src) return;
    let cancelled = false;
    void resolveImageForCanvas(src).then((url) => { if (!cancelled) setLoaded({ src, url }); });
    return () => { cancelled = true; };
  }, [src, enabled]);
  return enabled && loaded.src === src ? loaded.url : null;
}

type PaperProps = {
  data: ExitDocumentData;
  /** preview: unknown placeholders are highlighted and empty text gets a hint. print: the issued document. */
  variant?: "print" | "preview";
  /** Studio only: dashed lines where the content area starts and ends. */
  showGuides?: boolean;
  className?: string;
};

export default function ExitDocumentPaper({ data, variant = "print", showGuides = false, className = "" }: PaperProps) {
  const template = data.template;
  const branding = template.branding;
  const [failedHeaderUrl, setFailedHeaderUrl] = useState("");
  const [failedFooterUrl, setFailedFooterUrl] = useState("");
  useEffect(() => {
    setFailedHeaderUrl("");
    setFailedFooterUrl("");
  }, [branding.headerImageUrl, branding.footerImageUrl]);
  // An inaccessible uploaded image must not suppress the built-in letterhead and leave
  // a blank header or footer in the preview or the issued document.
  const layoutBranding = {
    ...branding,
    headerImageUrl: failedHeaderUrl === branding.headerImageUrl ? "" : branding.headerImageUrl,
    footerImageUrl: failedFooterUrl === branding.footerImageUrl ? "" : branding.footerImageUrl,
  };
  const layout = letterheadLayout(layoutBranding);
  const values = placeholderValues(data);
  const pageArtwork = usePageBackground(branding.backgroundImageUrl, layout.background);
  const preview = variant === "preview";
  const org = data.organization || { name: "" };
  const emp = data.employee || {};
  const docType = data.docType;
  const custom = isStandardDoc(docType) ? null : template.customTemplates.find((item) => item.id === docType) || null;

  /** Placeholder text for one line. In the preview an unknown token stays visible in red. */
  const t = (value: string | undefined): ReactNode => {
    const text = String(value || "");
    if (!preview) return fillPlaceholders(text, values);
    return text.split(TOKEN).map((part, index) => {
      const match = part.match(/^\{\{\s*([a-zA-Z0-9_]+)\s*\}\}$/);
      if (!match) return <Fragment key={index}>{part}</Fragment>;
      return KNOWN.has(match[1])
        ? <Fragment key={index}>{values[match[1]]}</Fragment>
        : <span key={index} className="wpdoc-token-bad" title="Unknown placeholder">{part}</span>;
    });
  };
  const has = (value: string | undefined) => Boolean(String(value || "").trim());
  const paragraphs = (value: string | undefined) => String(value || "").split(/\n\s*\n/).map((item) => item.trim()).filter(Boolean);

  const style = {
    "--wpdoc-accent": branding.primaryColor || "#4f46e5",
    "--wpdoc-top": `${layout.top}mm`,
    "--wpdoc-bottom": `${layout.bottom}mm`,
    "--wpdoc-side": `${layout.side}mm`,
    "--wpdoc-header-h": `${branding.headerHeightMm}mm`,
    "--wpdoc-footer-h": `${branding.footerHeightMm}mm`,
    backgroundColor: branding.backgroundColor || "#ffffff",
  } as CSSProperties;

  const signatureArt = (
    <div className="wpdoc-sign-art">
      {branding.signatureImageUrl && <AuthenticatedImage src={branding.signatureImageUrl} alt="Authorized signature" className="sig" />}
      {branding.stampImageUrl && <AuthenticatedImage src={branding.stampImageUrl} alt="Company stamp" className="stamp" />}
    </div>
  );

  const companySignBlock = (label: string | undefined, align: "left" | "right" = "left") => (
    <div className={align === "right" ? "wpdoc-sign-right" : ""}>
      {signatureArt}
      {has(branding.signatoryName) && <p className="wpdoc-sign-sub" style={{ color: "#0f172a", fontWeight: 600 }}>{branding.signatoryName}</p>}
      <p className="wpdoc-sign-line">{t(label)}</p>
      <p className="wpdoc-sign-sub">{org.name}</p>
    </div>
  );

  const closingBlock = (closing: string | undefined, title: string | undefined, subtitle?: string) => (
    <div className="wpdoc-closing">
      {has(closing) && <p>{t(closing)}</p>}
      {signatureArt}
      {has(branding.signatoryName) && <p className="name">{branding.signatoryName}</p>}
      {has(title) && <p className="title">{t(title)}</p>}
      {has(subtitle) && <p className="wpdoc-muted">{t(subtitle)}</p>}
    </div>
  );

  const titleBlock = (title: string | undefined, subtitle?: string) => (
    <div className="wpdoc-title">
      <h1>{t(title)}</h1>
      {has(subtitle) && <p>{t(subtitle)}</p>}
    </div>
  );

  const addressBlock = (
    <div className="wpdoc-to">
      <p>To,</p>
      <p><strong>{emp.name}</strong></p>
      {emp.designation && <p>{emp.designation}{emp.code ? ` · ${emp.code}` : ""}</p>}
      {emp.department && <p className="wpdoc-muted">{emp.department}{emp.branch ? `, ${emp.branch}` : ""}</p>}
    </div>
  );

  const prose = (items: string[]) => items.length
    ? items.map((item, index) => <p key={index}>{t(item)}</p>)
    : preview ? [<p key="empty" className="wpdoc-empty">This document has no wording yet. Add it in the editor.</p>] : [];

  let body: ReactNode = null;

  if (docType === "FF_STATEMENT") {
    const section = template.FF_STATEMENT || {};
    const s = data.settlement;
    const earnings: Array<[string, number]> = s ? [
      [`Final month salary (${s.workedDaysInFinalMonth || 0} days worked)`, s.finalSalaryPayable],
      [`Leave encashment (${s.leaveEncashmentDays || 0} days)`, s.leaveEncashmentAmount],
      ["Approved expense reimbursements", s.pendingReimbursements],
      ["Overtime pay", s.overtimePay],
      ["Gratuity / ex-gratia bonus", s.gratuityOrBonus],
      ["Other earnings", s.otherEarnings],
    ] : [];
    const deductions: Array<[string, number]> = s ? [
      [`Loss of pay (${s.lopDays || 0} days)`, s.lopDeduction],
      [`Notice period shortfall (${s.noticeShortfallDays || 0} days)`, s.noticeShortfallDeduction],
      ["Unreturned asset recovery", s.assetRecoveryAmount],
      ["Salary advance / loan recovery", s.loanOrAdvanceRecovery],
      ["Statutory deductions (PF / PT / ESI)", s.statutoryDeductions],
      ["Other deductions", s.otherDeductions],
    ] : [];
    // Lines with no amount are left out; the final month salary always shows.
    const earningRows = earnings.filter(([, amount], index) => index === 0 || Number(amount) > 0);
    const deductionRows = deductions.filter(([, amount]) => Number(amount) > 0);
    const details: Array<[string, string | undefined]> = [
      ["Employee name", emp.name],
      ["Employee code", emp.code],
      ["Designation", emp.designation],
      ["Department", [emp.department, emp.branch].filter(Boolean).join(" · ")],
      ["Date of joining", emp.joiningDate],
      ["Last working day", emp.lastWorkingDay],
      ["Length of service", emp.tenure],
      ["Separation type", data.exit?.exitTypeLabel || humanize(data.exit?.exitType)],
      ["Payment mode", fillPlaceholders(section.paymentMode, values)],
      ...(s?.paymentReference ? [["Payment reference", String(s.paymentReference)] as [string, string]] : []),
    ].filter(([, value]) => has(value)) as Array<[string, string]>;
    const rows: Array<Array<[string, string | undefined]>> = [];
    for (let index = 0; index < details.length; index += 4) rows.push(details.slice(index, index + 4));
    const photo = branding.showEmployeePhoto && emp.avatarUrl;

    body = (
      <>
        {titleBlock(section.title, section.subtitle)}
        <table className="wpdoc-grid wpdoc-details">
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {rowIndex === 0 && photo && (
                  <td rowSpan={rows.length} style={{ width: "22mm" }}><AuthenticatedImage src={emp.avatarUrl} alt="" className="wpdoc-photo" /></td>
                )}
                {row.map(([label, value]) => <td key={label}><span className="k">{label}</span><span className="v">{value}</span></td>)}
                {Array.from({ length: 4 - row.length }).map((_, index) => <td key={`pad-${index}`} />)}
              </tr>
            ))}
          </tbody>
        </table>

        {s ? (
          <>
            <div className="wpdoc-split">
              <div>
                <div className="wpdoc-split-title">A. Earnings</div>
                <table className="wpdoc-grid">
                  <tbody>
                    {earningRows.map(([label, amount]) => <tr key={label}><td>{label}</td><td className="num">{formatInr(amount)}</td></tr>)}
                    <tr className="total"><td>Gross earnings (A)</td><td className="num">{formatInr(s.grossEarnings)}</td></tr>
                  </tbody>
                </table>
              </div>
              <div>
                <div className="wpdoc-split-title">B. Deductions &amp; recoveries</div>
                <table className="wpdoc-grid">
                  <tbody>
                    {deductionRows.length ? deductionRows.map(([label, amount]) => <tr key={label}><td>{label}</td><td className="num">{formatInr(amount)}</td></tr>) : <tr><td className="wpdoc-muted">No deductions</td><td className="num">Nil</td></tr>}
                    <tr className="total"><td>Total deductions (B)</td><td className="num">{formatInr(s.totalDeductions)}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div className="wpdoc-net">
              <div>
                <p className="wpdoc-net-label">Net amount payable (A − B)</p>
                <p className="wpdoc-net-words">{rupeesInWords(Number(s.netPayable || 0))}</p>
              </div>
              <p className="wpdoc-net-amount">{formatInr(s.netPayable)}</p>
            </div>
          </>
        ) : (
          <p className="wpdoc-muted" style={{ marginTop: "6mm", textAlign: "center" }}>The settlement has not been calculated yet.</p>
        )}

        <div className={`wpdoc-signs ${has(section.acceptanceTitle) ? "" : "single"}`}>
          {companySignBlock(section.signatoryTitle)}
          {has(section.acceptanceTitle) && (
            <div className="wpdoc-sign-right">
              <div className="wpdoc-sign-art" />
              <p className="wpdoc-sign-line">{t(section.acceptanceTitle)}</p>
              <p className="wpdoc-sign-sub">{emp.name}{emp.code ? ` (${emp.code})` : ""}</p>
            </div>
          )}
        </div>
      </>
    );
  } else if (docType === "CLEARANCE_CERTIFICATE") {
    const section = template.CLEARANCE_CERTIFICATE || {};
    const clearances = data.clearances || [];
    body = (
      <>
        {titleBlock(section.title, section.subtitle)}
        <div className="wpdoc-prose">{has(section.introduction) && <p>{t(section.introduction)}</p>}</div>
        <table className="wpdoc-grid" style={{ marginTop: "5mm" }}>
          <thead>
            <tr><th>Department</th><th>Item</th><th className="center">Status</th><th className="num">Recovery</th><th>Cleared by</th></tr>
          </thead>
          <tbody>
            {clearances.length ? clearances.map((item, index) => {
              const cleared = item.status === "CLEARED" || item.status === "WAIVED";
              return (
                <tr key={index}>
                  <td style={{ fontWeight: 600, color: "#0f172a" }}>{humanize(item.department)}</td>
                  <td>{item.itemName}</td>
                  <td className="center"><span className={`wpdoc-pill ${cleared ? "ok" : "wait"}`}>{humanize(item.status)}</span></td>
                  <td className="num">{Number(item.recoveryAmount) > 0 ? formatInr(item.recoveryAmount) : "Nil"}</td>
                  <td>{item.clearedBy || "—"}{cleared && item.clearedAt && item.clearedAt !== "Pending" ? <span className="wpdoc-muted"><br />{item.clearedAt}</span> : null}</td>
                </tr>
              );
            }) : <tr><td colSpan={5} className="wpdoc-muted center">No clearance items are recorded for this exit.</td></tr>}
          </tbody>
        </table>
        <div className="wpdoc-prose" style={{ marginTop: "5mm" }}>{has(section.closing) && <p>{t(section.closing)}</p>}</div>
        <div className={`wpdoc-signs ${has(section.rightSignatoryTitle) ? "" : "single"}`}>
          {companySignBlock(section.leftSignatoryTitle)}
          {has(section.rightSignatoryTitle) && (
            <div className="wpdoc-sign-right">
              <div className="wpdoc-sign-art" />
              <p className="wpdoc-sign-line">{t(section.rightSignatoryTitle)}</p>
              <p className="wpdoc-sign-sub">{org.name}</p>
            </div>
          )}
        </div>
      </>
    );
  } else if (docType === "RELIEVING_LETTER") {
    const section = template.RELIEVING_LETTER || {};
    body = (
      <>
        {titleBlock(section.title)}
        <div className="wpdoc-prose">
          {addressBlock}
          {has(section.subject) && <p className="wpdoc-subject">Sub: {t(section.subject)}</p>}
          {has(section.greeting) && <p>{t(section.greeting)}</p>}
          {prose(["paragraph1", "paragraph2", "paragraph3"].map((key) => section[key]).filter(has) as string[])}
        </div>
        {closingBlock(`Sincerely,\nFor ${org.name}`, section.signatoryTitle, section.signatorySubtitle)}
      </>
    );
  } else if (docType === "EXPERIENCE_LETTER") {
    const section = template.EXPERIENCE_LETTER || {};
    // A saved body replaces the four legacy paragraphs, so the editor and the print always agree.
    const text = has(section.body) ? paragraphs(section.body) : EXPERIENCE_PARAGRAPHS.map((key) => section[key]).filter(has) as string[];
    body = (
      <>
        {titleBlock(section.title, section.subtitle)}
        <div className="wpdoc-prose">{prose(text)}</div>
        {closingBlock(section.closingLabel, section.signatoryTitle, section.signatorySubtitle)}
      </>
    );
  } else if (custom) {
    body = (
      <>
        {titleBlock(custom.title, custom.subtitle)}
        <div className="wpdoc-prose">
          {custom.addressTo === "EMPLOYEE" && addressBlock}
          {has(custom.subject) && <p className="wpdoc-subject">Sub: {t(custom.subject)}</p>}
          {prose(paragraphs(custom.body))}
        </div>
        {closingBlock(custom.closingLabel, custom.signatoryTitle)}
      </>
    );
  } else {
    body = <p className="wpdoc-muted" style={{ textAlign: "center", marginTop: "20mm" }}>This document template is unavailable.</p>;
  }

  const contactLines = [org.email, org.phone, branding.website].filter((line) => has(line)) as string[];
  const initials = String(org.name || "C").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const showMeta = branding.showReference || branding.showDate;

  return (
    <article className={`wpdoc ${branding.fontFamily === "SERIF" ? "wpdoc--serif" : ""} ${className}`} style={style}>
      {/* Page colour as its own layer, so in print it fills every page, not only the text area. */}
      {/* The letterhead tiles at exactly A4 size, so page 2 onward carries it too. */}
      <div className="wpdoc-paper wpdoc-fixed" style={{ backgroundColor: branding.backgroundColor || "#ffffff", ...(pageArtwork ? { backgroundImage: `url("${pageArtwork}")`, backgroundSize: "210mm 297mm", backgroundRepeat: "repeat-y", backgroundPosition: "top center" } : {}) }} />
      {preview && <div className="wpdoc-pagebreaks" aria-hidden="true" />}
      {layout.headerImage && <AuthenticatedImage src={branding.headerImageUrl} alt="" aria-hidden="true" onLoadFailure={() => setFailedHeaderUrl(branding.headerImageUrl)} className="wpdoc-head-img wpdoc-fixed" />}
      {layout.footerImage && <AuthenticatedImage src={branding.footerImageUrl} alt="" aria-hidden="true" onLoadFailure={() => setFailedFooterUrl(branding.footerImageUrl)} className="wpdoc-foot-img wpdoc-fixed" />}
      {layout.footnote && (
        <div className="wpdoc-footnote wpdoc-fixed">
          {has(branding.registration) && <p className="wpdoc-reg">{t(branding.registration)}</p>}
          {has(branding.footer) && <p>{t(branding.footer)}</p>}
        </div>
      )}

      {showGuides && (
        <>
          <div className="wpdoc-guide" style={{ top: `${layout.top}mm` }}><span>Content starts</span></div>
          <div className="wpdoc-guide" style={{ bottom: `${layout.bottom}mm` }}><span style={{ top: "0.6mm" }}>Content ends</span></div>
          <div className="wpdoc-guide-side" style={{ left: `${layout.side}mm` }} />
          <div className="wpdoc-guide-side" style={{ right: `${layout.side}mm` }} />
        </>
      )}

      <table className="wpdoc-flow">
        <thead><tr><td><div className="wpdoc-space-top" /></td></tr></thead>
        <tfoot><tr><td><div className="wpdoc-space-bottom" /></td></tr></tfoot>
        <tbody>
          <tr>
            <td className="wpdoc-body">
              {layout.builtInHeader && (
                <header className="wpdoc-lh">
                  <div className="wpdoc-lh-brand">
                    {branding.showLogo !== false && <AuthenticatedImage src={org.logoUrl} alt="" className="wpdoc-lh-logo" fallback={<span className="wpdoc-lh-initials">{initials}</span>} />}
                    <div style={{ minWidth: 0 }}>
                      <p className="wpdoc-lh-name">{org.name}</p>
                      {has(branding.tagline) && <p className="wpdoc-lh-tagline">{t(branding.tagline)}</p>}
                      {org.address && <p className="wpdoc-lh-line">{org.address}</p>}
                    </div>
                  </div>
                  {contactLines.length > 0 && <p className="wpdoc-lh-contact">{contactLines.map((line, index) => <span key={index}>{line}<br /></span>)}</p>}
                </header>
              )}
              {showMeta && (
                <div className="wpdoc-meta">
                  <span>{branding.showReference && data.exit?.referenceNo ? <>Ref: <strong>{data.exit.referenceNo}</strong></> : null}</span>
                  <span>{branding.showDate ? <>Date: <strong>{data.generatedDate}</strong></> : null}</span>
                </div>
              )}
              {body}
            </td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}

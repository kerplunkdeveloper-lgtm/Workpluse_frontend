"use client";

import { useEffect, useMemo, useState, type RefObject } from "react";
import { resolveImageForCanvas } from "@/components/ui/AuthenticatedImage";
import { renderPayslipHtml, type PayslipHtmlData } from "@/lib/payslipHtml";

/**
 * Shows a company's own payslip HTML. The sandbox has no `allow-scripts`, so nothing in an uploaded file can run;
 * `allow-same-origin` is what lets the app size the frame and print it.
 */
export default function PayslipHtmlFrame({ template, data, frameRef }: { template: string; data: PayslipHtmlData; frameRef?: RefObject<HTMLIFrameElement | null> }) {
  const [height, setHeight] = useState(900);
  const source = data.values.logoUrl;
  const [logo, setLogo] = useState<{ source: string; url: string } | null>(null);

  // A private company logo needs the session token, which the frame cannot send on its own.
  useEffect(() => {
    let cancelled = false;
    void resolveImageForCanvas(source).then((url) => {
      if (!cancelled) setLogo({ source, url: url || "" });
    });
    return () => {
      cancelled = true;
    };
  }, [source]);

  const html = useMemo(
    () => renderPayslipHtml(template, { ...data, values: { ...data.values, logoUrl: logo?.source === source ? logo.url : "" } }),
    [template, data, logo, source],
  );

  return (
    <iframe
      ref={frameRef}
      title="Payslip"
      sandbox="allow-same-origin allow-modals"
      srcDoc={html}
      className="block w-full border-0 bg-white"
      style={{ height }}
      onLoad={(event) => {
        const body = event.currentTarget.contentDocument?.body;
        if (!body) return;
        const style = getComputedStyle(body);
        setHeight(Math.max(400, Math.ceil(body.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom))));
      }}
    />
  );
}

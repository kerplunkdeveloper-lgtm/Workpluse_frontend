"use client";

import { useState } from "react";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import { defaultBackground, overlayCss } from "@/lib/celebrationCard";
import { momentKindLabel, momentSubtitle, type Template } from "@/lib/celebrationTemplates";
import { defaultMessage, personInitials, type Moment } from "@/lib/celebrations";

/** The saved celebration template rendered for one person: their photo, name, role and the company branding. */
export default function CelebrationCardPreview({
  moment,
  template,
  companyName,
  logoUrl,
}: {
  moment: Moment;
  template: Template;
  companyName: string;
  logoUrl?: string | null;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const portrait = template.orientation === "portrait";
  const announcement = template.variant === "announcement";
  const royal = portrait && template.styleId === "royalPortrait";
  const background = template.background || defaultBackground(moment.kind);
  const subtitle = momentSubtitle(moment);
  const photoUrl = photoFailed ? null : moment.person.photoUrl;

  return (
    <div className="overflow-hidden">
      <div
        className="relative mx-auto w-full max-w-[760px]"
        style={{
          // The card itself is the size container, so every cqw unit scales with the card, not the page width.
          containerType: "inline-size",
          aspectRatio: portrait ? "630 / 1200" : "1200 / 630",
          backgroundColor: royal ? "#071bc4" : undefined,
          backgroundImage: royal ? undefined : `url(${background})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          fontFamily: '"Segoe UI", system-ui, sans-serif',
        }}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: template.background
              ? `linear-gradient(180deg, rgba(2, 6, 23, 0.16), rgba(2, 6, 23, 0.22)), ${overlayCss(template.styleId)}`
              : overlayCss(template.styleId),
          }}
        />
        <div
          className="absolute min-w-0 overflow-hidden text-white"
          style={{ inset: "5.3cqw", display: "flex", flexDirection: "column", justifyContent: portrait ? "center" : "flex-start", textAlign: portrait ? "center" : "left", paddingBottom: portrait ? "6cqw" : 0 }}
        >
          {royal && (
            <div className="pointer-events-none absolute left-0 right-0 top-[8cqw] font-semibold leading-none text-amber-300" style={{ fontSize: "5.4cqw" }}>
              {moment.kind === "Work anniversary" ? "Happy Anniversary" : "Happy Birthday"}
            </div>
          )}
          <div className="flex items-center" style={{ gap: "1.6cqw", justifyContent: portrait ? "center" : "flex-start" }}>
            <span className="grid place-items-center overflow-hidden bg-white/90" style={{ width: "6cqw", height: "6cqw", borderRadius: "1.5cqw" }}>
              {logoUrl && !logoFailed ? (
                <AuthenticatedImage src={logoUrl} alt={`${companyName} logo`} className="h-full w-full object-contain p-[0.5cqw]" onError={() => setLogoFailed(true)} />
              ) : (
                <span className="font-extrabold text-indigo-700" style={{ fontSize: "2.3cqw" }}>{companyName.slice(0, 2).toUpperCase()}</span>
              )}
            </span>
            <span className="truncate font-bold uppercase tracking-wide text-white/90" style={{ fontSize: "2.1cqw" }}>{companyName}</span>
          </div>

          <div className="flex items-center" style={{ marginTop: "3.2cqw", gap: portrait ? "1.8cqw" : "3.6cqw", flexDirection: portrait ? "column" : "row" }}>
            <span
              className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-white/20 font-extrabold"
              style={{ width: announcement ? "10cqw" : "14cqw", height: announcement ? "10cqw" : "14cqw", fontSize: announcement ? "3.5cqw" : "5cqw", boxShadow: "0 0 0 0.5cqw rgba(255,255,255,0.85)" }}
            >
              {photoUrl ? (
                <AuthenticatedImage src={photoUrl} alt={moment.name} className="h-full w-full object-cover" onError={() => setPhotoFailed(true)} />
              ) : (
                personInitials(moment.name)
              )}
            </span>
            <div className="min-w-0" style={{ width: portrait ? "100%" : undefined }}>
              <p className="font-bold uppercase text-white/80" style={{ fontSize: "2cqw", letterSpacing: "0.18em" }}>{momentKindLabel(moment)}</p>
              <h3 className="truncate font-extrabold leading-tight text-white" style={{ fontSize: "5.3cqw" }}>{moment.name}</h3>
              {subtitle && <p className="truncate text-white/80" style={{ fontSize: "2.3cqw" }}>{subtitle}</p>}
            </div>
          </div>

          {!announcement && (
            <p className="line-clamp-4 break-words text-white/95" style={{ marginTop: portrait ? "5cqw" : "3.4cqw", fontSize: "2.6cqw", lineHeight: 1.45, paddingBottom: "4cqw" }}>
              {defaultMessage(moment, companyName)}
            </p>
          )}
          <p className="absolute bottom-0 left-0 right-0 font-semibold text-white/70" style={{ fontSize: "1.85cqw", textAlign: portrait ? "center" : "left" }}>
            With appreciation, {companyName} People Team
          </p>
        </div>
      </div>
    </div>
  );
}

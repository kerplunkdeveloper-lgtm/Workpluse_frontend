"use client";

import { useState } from "react";
import { CalendarHeart } from "lucide-react";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import { defaultBackground } from "@/lib/celebrationCard";
import DesignedCard from "@/components/celebrations/DesignedCard";
import { backgroundOf, circleOf, customDesignDateLabel, momentKindLabel, momentSubtitle, type Template } from "@/lib/celebrationTemplates";
import { defaultMessage, momentWhen, personInitials, type Moment, type MomentKind } from "@/lib/celebrations";

const ROYAL_BACKGROUND = "linear-gradient(135deg, #071bc4 0%, #1b3bff 55%, #0a2a8a 100%)";

/** Artwork, readability scrim and company brand row shared by the one-person and group celebration cards. */
export function BannerShell({
  kind,
  template,
  companyName,
  logoUrl,
  scrim = "bg-gradient-to-b from-indigo-950/85 via-indigo-900/55 to-indigo-950/85 sm:bg-gradient-to-r sm:from-indigo-950/90 sm:via-indigo-900/60 sm:to-indigo-900/0",
  children,
}: {
  kind: MomentKind;
  template: Template;
  companyName: string;
  logoUrl?: string | null;
  scrim?: string;
  children: React.ReactNode;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  // A story design would be cropped to a meaningless strip in this wide banner, so it gets the plain blue too.
  const royal = template.styleId === "royalPortrait" || template.styleId === "royalLandscape" || template.styleId === "photoFrame";
  const artwork = backgroundOf(template) || defaultBackground(kind);

  return (
    <div
      className="relative isolate overflow-hidden text-white"
      style={{
        backgroundColor: "#1e1b4b",
        backgroundImage: royal ? ROYAL_BACKGROUND : `url(${artwork})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      {/* Scrim keeps white text readable on light artwork: top-down on phones, left-to-right once the row layout starts. */}
      <div aria-hidden="true" className={`absolute inset-0 -z-10 ${scrim}`} />

      <div className="flex flex-col gap-4 px-5 pb-6 pt-4 sm:gap-5 sm:px-8 sm:pb-8 sm:pt-5 lg:px-12 lg:pb-10">
        {/* The right padding leaves room for the pin / delete buttons that HR sees in the corner. */}
        <div className="flex min-w-0 items-center gap-2.5 pr-20">
          <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/95 shadow-sm sm:h-9 sm:w-9">
            {logoUrl && !logoFailed ? (
              <AuthenticatedImage src={logoUrl} alt={`${companyName} logo`} className="h-full w-full object-contain p-1" onError={() => setLogoFailed(true)} />
            ) : (
              <span className="text-[11px] font-bold text-indigo-700">{companyName.slice(0, 2).toUpperCase()}</span>
            )}
          </span>
          <span className="min-w-0 truncate text-xs font-bold uppercase tracking-[0.14em] text-white/95 sm:text-sm">{companyName}</span>
        </div>

        {children}
      </div>
    </div>
  );
}

/**
 * Weights stay at bold (700) or below: 800 renders as the extra-heavy "Segoe UI Black" on Windows.
 * Dashboard version of the celebration card: always spans the full width of the notice board and reflows
 * (stacked and centred on phones, a single row from tablet up). The shareable/downloadable card on the
 * Celebrations page keeps its fixed artboard; this one is built from normal flow so nothing can overlap.
 */
export default function CelebrationBanner({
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
  const subtitle = momentSubtitle(moment);
  const photoUrl = photoFailed ? null : moment.person.photoUrl;
  const when = momentWhen(moment);
  const ownDesign = template.styleId === "photoFrame" ? backgroundOf(template) : null;

  // The company's own artwork is shown whole, exactly as the downloaded card. The top strip holds HR's pin/delete buttons.
  if (ownDesign) {
    return (
      <div className="bg-[#1e1b4b] pt-14">
        <div className={`mx-auto w-full ${template.orientation === "portrait" ? "max-w-[380px]" : "max-w-[900px]"}`}>
          <DesignedCard input={{ background: ownDesign, styleId: "photoFrame", orientation: template.orientation, variant: template.variant, kindLabel: momentKindLabel(moment), name: moment.name, subtitle, message: "", companyName, dateLabel: customDesignDateLabel(moment), logoUrl: null, photoUrl, initials: personInitials(moment.name), circle: circleOf(template), showName: template.showName }} natural />
        </div>
      </div>
    );
  }

  return (
    <BannerShell kind={moment.kind} template={template} companyName={companyName} logoUrl={logoUrl}>
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:gap-7 sm:text-left">
          <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border-[3px] border-white bg-white/95 text-2xl font-bold text-indigo-800 shadow-xl shadow-slate-950/30 sm:h-28 sm:w-28 sm:text-3xl lg:h-32 lg:w-32 lg:text-4xl">
            {photoUrl ? (
              <AuthenticatedImage src={photoUrl} alt={moment.name} className="h-full w-full object-cover" onError={() => setPhotoFailed(true)} />
            ) : (
              personInitials(moment.name)
            )}
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-200! sm:text-xs">{momentKindLabel(moment)}</p>
            <h3 className="mt-1 break-words text-2xl font-bold leading-tight text-[#ffd23f] drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)] sm:text-4xl lg:text-5xl">{moment.name}</h3>
            {subtitle && <p className="mt-1.5 break-words text-sm font-semibold text-white/95 sm:text-base lg:text-lg">{subtitle}</p>}
            <p className="mt-3 line-clamp-2 hidden max-w-2xl text-sm font-medium leading-6 text-white/85 sm:block">{defaultMessage(moment, companyName)}</p>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-indigo-950/45 px-4 py-2 text-sm font-bold tracking-wide text-white ring-1 ring-white/30 backdrop-blur-sm sm:self-end lg:self-center">
            <CalendarHeart className="h-4 w-4 text-amber-200" aria-hidden="true" />
            {when}
          </span>
        </div>
    </BannerShell>
  );
}

"use client";

import { useState } from "react";
import RoyalPortraitCard from "@/components/celebrations/RoyalPortraitCard";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import DesignedCard from "@/components/celebrations/DesignedCard";
import { defaultBackground, overlayCss } from "@/lib/celebrationCard";
import { isDesign } from "@/lib/celebrationDesigns";
import { backgroundOf, circleOf, customDesignDateLabel, momentKindLabel, momentSubtitle, type Template } from "@/lib/celebrationTemplates";
import { defaultMessage, momentWhen, personInitials, type Moment } from "@/lib/celebrations";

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
  const framed = template.styleId === "photoFrame";
  const designed = isDesign(template.styleId) || framed;
  const background = backgroundOf(template) || defaultBackground(moment.kind);
  const subtitle = momentSubtitle(moment);
  const photoUrl = photoFailed ? null : moment.person.photoUrl;

  return (
    <div className="overflow-hidden">
      <div
        className={`relative mx-auto w-full ${portrait ? "max-w-[380px]" : "max-w-[760px]"}`}
        style={{
          // The card itself is the size container, so every cqw unit scales with the card, not the page width.
          containerType: "inline-size",
          aspectRatio: framed ? undefined : portrait ? (royal && template.format === "status" ? "630 / 1120" : "630 / 945") : "1200 / 630",
          backgroundColor: royal ? "#071bc4" : undefined,
          backgroundImage: royal || designed ? undefined : `url(${background})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          fontFamily: '"Segoe UI", system-ui, sans-serif',
        }}
      >
        {designed ? (
          <DesignedCard input={{ background, styleId: template.styleId, orientation: template.orientation, variant: template.variant, kindLabel: momentKindLabel(moment), name: moment.name, subtitle, message: announcement ? "" : defaultMessage(moment, companyName), companyName, dateLabel: framed ? customDesignDateLabel(moment) : momentWhen(moment), logoUrl: logoFailed ? null : logoUrl, photoUrl, initials: personInitials(moment.name), circle: circleOf(template), showName: template.showName }} natural={framed} />
        ) : royal ? (
          <RoyalPortraitCard kindLabel={momentKindLabel(moment)} name={moment.name} subtitle={subtitle} message={defaultMessage(moment, companyName)} dateLabel={momentWhen(moment)} companyName={companyName} logoUrl={logoFailed ? null : logoUrl} photoUrl={photoUrl} initials={personInitials(moment.name)} announcement={announcement} status={template.format === "status"} onLogoError={() => setLogoFailed(true)} onPhotoError={() => setPhotoFailed(true)} />
        ) : (
        <>
        <div
          className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: overlayCss(template.styleId, Boolean(backgroundOf(template))) }}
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
          <div className="flex w-fit max-w-full min-w-0 items-center" style={{ gap: "1.2cqw", justifyContent: portrait ? "center" : "flex-start", marginTop: portrait ? 0 : "4cqw" }}>
            <span className="grid shrink-0 place-items-center overflow-hidden bg-white/90" style={{ width: "6cqw", height: "6cqw", borderRadius: "1.5cqw" }}>
              {logoUrl && !logoFailed ? (
                <AuthenticatedImage src={logoUrl} alt={`${companyName} logo`} className="h-full w-full object-contain p-[0.5cqw]" onError={() => setLogoFailed(true)} />
              ) : (
                <span className="font-extrabold text-indigo-700" style={{ fontSize: "2.3cqw" }}>{companyName.slice(0, 2).toUpperCase()}</span>
              )}
            </span>
            <span className="min-w-0 truncate font-bold uppercase tracking-wide text-white" style={{ fontSize: "2.1cqw" }}>{companyName}</span>
          </div>

          <div className={`flex items-center ${portrait ? "" : `absolute left-0 right-0 ${announcement ? "top-1/2" : "top-[35%]"} -translate-y-1/2 flex-col text-center`}`} style={{ marginTop: portrait ? "3.2cqw" : 0, gap: portrait ? "1.8cqw" : "1.2cqw", flexDirection: "column" }}>
            <span
              className="grid shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white bg-white/95 font-extrabold text-indigo-800 shadow-xl shadow-slate-950/20"
              style={{ width: "clamp(58px, 13cqw, 104px)", height: "clamp(58px, 13cqw, 104px)", fontSize: "clamp(20px, 3.5cqw, 28px)" }}
            >
              {photoUrl ? (
                <AuthenticatedImage src={photoUrl} alt={moment.name} className="h-full w-full object-contain p-[0.5cqw]" onError={() => setPhotoFailed(true)} />
              ) : (
                personInitials(moment.name)
              )}
            </span>
            <div className="min-w-0 w-full">
              <p className="font-bold uppercase text-white/85" style={{ fontSize: "clamp(11px, 2cqw, 15px)", letterSpacing: "0.18em" }}>{momentKindLabel(moment)}</p>
              <h3 className="truncate font-extrabold leading-tight drop-shadow-sm" style={{ fontSize: "clamp(20px, 5.3cqw, 40px)", color: announcement ? "#ffffff" : "#ffd23f" }}>{moment.name}</h3>
              {subtitle && <p className="truncate font-semibold text-white" style={{ fontSize: "clamp(12px, 2.3cqw, 18px)" }}>{subtitle}</p>}
            </div>
          </div>

          {!announcement && (
            <p className={`line-clamp-3 break-words font-bold text-white ${portrait ? "" : "absolute bottom-[7cqw] left-0 right-0 mx-auto max-w-[82%] text-center"}`} style={{ marginTop: portrait ? "5cqw" : 0, fontSize: portrait ? "2.6cqw" : "clamp(13px, 1.9cqw, 16px)", lineHeight: 1.25, paddingBottom: portrait ? "4cqw" : 0 }}>
              {defaultMessage(moment, companyName)}
            </p>
          )}
          <p className="absolute bottom-0 left-0 right-0 text-center font-extrabold tracking-wide text-white drop-shadow-sm" style={{ fontSize: "clamp(14px, 2.5cqw, 18px)" }}>
            ▲ {momentWhen(moment)}
          </p>
        </div>
        </>
        )}
      </div>
    </div>
  );
}

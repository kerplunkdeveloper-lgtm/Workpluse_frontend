"use client";

import { useState } from "react";
import { CalendarHeart } from "lucide-react";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import CelebrationBanner, { BannerShell } from "@/components/dashboard/CelebrationBanner";
import { backgroundOf, momentSubtitle, type Template } from "@/lib/celebrationTemplates";
import { momentWhen, personInitials, type Moment, type MomentKind } from "@/lib/celebrations";

/** How many people are listed before the rest fold behind a button (a bulk import can bring hundreds). */
const PREVIEW = 6;

const COPY: Record<MomentKind, { eyebrow: string; headline: (n: number) => string; message: (company: string) => string }> = {
  Birthday: {
    eyebrow: "Happy birthday",
    headline: (n) => `${n} birthdays to celebrate`,
    message: (company) => `Wishing you all a wonderful birthday. Thanks for everything you bring to ${company}.`,
  },
  "Work anniversary": {
    eyebrow: "Work anniversaries",
    headline: (n) => `${n} milestones to celebrate`,
    message: (company) => `Congratulations, and thank you for every year with ${company}.`,
  },
  "New joiner": {
    eyebrow: "Welcome to the team",
    headline: (n) => `${n} new teammates`,
    message: (company) => `We are excited to have you at ${company}. Say hello when you see them!`,
  },
};

function PersonTile({ moment }: { moment: Moment }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const photoUrl = photoFailed ? null : moment.person.photoUrl;
  const subtitle = momentSubtitle(moment);
  const badge =
    moment.kind === "Work anniversary" && moment.years
      ? `${moment.years} ${moment.years === 1 ? "year" : "years"}`
      : moment.kind === "New joiner" && moment.daysAway !== 0
        ? momentWhen(moment)
        : null;

  return (
    <li className="flex min-w-0 items-center gap-3 rounded-2xl bg-indigo-950/50 p-3 ring-1 ring-white/20 backdrop-blur-sm">
      <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white bg-white/95 text-base font-bold text-indigo-800 shadow-lg shadow-slate-950/30">
        {photoUrl ? (
          <AuthenticatedImage src={photoUrl} alt={moment.name} className="h-full w-full object-cover" onError={() => setPhotoFailed(true)} />
        ) : (
          personInitials(moment.name)
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-bold leading-tight text-[#ffd23f]" title={moment.name}>{moment.name}</p>
        {subtitle && <p className="mt-0.5 truncate text-xs font-medium text-white/80" title={subtitle}>{subtitle}</p>}
        {badge && <span className="mt-1 inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white">{badge}</span>}
      </div>
    </li>
  );
}

/** One card for everyone who shares an occasion on the same day. */
export default function CelebrationGroupBanner({
  kind,
  moments,
  template,
  companyName,
  logoUrl,
}: {
  kind: MomentKind;
  moments: Moment[];
  template: Template;
  companyName: string;
  logoUrl?: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const copy = COPY[kind];
  const shown = expanded ? moments : moments.slice(0, PREVIEW);
  const hidden = moments.length - PREVIEW;
  const isToday = moments.every((moment) => moment.daysAway === 0);

  // With the company's own artwork, each person gets a card in that design.
  if (template.styleId === "photoFrame" && backgroundOf(template)) {
    return (
      <div className="space-y-2 bg-[#1e1b4b]">
        {shown.map((moment) => (
          <CelebrationBanner key={moment.id} moment={moment} template={template} companyName={companyName} logoUrl={logoUrl} />
        ))}
        {hidden > 0 && (
          <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} className="mx-auto mb-3 block rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold text-white ring-1 ring-white/30 hover:bg-white/25">
            {expanded ? "Show fewer" : `+${hidden} more`}
          </button>
        )}
      </div>
    );
  }

  return (
    // Tiles run the full width, so the scrim stays dark all the way across.
    <BannerShell kind={kind} template={template} companyName={companyName} logoUrl={logoUrl} scrim="bg-gradient-to-br from-indigo-950/90 via-indigo-900/70 to-indigo-950/80">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-200! sm:text-xs">{copy.eyebrow}</p>
          <h3 className="mt-1 text-2xl font-bold leading-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)] sm:text-3xl">{copy.headline(moments.length)}</h3>
          <p className="mt-1.5 max-w-2xl text-sm font-medium leading-6 text-white/85">{copy.message(companyName)}</p>
        </div>
        {isToday && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-indigo-950/45 px-4 py-2 text-sm font-bold tracking-wide text-white ring-1 ring-white/30 backdrop-blur-sm">
            <CalendarHeart className="h-4 w-4 text-amber-200" aria-hidden="true" />
            Today
          </span>
        )}
      </div>

      <ul className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${moments.length > 2 ? "lg:grid-cols-3" : ""}`}>
        {shown.map((moment) => (
          <PersonTile key={moment.id} moment={moment} />
        ))}
      </ul>

      {hidden > 0 && (
        <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} className="self-start rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold text-white ring-1 ring-white/30 transition hover:bg-white/25">
          {expanded ? "Show fewer" : `+${hidden} more`}
        </button>
      )}
    </BannerShell>
  );
}

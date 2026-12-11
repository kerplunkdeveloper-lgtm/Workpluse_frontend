"use client";

import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import { ROYAL, royalLayout, royalNameSize, royalScript, royalShowsKindLine, royalTitle, royalTitleSize } from "@/lib/royalPortrait";

const u = (px: number) => `${(px / ROYAL.W) * 100}cqw`;

type Props = {
  kindLabel: string;
  name: string;
  subtitle: string;
  message: string;
  dateLabel: string;
  companyName: string;
  logoUrl?: string | null;
  photoUrl?: string | null;
  initials: string;
  announcement?: boolean;
  status?: boolean;
  onLogoError?: () => void;
  onPhotoError?: () => void;
};

/** On-screen version of the downloaded Royal portrait card. Geometry comes from lib/royalPortrait.ts. */
export default function RoyalPortraitCard({ kindLabel, name, subtitle, message, dateLabel, companyName, logoUrl, photoUrl, initials, announcement, status, onLogoError, onPhotoError }: Props) {
  const L = royalLayout(status ? "status" : "card");
  const title = royalTitle(kindLabel);
  const { logo, photo } = L;
  const m = L.mid;
  const center: React.CSSProperties = { position: "absolute", left: 0, right: 0, textAlign: "center" };
  // Canvas text is positioned by baseline; HTML boxes by top, so lift each box by roughly its ascent.
  const at = (baseline: number, size: number): React.CSSProperties => ({ ...center, top: u(baseline - size * 0.92), fontSize: u(size), lineHeight: 1.1, whiteSpace: "nowrap" });

  return (
    <div className="absolute inset-0 overflow-hidden text-white" style={{ background: "radial-gradient(ellipse at 50% 42%, #1530e0 0%, #0716a6 100%)" }}>
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${L.W} ${L.H}`} aria-hidden="true">
        <defs>
          <radialGradient id="rp-gold" cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#fff0a8" />
            <stop offset="100%" stopColor="#e8a317" />
          </radialGradient>
        </defs>
        <circle cx="18" cy="14" r="98" fill="#fff" />
        <circle cx="114" cy="118" r="17" fill="url(#rp-gold)" />
        <g transform={`translate(0 ${m})`}>
        <circle cx="602" cy="402" r="58" fill="url(#rp-gold)" />
        <circle cx="646" cy="322" r="40" fill="url(#rp-gold)" />
        <circle cx="544" cy="346" r="12" fill="#fff" />
        <circle cx="552" cy="392" r="10" fill="url(#rp-gold)" />
        <circle cx="14" cy="432" r="40" fill="url(#rp-gold)" />
        <circle cx="46" cy="520" r="12" fill="#fff" />
        </g>
        <g transform={`translate(0 ${L.bottom})`}>
        <path d="M 29.7 1037.3 A 300 300 0 0 1 600.3 1037.3" fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="36" strokeLinecap="round" />
        <path d="M 99.3 1064.6 A 232 232 0 0 1 530.7 1064.6" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="26" strokeLinecap="round" />
        </g>
      </svg>

      {logoUrl ? (
        <span className="absolute grid place-items-center overflow-hidden rounded-full bg-white" style={{ left: u(logo.cx - logo.r), top: u(logo.cy - logo.r), width: u(logo.r * 2), height: u(logo.r * 2) }}>
          <AuthenticatedImage src={logoUrl} alt={`${companyName} logo`} className="h-[86%] w-[86%] object-contain" onError={onLogoError} />
        </span>
      ) : (
        <span className="absolute truncate text-right font-extrabold uppercase text-white/90" style={{ right: u(36), top: u(logo.cy - 14), maxWidth: u(230), fontSize: u(20) }}>{companyName}</span>
      )}

      <div style={{ ...at(L.happyY, 46), fontFamily: L.script, fontStyle: "italic", fontWeight: 500 }}>{royalScript(kindLabel)}</div>
      <div style={{ ...at(L.titleY, royalTitleSize(title)), fontWeight: 800, backgroundImage: "linear-gradient(180deg,#fff6c4,#f4b223)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{title}</div>

      <span className="absolute grid place-items-center overflow-hidden rounded-full bg-white font-extrabold text-indigo-900" style={{ left: u(photo.cx - photo.d / 2), top: u(photo.cy - photo.d / 2), width: u(photo.d), height: u(photo.d), border: `${u(8)} solid #fff`, fontSize: u(84) }}>
        {photoUrl ? <AuthenticatedImage src={photoUrl} alt={name} className="h-full w-full object-cover" onError={onPhotoError} /> : <span className="grid h-full w-full place-items-center bg-indigo-900 text-white">{initials}</span>}
      </span>

      {royalShowsKindLine(kindLabel) && <div className="font-bold uppercase text-white/85" style={{ ...at(L.kindY, 20), letterSpacing: "0.3em" }}>{kindLabel}</div>}
      <div className="font-extrabold" style={{ ...at(L.nameY, royalNameSize(name.slice(0, 26))), color: L.gold, left: u(30), right: u(30), overflow: "hidden", textOverflow: "ellipsis" }}>{name}</div>
      {subtitle && <div className="font-bold" style={{ ...at(L.subtitleY, 25), left: u(30), right: u(30), overflow: "hidden", textOverflow: "ellipsis" }}>{subtitle}</div>}
      {!announcement && message && (
        <p className="absolute break-words font-semibold text-white/95" style={{ left: u((L.W - L.messageWidth) / 2), width: u(L.messageWidth), top: u(L.messageY - 21 * 0.92), fontSize: u(21), lineHeight: `${L.messageLine / 21}`, textAlign: "center", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{message}</p>
      )}
      {dateLabel && (
        <div className="absolute flex items-baseline justify-end font-extrabold" style={{ right: u(L.W - L.dateRight), top: u(L.dateY - 40 * 0.92), fontSize: u(40), lineHeight: 1.1, gap: u(12) }}>
          <span style={{ fontSize: u(20) }}>▲</span>
          {dateLabel}
        </div>
      )}
    </div>
  );
}

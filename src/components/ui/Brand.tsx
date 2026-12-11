"use client";

import Link from "next/link";
import Image from "next/image";

interface BrandProps {
  href?: string;
  inverse?: boolean;
  compact?: boolean;
  /** Uses the transparent dark-text lockup for light landing surfaces. */
  landing?: boolean;
  /** Extra classes for the subtitle line, e.g. hide it on narrow screens. */
  subtitleClassName?: string;
  subtitle?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}

const SIZES = {
  sm: { box: "h-10 w-[112px] min-[360px]:w-[124px] sm:w-[150px]", mark: "h-10 w-10", sizes: "150px" },
  md: { box: "h-12 w-[184px]", mark: "h-12 w-12", sizes: "184px" },
  lg: { box: "h-14 w-[216px]", mark: "h-14 w-14", sizes: "216px" },
} as const;

export default function Brand({
  href = "/",
  inverse = false,
  compact = false,
  landing = false,
  subtitle,
  subtitleClassName = "block",
  className = "",
  size = "md",
}: BrandProps) {
  const s = SIZES[size];
  const lightLogoSrc = landing ? "/clocked-attendance-logo.png" : "/clocked-peoplemanagement-logo.png";
  const content = compact ? (
    <span className={`${s.mark} flex shrink-0 items-center justify-center rounded-2xl ${inverse ? "" : "bg-indigo-600 shadow-lg shadow-indigo-600/25"}`}>
      <svg aria-label="Clocked" role="img" viewBox="0 0 64 64" className="h-[72%] w-[72%]" fill="none">
        <path d="M49 17.5A24 24 0 1 0 49 46.5" stroke={inverse ? "#fff" : "#fff"} strokeWidth="8" strokeLinecap="round" />
        <path d="m22 32 7 7 14-15" stroke={inverse ? "#fff" : "#fff"} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  ) : inverse ? (
    <span className={`${s.box} inline-flex shrink-0 items-center`}>
      <Image src="/clocked-peoplemanagement-logo.png" alt="Clocked" width={866} height={288} sizes={s.sizes} className="h-auto w-full object-contain drop-shadow-[0_4px_10px_rgba(14,165,233,0.28)]" priority />
    </span>
  ) : (
    <div className="flex min-w-0 flex-col items-start">
      <span className={`${s.box} inline-flex items-center`}>
        <Image
          src={lightLogoSrc}
          alt="Clocked"
          width={2160}
          height={720}
          sizes={s.sizes}
          className={`h-auto w-full object-contain ${landing ? "brightness-0 saturate-100" : ""}`}
          style={landing ? { filter: "brightness(0) saturate(100%) invert(34%) sepia(98%) saturate(2474%) hue-rotate(214deg) brightness(96%) contrast(96%)" } : undefined}
          priority
        />
      </span>
      {subtitle && <span className={`mt-1 ${subtitleClassName} truncate pl-1 text-[10px] font-bold uppercase tracking-[0.16em] leading-none text-slate-500`}>{subtitle}</span>}
    </div>
  );

  return (
    <Link href={href} aria-label="Clocked home" suppressHydrationWarning className={`inline-flex items-center rounded-xl transition-opacity hover:opacity-95 ${className}`}>
      {content}
    </Link>
  );
}

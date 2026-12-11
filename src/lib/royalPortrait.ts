/**
 * Royal portrait card (630 x 945): the shared geometry used by both the canvas download
 * (celebrationCard.ts) and the on-screen preview (RoyalPortraitCard.tsx), so they match.
 */
const BASE = {
  W: 630,
  H: 945,
  bg: "#0a1fc8",
  gold: "#ffd23f",
  logo: { cx: 548, cy: 74, r: 46 },
  happyY: 122,
  titleY: 228,
  photo: { cx: 315, cy: 396, d: 252 },
  kindY: 566,
  nameY: 628,
  subtitleY: 670,
  messageY: 712,
  messageLine: 30,
  messageWidth: 470,
  dateY: 818,
  dateRight: 590,
  script: '"Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive',
} as const;

export type RoyalFormat = "card" | "status";
/** WhatsApp status / Instagram story: 9:16 (630 x 1120 logical, exported at 1080 x 1920). */
export const STATUS_HEIGHT = 1120;

/** Layout for a format. The taller status format spreads the extra height between header, photo block and footer. */
export function royalLayout(format: RoyalFormat = "card") {
  const H = format === "status" ? STATUS_HEIGHT : BASE.H;
  const extra = H - BASE.H;
  const top = Math.round(extra * 0.15);
  const mid = Math.round(extra * 0.5);
  const bottom = extra;
  return {
    ...BASE,
    H,
    top,
    mid,
    bottom,
    logo: { ...BASE.logo, cy: BASE.logo.cy + top },
    happyY: BASE.happyY + top,
    titleY: BASE.titleY + top,
    photo: { ...BASE.photo, cy: BASE.photo.cy + mid },
    kindY: BASE.kindY + mid,
    nameY: BASE.nameY + mid,
    subtitleY: BASE.subtitleY + mid,
    messageY: BASE.messageY + mid,
    dateY: BASE.dateY + bottom,
  };
}
export const ROYAL = royalLayout("card");


export const royalIsBirthday = (kindLabel: string) => /birthday/i.test(kindLabel);
export const royalIsWelcome = (kindLabel: string) => /welcome/i.test(kindLabel);
/** Script line above the gold title: "Happy Birthday" / "Happy Anniversary" / "Welcome to The Team". */
export const royalScript = (kindLabel: string) => (royalIsWelcome(kindLabel) ? "Welcome to" : "Happy");
export const royalTitle = (kindLabel: string) => (royalIsWelcome(kindLabel) ? "The Team" : royalIsBirthday(kindLabel) ? "Birthday" : "Anniversary");
/** Only anniversaries print a line ("9 YEARS TOGETHER") under the photo. */
export const royalShowsKindLine = (kindLabel: string) => !royalIsBirthday(kindLabel) && !royalIsWelcome(kindLabel);
export const royalTitleSize = (text: string) => Math.min(116, Math.floor(540 / (text.length * 0.56)));
export const royalNameSize = (name: string) => Math.min(56, Math.floor(540 / (Math.max(name.length, 1) * 0.56)));

import { resolveImageForCanvas } from "@/components/ui/AuthenticatedImage";
import { CARD_STYLES, defaultBackground, renderCardPng, styleFits, type CardOrientation, type CardStyleId, type PhotoCircle } from "./celebrationCard";
import { defaultMessage, momentWhen, personInitials, type Moment, type MomentKind } from "./celebrations";

 
 
export type Template = { styleId: CardStyleId; background: string | null; portraitBackground: string | null; orientation: CardOrientation; format: "card" | "status"; variant: "announcement" | "celebration"; circle: PhotoCircle | null; portraitCircle: PhotoCircle | null; showName: boolean };
export type SavedTemplates = Record<MomentKind, Template>;

/** Landscape and portrait cards each keep their own picture. */
export const backgroundOf = (template: Template) => (template.orientation === "portrait" ? template.portraitBackground : template.background);

export const circleOf = (template: Template) => (template.orientation === "portrait" ? template.portraitCircle : template.circle);

const storageKey = (orgId: string) => `wp-celebration-template:${orgId}`;
export const hasSavedTemplates = (orgId: string) => {
  try { return localStorage.getItem(storageKey(orgId)) !== null; } catch { return false; }
};
export const emptyTemplate = (): Template => ({ styleId: "default", background: null, portraitBackground: null, orientation: "landscape", format: "card", variant: "announcement", circle: null, portraitCircle: null, showName: false });
export const emptySaved = (): SavedTemplates => ({ Birthday: emptyTemplate(), "Work anniversary": emptyTemplate(), "New joiner": emptyTemplate() });

/** Short word for each occasion, used in file names and button text. */
export const KIND_NOUN: Record<MomentKind, string> = { Birthday: "birthday", "Work anniversary": "anniversary", "New joiner": "welcome" };

function cleanTemplate(value: unknown): Template {
  const raw = (value ?? {}) as Partial<Template>;
  const orientation = raw.orientation === "portrait" ? "portrait" : "landscape";
  const royal = raw.styleId === "royalPortrait" && orientation === "portrait";
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  // Copies saved before the two pictures were separate hold one, for the orientation then in use.
  const legacy = !("portraitBackground" in raw) && orientation === "portrait";
  return {
    // A royal style saved against the other orientation is dropped.
    styleId: CARD_STYLES.some((s) => s.id === raw.styleId && styleFits(s.id, orientation)) ? (raw.styleId as CardStyleId) : "default",
    background: legacy ? null : text(raw.background),
    portraitBackground: text(legacy ? raw.background : raw.portraitBackground),
    orientation,
    // WhatsApp-status size exists only for the Royal portrait layout.
    format: royal && raw.format === "status" ? "status" : "card",
    circle: raw.circle ?? null,
    portraitCircle: raw.portraitCircle ?? null,
    showName: raw.showName === true,
    variant: raw.variant === "celebration" ? "celebration" : "announcement",
  };
}

export function readSavedTemplates(orgId: string): SavedTemplates {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey(orgId)) || "null");
    if (parsed && ("Birthday" in parsed || "Work anniversary" in parsed)) {
      // "New joiner" is newer than the other two: workspaces that saved before it existed start it from the defaults.
      return { Birthday: cleanTemplate(parsed.Birthday), "Work anniversary": cleanTemplate(parsed["Work anniversary"]), "New joiner": cleanTemplate(parsed["New joiner"]) };
    }
    // Earlier versions saved one template for every card: keep it for both occasions.
    const legacy = cleanTemplate(parsed);
    return { Birthday: legacy, "Work anniversary": { ...legacy }, "New joiner": emptyTemplate() };
  } catch {
    return emptySaved();
  }
}

/** Returns false when the browser refused to store it (storage full or blocked). */
export function writeSavedTemplates(orgId: string, saved: SavedTemplates): boolean {
  try {
    localStorage.setItem(storageKey(orgId), JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

export const momentKindLabel = (moment: Moment) =>
  moment.kind === "Birthday" ? "Happy birthday" : moment.kind === "New joiner" ? "Welcome to the team" : `${moment.years} ${moment.years === 1 ? "year" : "years"} together`;

/** Uploaded artwork needs a real date; relative labels like "Today" lose that information. */
export function customDesignDateLabel(moment: Moment) {
  const options: Intl.DateTimeFormatOptions = moment.kind === "New joiner"
    ? { day: "2-digit", month: "short", year: "numeric" }
    : { day: "2-digit", month: "short" };
  const date = moment.date.toLocaleDateString("en-IN", options);
  return moment.kind === "New joiner" ? `${moment.daysAway > 0 ? "Joining" : "Joined"} ${date}` : date;
}

export const momentSubtitle = (moment: Moment) =>
  [moment.person.designation, moment.person.department].filter(Boolean).join(" · ");

export type CardBrand = { companyName: string; logoUrl?: string | null };

/**
 * Builds the card for one person from the saved default template and downloads it as a PNG.
 * Pass `message` to override the standard greeting.
 */
export async function downloadMomentCard(
  moment: Moment,
  { companyName, logoUrl }: CardBrand,
  saved: SavedTemplates,
  message?: string,
  photoUrl: string | null = moment.person.photoUrl ?? null,
): Promise<{ skippedRemote: boolean }> {
  const template = saved[moment.kind];
  // Private photos/logos need the session token, which a canvas image load can't send.
  const [canvasPhoto, canvasLogo] = await Promise.all([
    resolveImageForCanvas(photoUrl),
    resolveImageForCanvas(logoUrl),
  ]);
  // A logo/photo that exists but could not be fetched must be reported, not silently
  // replaced by initials.
  const failedToFetch = Boolean((photoUrl && !canvasPhoto) || (logoUrl && !canvasLogo));
  const { blob, skippedRemote: skippedByBrowser } = await renderCardPng({
    background: backgroundOf(template) || defaultBackground(moment.kind),
    customBackground: Boolean(backgroundOf(template)),
    circle: circleOf(template),
    showName: template.showName,
    styleId: template.styleId,
    orientation: template.orientation,
    format: template.format,
    variant: template.variant,
    kindLabel: momentKindLabel(moment),
    name: moment.name,
    subtitle: momentSubtitle(moment),
    message: template.variant === "announcement" ? "" : message ?? defaultMessage(moment, companyName),
    companyName,
    dateLabel: template.styleId === "photoFrame" ? customDesignDateLabel(moment) : momentWhen(moment),
    logoUrl: canvasLogo,
    photoUrl: canvasPhoto,
    initials: personInitials(moment.name),
  });

  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${moment.name.replace(/\s+/g, "-").toLowerCase()}-${KIND_NOUN[moment.kind]}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return { skippedRemote: skippedByBrowser || failedToFetch };
}

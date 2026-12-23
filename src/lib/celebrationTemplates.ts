import { resolveImageForCanvas } from "@/components/ui/AuthenticatedImage";
import { CARD_STYLES, defaultBackground, renderCardPng, type CardOrientation, type CardStyleId } from "./celebrationCard";
import { defaultMessage, momentWhen, personInitials, type Moment, type MomentKind } from "./celebrations";

 
 
export type Template = { styleId: CardStyleId; background: string | null; orientation: CardOrientation; format: "card" | "status"; variant: "announcement" | "celebration" };
export type SavedTemplates = Record<MomentKind, Template>;

const storageKey = (orgId: string) => `wp-celebration-template:${orgId}`;
export const hasSavedTemplates = (orgId: string) => {
  try { return localStorage.getItem(storageKey(orgId)) !== null; } catch { return false; }
};
export const emptyTemplate = (): Template => ({ styleId: "default", background: null, orientation: "landscape", format: "card", variant: "announcement" });
export const emptySaved = (): SavedTemplates => ({ Birthday: emptyTemplate(), "Work anniversary": emptyTemplate(), "New joiner": emptyTemplate() });

/** Short word for each occasion, used in file names and button text. */
export const KIND_NOUN: Record<MomentKind, string> = { Birthday: "birthday", "Work anniversary": "anniversary", "New joiner": "welcome" };

function cleanTemplate(value: unknown): Template {
  const raw = (value ?? {}) as Partial<Template>;
  const orientation = raw.orientation === "portrait" ? "portrait" : "landscape";
  const royal = raw.styleId === "royalPortrait" && orientation === "portrait";
  return {
    // Royal portrait is a portrait-only style: it is kept for portrait cards and dropped for landscape ones.
    styleId: CARD_STYLES.some((s) => s.id === raw.styleId && (s.id !== "royalPortrait" || orientation === "portrait")) ? (raw.styleId as CardStyleId) : "default",
    background: typeof raw.background === "string" ? raw.background : null,
    orientation,
    // WhatsApp-status size exists only for the Royal portrait layout.
    format: royal && raw.format === "status" ? "status" : "card",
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
    background: template.background || defaultBackground(moment.kind),
    customBackground: Boolean(template.background),
    styleId: template.styleId,
    orientation: template.orientation,
    format: template.format,
    variant: template.variant,
    kindLabel: momentKindLabel(moment),
    name: moment.name,
    subtitle: momentSubtitle(moment),
    message: template.variant === "announcement" ? "" : message ?? defaultMessage(moment, companyName),
    companyName,
    dateLabel: momentWhen(moment),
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

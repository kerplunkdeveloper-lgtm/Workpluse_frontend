/** Card look shared by the on-screen preview and the PNG export. */
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;
export const PORTRAIT_CARD_WIDTH = 630;
export const PORTRAIT_CARD_HEIGHT = 1200;
export type CardOrientation = "landscape" | "portrait";
export const cardDimensions = (orientation: CardOrientation) => orientation === "portrait"
  ? { width: PORTRAIT_CARD_WIDTH, height: PORTRAIT_CARD_HEIGHT }
  : { width: CARD_WIDTH, height: CARD_HEIGHT };

export const CARD_STYLES = [
  { id: "default", name: "Brand default", overlay: ["rgba(15,23,42,0.10)", "rgba(15,23,42,0.58)"] },
  { id: "sunrise", name: "Warm sunrise", overlay: ["rgba(249,115,22,0.35)", "rgba(190,18,60,0.70)"] },
  { id: "midnight", name: "Midnight", overlay: ["rgba(2,6,23,0.55)", "rgba(2,6,23,0.88)"] },
  { id: "royalPortrait", name: "Royal portrait", overlay: ["rgba(5,25,190,0.02)", "rgba(3,12,105,0.04)"] },
] as const;
export type CardStyleId = (typeof CARD_STYLES)[number]["id"];

export const defaultBackground = (kind: "Birthday" | "Work anniversary") =>
  kind === "Birthday" ? "/celebrations/birthday-v2.webp" : "/celebrations/anniversary-v2.webp";

export const overlayCss = (styleId: CardStyleId, hasCustomBackground = false) => {
  if (hasCustomBackground && styleId === "default") return "none";
  const style = CARD_STYLES.find((item) => item.id === styleId) ?? CARD_STYLES[0];
  return `linear-gradient(180deg, ${style.overlay[0]}, ${style.overlay[1]})`;
};

/** Loads an image for canvas use. Resolves null on failure so one bad URL never blocks the card. */
export function loadImage(src: string, crossOrigin = true): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    if (crossOrigin && /^https?:/i.test(src)) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/**
 * Turns an uploaded picture into a card background: cropped to the card's shape and
 * shrunk to a size that is cheap to store and to export.
 */
export async function fileToBackground(file: File, orientation: CardOrientation = "landscape"): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 2 * 1024 * 1024) throw new Error("Choose an image under 2 MB.");
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl, false);
    if (!image) throw new Error("That image could not be read.");
    const canvas = document.createElement("canvas");
    const dimensions = cardDimensions(orientation);
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser cannot process images.");
    const scale = Math.max(dimensions.width / image.width, dimensions.height / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    context.drawImage(image, (dimensions.width - w) / 2, (dimensions.height - h) / 2, w, h);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export type CardInput = {
  background: string;
  customBackground?: boolean;
  styleId: CardStyleId;
  orientation?: CardOrientation;
  variant?: "announcement" | "celebration";
  kindLabel: string;
  name: string;
  subtitle: string;
  message: string;
  companyName: string;
  dateLabel?: string;
  logoUrl?: string | null;
  photoUrl?: string | null;
  initials: string;
};

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > maxWidth) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif';

async function draw(input: CardInput, allowRemote: boolean): Promise<HTMLCanvasElement> {
  const { width, height } = cardDimensions(input.orientation || "landscape");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser cannot create images.");

  const isRemote = (url?: string | null) => !!url && /^https?:/i.test(url);
  const [background, logo, photo] = await Promise.all([
    loadImage(input.background),
    input.logoUrl && (allowRemote || !isRemote(input.logoUrl)) ? loadImage(input.logoUrl) : null,
    input.photoUrl && (allowRemote || !isRemote(input.photoUrl)) ? loadImage(input.photoUrl) : null,
  ]);
  const portrait = input.orientation === "portrait";
  const announcement = input.variant === "announcement";
  const royalPortrait = portrait && input.styleId === "royalPortrait";
  const style = CARD_STYLES.find((item) => item.id === input.styleId) ?? CARD_STYLES[0];

  // Background (cover) + readability overlay
  context.fillStyle = royalPortrait ? "#071bc4" : "#1e1b4b";
  context.fillRect(0, 0, width, height);
  if (background && !royalPortrait) {
    const scale = Math.max(width / background.width, height / background.height);
    const w = background.width * scale;
    const h = background.height * scale;
    context.drawImage(background, (width - w) / 2, (height - h) / 2, w, h);
  }
  if (!input.customBackground || input.styleId !== "default") {
    const overlay = context.createLinearGradient(0, 0, 0, height);
    overlay.addColorStop(0, style.overlay[0]);
    overlay.addColorStop(1, style.overlay[1]);
    context.fillStyle = overlay;
    context.fillRect(0, 0, width, height);
  }

  if (royalPortrait) {
    context.fillStyle = "rgba(255,255,255,0.12)";
    context.beginPath();
    context.arc(-45, 90, 125, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(width + 30, 430, 110, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "rgba(255,255,255,0.75)";
    context.lineWidth = 18;
    context.beginPath();
    context.arc(width / 2, height + 20, 270, Math.PI * 1.05, Math.PI * 1.9);
    context.stroke();
    context.fillStyle = "#ffd23f";
    context.textAlign = "center";
    context.font = `600 34px ${FONT}`;
    context.fillText(input.kindLabel.toLowerCase().includes("anniversary") ? "Happy Anniversary" : "Happy Birthday", width / 2, 168);
  }

  const pad = portrait ? 42 : 64;
  const brandY = pad + (portrait ? 0 : 48);

  // Company row: logo (or initials) + name
  context.font = `700 26px ${FONT}`;
  const companyLabel = input.companyName.toUpperCase().slice(0, 34);
  const companyTextWidth = Math.min(width - pad * 2 - 104, context.measureText(companyLabel).width);
  // With no logo, show just the company name: a made-up initials tile ("KE") looks like a
  // broken logo, and custom templates usually carry their own branding already.
  const textX0 = logo ? pad + 96 : pad;
  if (logo) {
    roundedRect(context, pad, brandY, 72, 72, 18);
    context.fillStyle = "rgba(255,255,255,0.92)";
    context.fill();
    context.save();
    roundedRect(context, pad, brandY, 72, 72, 18);
    context.clip();
    const fit = Math.min(60 / logo.width, 60 / logo.height);
    context.drawImage(logo, pad + 36 - (logo.width * fit) / 2, brandY + 36 - (logo.height * fit) / 2, logo.width * fit, logo.height * fit);
    context.restore();
  }
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillStyle = "rgba(255,255,255,0.92)";
  context.font = `700 26px ${FONT}`;
  context.fillText(companyLabel, textX0, brandY + 46, companyTextWidth);

  // Person: photo (or initials) + occasion + name
  const photoSize = portrait ? (announcement ? 150 : 190) : announcement ? 150 : 170;
  const photoX = (width - photoSize) / 2;
  const photoY = portrait ? (royalPortrait ? 330 : 300) : announcement ? 130 : 82;
  context.save();
  context.beginPath();
  context.arc(photoX + photoSize / 2, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
  context.fillStyle = "rgba(255,255,255,0.96)";
  context.fill();
  context.clip();
  if (photo) {
    const inset = 8;
    const scale = Math.min((photoSize - inset * 2) / photo.width, (photoSize - inset * 2) / photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    context.drawImage(photo, photoX + (photoSize - w) / 2, photoY + (photoSize - h) / 2, w, h);
  } else {
    context.fillStyle = "#312e81";
    context.font = `800 64px ${FONT}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(input.initials, photoX + photoSize / 2, photoY + photoSize / 2 + 4);
  }
  context.restore();
  context.beginPath();
  context.arc(photoX + photoSize / 2, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
  context.lineWidth = 7;
  context.strokeStyle = "rgba(255,255,255,0.96)";
  context.stroke();

  const textX = width / 2;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.fillStyle = "rgba(255,255,255,0.78)";
  context.font = `700 24px ${FONT}`;
  if (portrait) context.translate(0, photoSize + 58);
  context.fillText(input.kindLabel.toUpperCase().split("").join(" "), textX, portrait ? photoY : photoY + photoSize + 38);
  if (portrait) context.translate(0, -(photoSize + 58));
  context.fillStyle = royalPortrait || !announcement ? "#ffd23f" : "#ffffff";
  context.font = `800 64px ${FONT}`;
  context.fillText(input.name.slice(0, 26), textX, portrait ? photoY + photoSize + 132 : photoY + photoSize + 96);
  if (input.subtitle) {
    context.fillStyle = "rgba(255,255,255,0.8)";
    context.font = `600 28px ${FONT}`;
    context.fillText(input.subtitle.slice(0, 48), textX, portrait ? photoY + photoSize + 178 : photoY + photoSize + 138);
  }

  // Message + sign-off
  if (!announcement) {
    context.fillStyle = "rgba(255,255,255,0.95)";
    context.font = `700 24px ${FONT}`;
    const lines = wrapText(context, input.message, portrait ? width - pad * 2 : width * 0.82).slice(0, portrait ? 7 : 3);
    context.textAlign = "center";
    lines.forEach((line, index) => context.fillText(line, width / 2, portrait ? 790 + index * 44 : 450 + index * 30));
  }
  context.fillStyle = "#ffffff";
  context.font = `800 30px ${FONT}`;
  context.textAlign = "center";
  if (input.dateLabel) context.fillText(`▲ ${input.dateLabel}`, width / 2, height - pad + 8);

  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    } catch {
      resolve(null); // a cross-origin image without CORS headers "taints" the canvas
    }
  });

/** Renders the card to a PNG. If a remote photo/logo blocks export, retries without remote images. */
export async function renderCardPng(input: CardInput): Promise<{ blob: Blob; usedRemoteImages: boolean; skippedRemote: boolean }> {
  const hasRemote = [input.logoUrl, input.photoUrl].some((url) => !!url && /^https?:/i.test(url));
  const first = await toBlob(await draw(input, true));
  if (first) return { blob: first, usedRemoteImages: hasRemote, skippedRemote: false };
  const second = await toBlob(await draw(input, false));
  if (second) return { blob: second, usedRemoteImages: false, skippedRemote: hasRemote };
  throw new Error("The card image could not be created in this browser.");
}

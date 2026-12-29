import { royalLayout, ROYAL, royalNameSize, royalScript, royalShowsKindLine, royalTitle, royalTitleSize } from "./royalPortrait";
import { drawDesign, isDesign } from "./celebrationDesigns";
/** Card look shared by the on-screen preview and the PNG export. */
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;
export const PORTRAIT_CARD_WIDTH = 630;
export const PORTRAIT_CARD_HEIGHT = 945;
export type CardOrientation = "landscape" | "portrait";
export type CardFormat = "card" | "status";
export const cardDimensions = (orientation: CardOrientation, format: CardFormat = "card") => orientation === "portrait"
  ? format === "status" ? { width: 1080, height: 1920 } : { width: PORTRAIT_CARD_WIDTH, height: PORTRAIT_CARD_HEIGHT }
  : { width: CARD_WIDTH, height: CARD_HEIGHT };

export const CARD_STYLES = [
  { id: "default", name: "Brand default", overlay: ["rgba(15,23,42,0.10)", "rgba(15,23,42,0.58)"] },
  { id: "sunrise", name: "Warm sunrise", overlay: ["rgba(249,115,22,0.35)", "rgba(190,18,60,0.70)"] },
  { id: "midnight", name: "Midnight", overlay: ["rgba(2,6,23,0.55)", "rgba(2,6,23,0.88)"] },
  { id: "royalPortrait", name: "Royal portrait", overlay: ["rgba(5,25,190,0.02)", "rgba(3,12,105,0.04)"] },
  { id: "royalLandscape", name: "Royal landscape", overlay: ["rgba(5,25,190,0.02)", "rgba(3,12,105,0.04)"] },
  { id: "elegant", name: "Elegant gold", overlay: ["rgba(255,255,255,0)", "rgba(255,255,255,0)"] },
  { id: "confetti", name: "Confetti", overlay: ["rgba(255,255,255,0)", "rgba(255,255,255,0)"] },
] as const;
export type CardStyleId = (typeof CARD_STYLES)[number]["id"];

/** Royal layouts are drawn for one orientation only; every other style works in both. */
export const styleFits = (id: CardStyleId, orientation: CardOrientation) =>
  id === "royalPortrait" ? orientation === "portrait" : id === "royalLandscape" ? orientation === "landscape" : true;

export const defaultBackground = (kind: "Birthday" | "Work anniversary" | "New joiner") =>
  kind === "Birthday" ? "/celebrations/birthday-v2.webp" : kind === "New joiner" ? "/celebrations/welcome.svg" : "/celebrations/anniversary-v2.webp";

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

/** Converts a browser data URL to a File without issuing a network-style fetch. */
export function dataUrlToFile(dataUrl: string, filename: string): File {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!match) throw new Error("That image could not be read.");
  const mimeType = match[1] || "application/octet-stream";
  const payload = match[3];
  const bytes = match[2]
    ? Uint8Array.from(atob(payload), (character) => character.charCodeAt(0))
    : new TextEncoder().encode(decodeURIComponent(payload));
  return new File([bytes], filename, { type: mimeType });
}

export type CardInput = {
  background: string;
  customBackground?: boolean;
  styleId: CardStyleId;
  orientation?: CardOrientation;
  format?: CardFormat;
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

function drawRoyalPortrait(context: CanvasRenderingContext2D, input: CardInput, logo: HTMLImageElement | null, photo: HTMLImageElement | null, format: "card" | "status") {
  const L = royalLayout(format);
  const { W, H } = L;
  // Deep-blue background with a soft centre glow.
  const glow = context.createRadialGradient(W / 2, H * 0.42, 40, W / 2, H * 0.42, H * 0.75);
  glow.addColorStop(0, "#1530e0");
  glow.addColorStop(1, "#0716a6");
  context.fillStyle = glow;
  context.fillRect(0, 0, W, H);

  // Decorations: white disc top-left, gold balloons right, bubbles left, swooshes at the bottom.
  const disc = (x: number, y: number, r: number, fill: string | CanvasGradient) => {
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fillStyle = fill;
    context.fill();
  };
  const goldGradient = (x: number, y: number, r: number) => {
    const g = context.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, "#fff0a8");
    g.addColorStop(1, "#e8a317");
    return g;
  };
  disc(18, 14, 98, "#ffffff");
  disc(114, 118, 17, goldGradient(114, 118, 17));
  const m = L.mid;
  disc(602, 402 + m, 58, goldGradient(602, 402 + m, 58));
  disc(646, 322 + m, 40, goldGradient(646, 322 + m, 40));
  disc(544, 346 + m, 12, "#ffffff");
  disc(552, 392 + m, 10, goldGradient(552, 392 + m, 10));
  disc(14, 432 + m, 40, goldGradient(14, 432 + m, 40));
  disc(46, 520 + m, 12, "#ffffff");
  context.lineCap = "round";
  context.strokeStyle = "rgba(255,255,255,0.88)";
  context.lineWidth = 36;
  context.beginPath();
  context.arc(W / 2, 1130 + L.bottom, 300, Math.PI * 1.1, Math.PI * 1.9);
  context.stroke();
  context.strokeStyle = "rgba(255,255,255,0.45)";
  context.lineWidth = 26;
  context.beginPath();
  context.arc(W / 2, 1150 + L.bottom, 232, Math.PI * 1.12, Math.PI * 1.88);
  context.stroke();

  context.textAlign = "center";
  context.textBaseline = "alphabetic";

  // Logo (top-right): white ring with the company logo, or the company name when there is none.
  const { cx: lx, cy: ly, r: lr } = L.logo;
  if (logo) {
    disc(lx, ly, lr, "#ffffff");
    context.save();
    context.beginPath();
    context.arc(lx, ly, lr - 6, 0, Math.PI * 2);
    context.clip();
    const fit = Math.min(((lr - 6) * 2) / logo.width, ((lr - 6) * 2) / logo.height);
    context.drawImage(logo, lx - (logo.width * fit) / 2, ly - (logo.height * fit) / 2, logo.width * fit, logo.height * fit);
    context.restore();
  } else {
    context.fillStyle = "rgba(255,255,255,0.92)";
    context.font = `800 20px ${FONT}`;
    context.textAlign = "right";
    context.fillText(input.companyName.toUpperCase().slice(0, 22), W - 36, ly + 7, 230);
    context.textAlign = "center";
  }

  // Title: script "Happy" + a big gold word.
  context.fillStyle = "#ffffff";
  context.font = `italic 500 46px ${L.script}`;
  context.fillText(royalScript(input.kindLabel), W / 2, L.happyY);
  const title = royalTitle(input.kindLabel);
  const titleSize = royalTitleSize(title);
  const titleGradient = context.createLinearGradient(0, L.titleY - titleSize, 0, L.titleY);
  titleGradient.addColorStop(0, "#fff6c4");
  titleGradient.addColorStop(1, "#f4b223");
  context.fillStyle = titleGradient;
  context.font = `800 ${titleSize}px ${FONT}`;
  context.fillText(title, W / 2, L.titleY);

  // Photo: large circle, filled edge to edge, with a white ring.
  const { cx, cy, d } = L.photo;
  context.save();
  context.beginPath();
  context.arc(cx, cy, d / 2, 0, Math.PI * 2);
  context.fillStyle = "#ffffff";
  context.fill();
  context.clip();
  if (photo) {
    const scale = Math.max(d / photo.width, d / photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    context.drawImage(photo, cx - w / 2, cy - h / 2, w, h);
  } else {
    context.fillStyle = "#312e81";
    context.font = `800 84px ${FONT}`;
    context.textBaseline = "middle";
    context.fillText(input.initials, cx, cy + 4);
    context.textBaseline = "alphabetic";
  }
  context.restore();
  context.beginPath();
  context.arc(cx, cy, d / 2, 0, Math.PI * 2);
  context.lineWidth = 8;
  context.strokeStyle = "#ffffff";
  context.stroke();

  // Anniversary: "9 YEARS TOGETHER" under the photo.
  context.textAlign = "center";
  if (royalShowsKindLine(input.kindLabel)) {
    context.fillStyle = "rgba(255,255,255,0.85)";
    context.font = `700 20px ${FONT}`;
    context.fillText(input.kindLabel.toUpperCase().split("").join(" "), W / 2, L.kindY);
  }

  // Name, role, message.
  const name = input.name.slice(0, 26);
  context.fillStyle = L.gold;
  context.font = `800 ${royalNameSize(name)}px ${FONT}`;
  context.fillText(name, W / 2, L.nameY, W - 60);
  if (input.subtitle) {
    context.fillStyle = "#ffffff";
    context.font = `700 25px ${FONT}`;
    context.fillText(input.subtitle.slice(0, 48), W / 2, L.subtitleY, W - 60);
  }
  if (input.variant !== "announcement" && input.message) {
    context.fillStyle = "rgba(255,255,255,0.95)";
    context.font = `600 21px ${FONT}`;
    wrapText(context, input.message, L.messageWidth)
      .slice(0, 3)
      .forEach((line, index) => context.fillText(line, W / 2, L.messageY + index * L.messageLine));
  }

  // Date, bottom-right above the swoosh.
  if (input.dateLabel) {
    context.textAlign = "right";
    context.fillStyle = "#ffffff";
    context.font = `800 40px ${FONT}`;
    context.fillText(input.dateLabel, L.dateRight, L.dateY);
    const dateWidth = context.measureText(input.dateLabel).width;
    context.font = `700 20px ${FONT}`;
    context.fillText("▲", L.dateRight - dateWidth - 12, L.dateY - 4);
    context.textAlign = "center";
  }
}

async function draw(input: CardInput, allowRemote: boolean): Promise<HTMLCanvasElement> {
  const { width, height } = cardDimensions(input.orientation || "landscape", input.format);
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
  if (isDesign(input.styleId)) {
    drawDesign(context, input.styleId, width, height, { ...input, announcement: input.variant === "announcement" }, logo, photo);
    return canvas;
  }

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
    const status = input.format === "status";
    if (status) context.scale(width / ROYAL.W, width / ROYAL.W);
    drawRoyalPortrait(context, input, logo, photo, status ? "status" : "card");
    return canvas;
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
  const photoY = portrait ? (royalPortrait ? 300 : 280) : announcement ? 130 : 82;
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
    const lines = wrapText(context, input.message, portrait ? width - pad * 2 : width * 0.82).slice(0, portrait ? 4 : 3);
    context.textAlign = "center";
    lines.forEach((line, index) => context.fillText(line, width / 2, portrait ? 715 + index * 40 : 450 + index * 30));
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

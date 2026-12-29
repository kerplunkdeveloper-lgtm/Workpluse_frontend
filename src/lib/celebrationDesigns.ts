/**
 * Fully drawn card designs for both orientations. The same canvas is used for the on-screen
 * preview and the downloaded PNG, so the two can never look different.
 */
export const DESIGN_IDS = ["royalLandscape", "elegant", "confetti"] as const;
export type DesignId = (typeof DESIGN_IDS)[number];
export const isDesign = (id: string): id is DesignId => (DESIGN_IDS as readonly string[]).includes(id);

export type DesignText = {
  kindLabel: string;
  name: string;
  subtitle: string;
  message: string;
  companyName: string;
  dateLabel?: string;
  initials: string;
  announcement: boolean;
};

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

const THEMES = {
  royalLandscape: { bg: ["#1530e0", "#0716a6"], text: "#ffffff", kicker: "#fde68a", name: "#ffd23f", ring: "#ffffff", pill: "rgba(255,255,255,0.16)", font: FONT },
  elegant: { bg: ["#fffdf8", "#f6ecd8"], text: "#374151", kicker: "#96661a", name: "#7a4e0b", ring: "#c9972f", pill: "rgba(201,151,47,0.16)", font: SERIF },
  confetti: { bg: ["#ffffff", "#f3e8ff"], text: "#312e81", kicker: "#be185d", name: "#6d28d9", ring: "#ec4899", pill: "rgba(109,40,217,0.10)", font: FONT },
} as const;

function disc(context: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | CanvasGradient) {
  context.beginPath();
  context.arc(x, y, r, 0, Math.PI * 2);
  context.fillStyle = fill;
  context.fill();
}

function balloon(context: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const gold = context.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  gold.addColorStop(0, "#fff0a8");
  gold.addColorStop(1, "#e8a317");
  context.strokeStyle = "rgba(232,163,23,0.8)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(x, y + r);
  context.quadraticCurveTo(x - r * 0.4, y + r * 1.7, x + r * 0.1, y + r * 2.4);
  context.stroke();
  disc(context, x, y, r, gold);
}

function decorate(context: CanvasRenderingContext2D, id: DesignId, W: number, H: number) {
  if (id === "royalLandscape") {
    balloon(context, W - 22, H * 0.3, 58);
    balloon(context, W - 70, H * 0.12, 36);
    balloon(context, 12, H * 0.82, 44);
    disc(context, W - 100, H * 0.82, 16, "#ffffff");
    disc(context, W - 8, -6, 56, "#ffffff");
  } else if (id === "elegant") {
    context.strokeStyle = "#c9972f";
    context.lineWidth = 3;
    context.strokeRect(20, 20, W - 40, H - 40);
    context.lineWidth = 1;
    context.strokeRect(30, 30, W - 60, H - 60);
    for (const [x, y] of [[20, 20], [W - 20, 20], [20, H - 20], [W - 20, H - 20]]) disc(context, x, y, 9, "#c9972f");
  } else {
    // Fixed pattern (not random) so every export is identical; kept to the outer edges, away from the text.
    const colors = ["#ec4899", "#8b5cf6", "#f59e0b", "#10b981", "#3b82f6"];
    for (let i = 0; i < 90; i++) {
      const along = (i * 0.618034) % 1;
      const depth = 8 + ((i * 37) % 34);
      const side = i % 4;
      const x = side < 2 ? along * W : side === 2 ? depth : W - depth;
      const y = side > 1 ? along * H : side === 0 ? depth : H - depth;
      context.save();
      context.translate(x, y);
      context.rotate((i * 47 * Math.PI) / 180);
      context.fillStyle = colors[i % colors.length];
      context.fillRect(-7, -3, 14, 6);
      context.restore();
    }
  }
}

function wrap(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

export function drawDesign(
  context: CanvasRenderingContext2D,
  id: DesignId,
  W: number,
  H: number,
  input: DesignText,
  logo: HTMLImageElement | null,
  photo: HTMLImageElement | null,
) {
  const theme = THEMES[id];
  const portrait = H > W;
  const background = context.createLinearGradient(0, 0, W, H);
  background.addColorStop(0, theme.bg[0]);
  background.addColorStop(1, theme.bg[1]);
  context.fillStyle = background;
  context.fillRect(0, 0, W, H);
  decorate(context, id, W, H);

  // Wide cards: photo on the left, words on the right. Tall cards: everything centred in a column.
  const x = portrait ? W / 2 : 480;
  const width = portrait ? W - 120 : 620;
  const align: CanvasTextAlign = portrait ? "center" : "left";
  const y = portrait
    ? { brand: 58, kicker: 178, name: 604, subtitle: 650, message: 706, date: 838 }
    : { brand: 62, kicker: 222, name: 310, subtitle: 362, message: 420, date: 520 };
  const circle = portrait ? { x: W / 2, y: 370, r: 150 } : { x: 265, y: 345, r: 160 };

  // Company: logo tile (when there is one) and name.
  const company = input.companyName.toUpperCase().slice(0, 34);
  context.textBaseline = "middle";
  context.textAlign = "left";
  context.font = `700 24px ${FONT}`;
  const tile = logo ? 56 : 0;
  const nameWidth = Math.min(context.measureText(company).width, portrait ? W - 180 : 600);
  const brandX = portrait ? (W - nameWidth - (tile ? tile + 14 : 0)) / 2 : 70;
  if (logo) {
    context.fillStyle = "#ffffff";
    context.fillRect(brandX, y.brand - 28, tile, tile);
    const fit = Math.min(48 / logo.width, 48 / logo.height);
    context.drawImage(logo, brandX + 28 - (logo.width * fit) / 2, y.brand - (logo.height * fit) / 2, logo.width * fit, logo.height * fit);
  }
  context.fillStyle = theme.text;
  context.fillText(company, brandX + (tile ? tile + 14 : 0), y.brand, nameWidth);

  // Photo fills the circle edge to edge.
  context.save();
  context.beginPath();
  context.arc(circle.x, circle.y, circle.r, 0, Math.PI * 2);
  context.fillStyle = "#e0e7ff";
  context.fill();
  context.clip();
  if (photo) {
    const scale = Math.max((circle.r * 2) / photo.width, (circle.r * 2) / photo.height);
    context.drawImage(photo, circle.x - (photo.width * scale) / 2, circle.y - (photo.height * scale) / 2, photo.width * scale, photo.height * scale);
  } else {
    context.fillStyle = "#312e81";
    context.textAlign = "center";
    context.font = `800 92px ${FONT}`;
    context.fillText(input.initials, circle.x, circle.y + 4);
  }
  context.restore();
  context.beginPath();
  context.arc(circle.x, circle.y, circle.r, 0, Math.PI * 2);
  context.lineWidth = 9;
  context.strokeStyle = theme.ring;
  context.stroke();

  context.textAlign = align;
  context.textBaseline = "alphabetic";
  context.fillStyle = theme.kicker;
  context.font = `700 26px ${FONT}`;
  context.fillText(input.kindLabel.toUpperCase(), x, y.kicker, width);
  context.fillStyle = theme.name;
  context.font = `700 ${portrait ? 56 : 70}px ${theme.font}`;
  context.fillText(input.name.slice(0, 32), x, y.name, width);
  context.fillStyle = theme.text;
  if (input.subtitle) {
    context.font = `600 ${portrait ? 25 : 28}px ${FONT}`;
    context.fillText(input.subtitle.slice(0, 56), x, y.subtitle, width);
  }
  if (!input.announcement && input.message) {
    context.font = `${id === "elegant" ? "italic " : ""}500 ${portrait ? 23 : 25}px ${theme.font}`;
    wrap(context, input.message, width).slice(0, 3).forEach((line, index) => context.fillText(line, x, y.message + index * 34, width));
  }

  if (input.dateLabel) {
    context.font = `800 28px ${FONT}`;
    const pill = context.measureText(input.dateLabel).width + 52;
    const left = portrait ? (W - pill) / 2 : x;
    context.fillStyle = theme.pill;
    context.beginPath();
    context.roundRect(left, y.date, pill, 54, 27);
    context.fill();
    context.fillStyle = theme.text;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(input.dateLabel, left + pill / 2, y.date + 29);
  }
}

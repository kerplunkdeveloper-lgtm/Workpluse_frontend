import { AppWindow, Armchair, Camera, Coffee, HardDrive, Laptop, Lightbulb, Mouse, Package, Printer, Smartphone, Wifi, type LucideIcon } from "lucide-react";

export type RequestStatus = "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "SCHEDULED" | "ORDERED" | "DELIVERED" | "REJECTED" | "CANCELLED";

export interface RequestEvent {
  id: string;
  action: string;
  actorName?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface CompanyRequest {
  id: string;
  reference: string;
  requestNo: number;
  category: string;
  particulars: string;
  quantity: number;
  requiredBy: string | null;
  priority: "LOW" | "NORMAL" | "URGENT";
  requestType: "NEW" | "REPLACEMENT" | "REPAIR";
  specification: string | null;
  justification: string;
  indicativePrice: number | null;
  referenceUrl: string | null;
  referenceImageUrl: string | null;
  status: RequestStatus;
  decisionNote: string | null;
  finalCost: number | null;
  deliveryDate: string | null;
  vendor: string | null;
  createdAt: string;
  requesterName: string;
  requesterCode: string | null;
  team: string;
  nextStep: string;
  canDecide: boolean;
  canPlan: boolean;
  canMarkOrdered: boolean;
  canMarkDelivered: boolean;
  canCancel: boolean;
  isOwner: boolean;
  events?: RequestEvent[];
}

export interface FundMonth { key: string; label: string; requests: number; committed: number; likely: number; total: number }
export interface FundSummary {
  waitingForApproval: number;
  urgentWaiting: number;
  oldestWaitingDays: number;
  approvedNeedingCost: number;
  monthlyBudget: number;
  thisMonth: FundMonth;
  months: FundMonth[];
  next6Months: { committed: number; likely: number; total: number };
  byTeam: { team: string; total: number }[];
}

export const CATEGORIES = [
  { value: "HARDWARE", label: "Hardware" },
  { value: "STORAGE_MEDIA", label: "Storage & media" },
  { value: "MOBILE_DEVICE", label: "Mobile device" },
  { value: "ACCESSORY", label: "Accessory" },
  { value: "SOFTWARE", label: "Software / subscription" },
  { value: "FURNITURE", label: "Furniture" },
  { value: "CAMERA_VIDEO", label: "Camera & video gear" },
  { value: "AUDIO_LIGHTING", label: "Audio & lighting" },
  { value: "NETWORK", label: "Network & internet" },
  { value: "STATIONERY", label: "Printing & stationery" },
  { value: "PANTRY", label: "Pantry & refreshments" },
  { value: "OTHER", label: "Other" },
];

/** Quick picks shown under "What do you need?" once a category is chosen. Typing your own item always works. */
export const ITEM_SUGGESTIONS: Record<string, string[]> = {
  HARDWARE: ["Laptop", "Desktop computer", "27\" monitor", "Docking station", "Tablet", "Printer"],
  STORAGE_MEDIA: ["External hard disk", "Portable SSD", "128 GB SD card", "Pen drive", "Memory card reader", "NAS storage"],
  MOBILE_DEVICE: ["Android test phone", "iPhone for app testing", "Tablet for testing", "SIM card / data plan", "Phone charger", "Phone stand"],
  ACCESSORY: ["Wireless mouse", "Keyboard", "Headphones", "Webcam", "Laptop stand", "HDMI / USB-C cable"],
  SOFTWARE: ["Design tool licence", "Video editing software", "Cloud storage plan", "Antivirus licence", "Stock image credits", "Project tool seat"],
  FURNITURE: ["Office chair", "Desk", "Monitor stand", "Storage cabinet", "Whiteboard", "Footrest"],
  CAMERA_VIDEO: ["Camera body", "Lens", "Gimbal", "Gimbal battery", "Tripod", "Drone"],
  AUDIO_LIGHTING: ["LED light panel", "Light stand", "Microphone", "Lapel mic", "Studio headphones", "Reflector"],
  NETWORK: ["Wi-Fi router", "Network switch", "LAN cable", "Internet plan upgrade", "Wi-Fi extender", "UPS / power backup"],
  STATIONERY: ["Printer cartridge", "A4 paper", "Notebooks & pens", "Sticky notes", "Files & folders", "Whiteboard markers"],
  PANTRY: ["Tea & coffee", "Water cans", "Snacks", "Cups & glasses", "Mini fridge", "Kettle"],
  OTHER: [],
};
export const categoryLabel = (value: string) => CATEGORIES.find((item) => item.value === value)?.label || value;

/** Plain-language status names and colours, written for the person who raised the request. */
export const STATUS_META: Record<RequestStatus, { label: string; tone: string; step: number }> = {
  SUBMITTED: { label: "Waiting for approval", tone: "bg-sky-50 text-sky-800 ring-sky-200", step: 0 },
  UNDER_REVIEW: { label: "Under review", tone: "bg-amber-50 text-amber-800 ring-amber-200", step: 0 },
  APPROVED: { label: "Approved · awaiting cost", tone: "bg-indigo-50 text-indigo-800 ring-indigo-200", step: 1 },
  SCHEDULED: { label: "Costed & scheduled", tone: "bg-violet-50 text-violet-800 ring-violet-200", step: 2 },
  ORDERED: { label: "Ordered", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200", step: 3 },
  DELIVERED: { label: "Delivered", tone: "bg-slate-100 text-slate-700 ring-slate-200", step: 4 },
  REJECTED: { label: "Rejected", tone: "bg-rose-50 text-rose-800 ring-rose-200", step: -1 },
  CANCELLED: { label: "Cancelled", tone: "bg-slate-100 text-slate-500 ring-slate-200", step: -1 },
};
export const STEPS = ["Raised", "Approved", "Scheduled", "Ordered", "Delivered"];

export const EVENT_LABEL: Record<string, string> = {
  SUBMITTED: "Request raised",
  UNDER_REVIEW: "Marked under review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  PLANNED: "Cost and delivery set",
  ORDERED: "Marked ordered",
  DELIVERED: "Marked delivered",
  CANCELLED: "Cancelled",
};

/** Date-only values are stored at UTC midnight; read them in UTC so the day never shifts. */
export const fmtDay = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
export const fmtShortDay = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }) : "—";
export const fmtWhen = (value?: string | null) =>
  value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true }) : "";
export const inr = (value?: number | null) => (value === null || value === undefined ? "—" : `₹${Math.round(value).toLocaleString("en-IN")}`);
export const dayInput = (value?: string | null) => (value ? value.slice(0, 10) : "");
export const errorMessage = (error: any, fallback: string) => error?.response?.data?.message || error?.message || fallback;

export const CATEGORY_ICON: Record<string, LucideIcon> = {
  HARDWARE: Laptop, STORAGE_MEDIA: HardDrive, MOBILE_DEVICE: Smartphone, ACCESSORY: Mouse, SOFTWARE: AppWindow,
  FURNITURE: Armchair, CAMERA_VIDEO: Camera, AUDIO_LIGHTING: Lightbulb, NETWORK: Wifi, STATIONERY: Printer,
  PANTRY: Coffee, OTHER: Package,
};

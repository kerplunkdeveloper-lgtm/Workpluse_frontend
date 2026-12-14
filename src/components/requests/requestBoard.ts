import type { CompanyRequest, RequestStatus } from "./requestMeta";
import { STATUS_META, categoryLabel, fmtDay, fmtShortDay } from "./requestMeta";

/** The pipeline shown as board columns: one column per thing that has to happen next. */
export type StageId = "approval" | "costing" | "ordering" | "transit" | "delivered" | "closed";

export const STAGES: { id: StageId; title: string; owner: string; statuses: RequestStatus[]; bar: string; dot: string }[] = [
  { id: "approval", title: "Approval", owner: "Team lead", statuses: ["SUBMITTED", "UNDER_REVIEW"], bar: "bg-sky-500", dot: "bg-sky-500" },
  { id: "costing", title: "Cost & date", owner: "Admin / finance", statuses: ["APPROVED"], bar: "bg-indigo-500", dot: "bg-indigo-500" },
  { id: "ordering", title: "To order", owner: "Admin / finance", statuses: ["SCHEDULED"], bar: "bg-violet-500", dot: "bg-violet-500" },
  { id: "transit", title: "On the way", owner: "Admin / finance", statuses: ["ORDERED"], bar: "bg-amber-500", dot: "bg-amber-500" },
  { id: "delivered", title: "Delivered", owner: "Done", statuses: ["DELIVERED"], bar: "bg-emerald-500", dot: "bg-emerald-500" },
  { id: "closed", title: "Rejected / cancelled", owner: "Closed", statuses: ["REJECTED", "CANCELLED"], bar: "bg-slate-400", dot: "bg-slate-400" },
];

export const stageOf = (status: RequestStatus): StageId => STAGES.find((stage) => stage.statuses.includes(status))!.id;

export type TurnAction = { kind: "approve" | "cost" | "order" | "deliver"; label: string };

/** The one next step this user can take on a request, or null when it is someone else's turn. */
export function myAction(r: CompanyRequest): TurnAction | null {
  if (r.canDecide) return { kind: "approve", label: "Approve" };
  if (r.canPlan && r.status === "APPROVED") return { kind: "cost", label: "Add cost & date" };
  if (r.canMarkOrdered) return { kind: "order", label: "Mark ordered" };
  if (r.canMarkDelivered && r.status === "ORDERED") return { kind: "deliver", label: "Confirm delivery" };
  return null;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

export type DueNote = { tone: "late" | "soon"; text: string };

/** Warns about dates that need attention. `today` is YYYY-MM-DD in the viewer's timezone. */
export function dueNote(r: CompanyRequest, today: string): DueNote | null {
  const stage = stageOf(r.status);
  if (stage === "delivered" || stage === "closed") return null;
  const needed = r.requiredBy?.slice(0, 10);
  const delivery = r.deliveryDate?.slice(0, 10);
  if (delivery && delivery < today) return { tone: "late", text: "Delivery overdue" };
  if (delivery && needed && delivery > needed) return { tone: "soon", text: `Arrives ${fmtShortDay(delivery)}, after needed date` };
  if (!needed || delivery) return null;
  const left = daysBetween(today, needed);
  if (left < 0) return { tone: "late", text: `Overdue by ${-left} day${left === -1 ? "" : "s"}` };
  if (left <= 4) return { tone: "soon", text: left === 0 ? "Needed today" : `Due in ${left} day${left === 1 ? "" : "s"}` };
  return null;
}

/** Fixed costs plus the requesters' estimates for the rest; `estimated` says whether any estimate is in it. */
export function stageAmount(rows: CompanyRequest[]) {
  return rows.reduce(
    (sum, r) => ({
      total: sum.total + (r.finalCost ?? r.indicativePrice ?? 0),
      estimated: sum.estimated || (r.finalCost === null && Boolean(r.indicativePrice)),
    }),
    { total: 0, estimated: false },
  );
}

/** Quoted, with a leading apostrophe on anything a spreadsheet would run as a formula. */
const csvCell = (value: unknown) => {
  const text = String(value ?? "");
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

export function requestsCsv(rows: CompanyRequest[]) {
  const header = ["Request", "Item", "Category", "Quantity", "Requested by", "Team", "Priority", "Status", "Needed by", "Estimate", "Final cost", "Delivery date", "Vendor", "Purpose"];
  return [
    header,
    ...rows.map((r) => [
      r.reference, r.particulars, categoryLabel(r.category), r.quantity, r.requesterName, r.team, r.priority, STATUS_META[r.status].label,
      r.requiredBy ? fmtDay(r.requiredBy) : "", r.indicativePrice ?? "", r.finalCost ?? "", r.deliveryDate ? fmtDay(r.deliveryDate) : "", r.vendor || "", r.justification,
    ]),
  ].map((line) => line.map(csvCell).join(",")).join("\n");
}

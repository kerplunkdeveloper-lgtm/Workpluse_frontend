export type DayOffKind = "WEEK_OFF" | "HOLIDAY" | "COMPANY_LEAVE" | "OPTIONAL_HOLIDAY";

/** One entry of GET /leaves/calendar. */
export type DayOff = { date: string; kind: DayOffKind; title: string; isPaid?: boolean };

export const DAY_OFF_STYLE: Record<DayOffKind, { label: string; dot: string; cell: string; chip: string }> = {
  WEEK_OFF: { label: "Week off", dot: "bg-slate-400", cell: "border-slate-200 bg-slate-100", chip: "bg-slate-200/80 text-slate-600" },
  HOLIDAY: { label: "Holiday", dot: "bg-violet-500", cell: "border-violet-200 bg-violet-50", chip: "bg-violet-100 text-violet-700" },
  COMPANY_LEAVE: { label: "Company leave", dot: "bg-sky-500", cell: "border-sky-200 bg-sky-50", chip: "bg-sky-100 text-sky-700" },
  OPTIONAL_HOLIDAY: { label: "Optional holiday", dot: "bg-violet-300", cell: "", chip: "border border-dashed border-violet-300 text-violet-600" },
};

/** "your week off", "a holiday: Christmas", "company leave: Year end (paid)". */
export function dayOffText(dayOff: DayOff) {
  if (dayOff.kind === "WEEK_OFF") return "your week off";
  if (dayOff.kind === "HOLIDAY") return `a holiday: ${dayOff.title}`;
  if (dayOff.kind === "OPTIONAL_HOLIDAY") return `an optional holiday: ${dayOff.title}`;
  return `company leave: ${dayOff.title} (${dayOff.isPaid ? "paid" : "unpaid"})`;
}

/** Counts for one month ("YYYY-MM"), e.g. "4 week offs · 1 holiday · 2 company leave days". */
export function dayOffSummary(dayOffs: DayOff[], month: string) {
  const count = (kind: DayOffKind) => dayOffs.filter((item) => item.kind === kind && item.date.startsWith(month)).length;
  const parts = (
    [
      [count("WEEK_OFF"), "week off", "week offs"],
      [count("HOLIDAY"), "holiday", "holidays"],
      [count("COMPANY_LEAVE"), "company leave day", "company leave days"],
    ] as const
  )
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  return parts.join(" · ");
}

export type CallRecord = {
  id: string; employeeId: string; purpose: string; status: string;
  outcomeCode?: string | null; capturedReason?: string | null; createdAt: string;
  hrQueryCategory?: string | null; resolutionStatus?: string | null; reportedVerificationStatus?: string | null;
  hrEscalation?: boolean | null; conversationLanguage?: string | null; callSummary?: string | null;
  employee?: { firstName?: string; lastName?: string | null; employeeCode?: string | null };
};

export const PURPOSES = [
  { key: "MISSING_PUNCH", title: "Missing punch", hint: "Punch-in or punch-out not recorded", shares: ["Employee name", "Shift start time"] },
  { key: "LATE_REMINDER", title: "Late reminder", hint: "A nudge about arriving on time", shares: ["Employee name", "Shift start time"] },
  { key: "LEAVE_STATUS", title: "Leave status", hint: "Where their leave requests stand", shares: ["Employee name", "Last 5 leave requests"] },
  { key: "OVERTIME_REMINDER", title: "Overtime reminder", hint: "Follow up on overtime requests", shares: ["Employee name", "Last 3 overtime requests"] },
  { key: "INTERVIEW_SCHEDULING", title: "Interview scheduling", hint: "HR confirms the slot afterwards", shares: ["Employee name"] },
  { key: "EMPLOYEE_SUPPORT", title: "Employee support", hint: "Escalate a concern to HR", shares: ["Employee name"] },
];

export const purposeTitle = (key: string) => PURPOSES.find((p) => p.key === key)?.title || key.replaceAll("_", " ");

export type CallGroup = "connected" | "missed" | "open";
export const callGroup = (status: string): CallGroup =>
  status === "COMPLETED" ? "connected" : ["FAILED", "NO_ANSWER", "BUSY"].includes(status) ? "missed" : "open";

const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function summarizeCalls(calls: CallRecord[], now = new Date(), days = 14) {
  const count = (group: CallGroup) => calls.filter((call) => callGroup(call.status) === group).length;
  const connected = count("connected");
  const missed = count("missed");
  const finished = connected + missed;
  const daily = Array.from({ length: days }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - index));
    const key = dayKey(date);
    return { key, date, count: calls.filter((call) => dayKey(new Date(call.createdAt)) === key).length };
  });
  const byPurpose = PURPOSES.map((p) => ({ title: p.title, count: calls.filter((call) => call.purpose === p.key).length }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);
  return {
    total: calls.length,
    connected,
    missed,
    open: count("open"),
    connectRate: finished ? Math.round((connected / finished) * 100) : null,
    withResponse: calls.filter((call) => call.capturedReason).length,
    daily,
    byPurpose,
  };
}

/** The latest call to this person within the window, so HR does not ring someone twice by mistake. */
export function recentCallTo(calls: CallRecord[], employeeId: string, now = new Date(), hours = 24) {
  return calls
    .filter((call) => call.employeeId === employeeId && now.getTime() - new Date(call.createdAt).getTime() < hours * 3_600_000)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

// A leading = + - @ would run as a formula when the file is opened in a spreadsheet.
const cell = (value: unknown) => {
  const text = String(value ?? "");
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

export function callsToCsv(calls: CallRecord[]) {
  const rows = calls.map((call) => [
    [call.employee?.firstName, call.employee?.lastName].filter(Boolean).join(" "),
    call.employee?.employeeCode, purposeTitle(call.purpose), call.status, call.outcomeCode, call.capturedReason, call.createdAt,
    call.hrQueryCategory, call.resolutionStatus, call.reportedVerificationStatus, call.hrEscalation == null ? "" : call.hrEscalation ? "Yes" : "No", call.conversationLanguage, call.callSummary,
  ]);
  return [["Employee", "Code", "Purpose", "Status", "Outcome", "Response", "Created", "HR query category", "Resolution status", "Reported verification status", "HR escalation", "Conversation language", "Call summary"], ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}

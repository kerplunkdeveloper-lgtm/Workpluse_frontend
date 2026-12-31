import { describe, expect, it } from "vitest";
import { callsToCsv, recentCallTo, summarizeCalls, type CallRecord } from "./yazhiniAnalytics";

const now = new Date(2026, 11, 26, 12);
const call = (id: string, status: string, hoursAgo: number, extra: Partial<CallRecord> = {}): CallRecord => ({
  id, employeeId: "e1", purpose: "MISSING_PUNCH", status, createdAt: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(), ...extra,
});

describe("call analytics", () => {
  it("rates only finished calls", () => {
    const summary = summarizeCalls([call("1", "COMPLETED", 1), call("2", "NO_ANSWER", 30), call("3", "IN_PROGRESS", 1)], now);
    expect([summary.connectRate, summary.open, summary.daily.at(-1)?.count]).toEqual([50, 1, 2]);
    expect(summarizeCalls([], now).connectRate).toBeNull();
  });

  it("warns only about calls in the last day", () => {
    expect(recentCallTo([call("1", "COMPLETED", 30)], "e1", now)).toBeUndefined();
    expect(recentCallTo([call("2", "BUSY", 2)], "e1", now)?.id).toBe("2");
  });

  it("neutralises spreadsheet formulas", () => {
    expect(callsToCsv([call("1", "COMPLETED", 1, { capturedReason: "=HYPERLINK(1)" })])).toContain("\"'=HYPERLINK(1)\"");
  });

  it("exports the six structured session-report fields without changing verification state", () => {
    const csv = callsToCsv([call("1", "COMPLETED", 1, {
      hrQueryCategory: "attendance", resolutionStatus: "resolved", reportedVerificationStatus: "unverified",
      hrEscalation: false, conversationLanguage: "English", callSummary: "Synthetic summary",
    })]);
    expect(csv).toContain('"HR query category","Resolution status","Reported verification status","HR escalation","Conversation language","Call summary"');
    expect(csv).toContain('"attendance","resolved","unverified","No","English","Synthetic summary"');
  });
});

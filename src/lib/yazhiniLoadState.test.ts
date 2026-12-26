import { describe, expect, it } from "vitest";
import { callHistoryView, readSettledLoad } from "./yazhiniLoadState";

describe("Yazhini dashboard request states", () => {
  it("keeps a failed history request distinguishable from a successful empty history", () => {
    const failed = readSettledLoad<unknown[]>(
      { status: "rejected", reason: { response: { data: { message: "Yazhini call-history migration is not applied on this database." } } } },
      "Could not load call history.",
    );
    const empty = readSettledLoad<unknown[]>(
      { status: "fulfilled", value: [] },
      "Could not load call history.",
    );

    expect(failed).toEqual({ ok: false, message: "Yazhini call-history migration is not applied on this database." });
    expect(empty).toEqual({ ok: true, value: [] });
  });

  it("preserves good provider status when the employee list fails", () => {
    const status = readSettledLoad({ status: "fulfilled", value: { canInitiate: false } }, "status failed");
    const employees = readSettledLoad<Employee[]>(
      { status: "rejected", reason: new Error("employee request failed") },
      "Could not load employees.",
    );

    expect(status.ok).toBe(true);
    expect(employees).toEqual({ ok: false, message: "employee request failed" });
  });

  it("renders history failure before considering an empty call list", () => {
    expect(callHistoryView(false, "Yazhini call-history migration is not applied on this database.", 0)).toBe("error");
    expect(callHistoryView(false, undefined, 0)).toBe("empty");
    expect(callHistoryView(true, undefined, 0)).toBe("loading");
    expect(callHistoryView(false, undefined, 1)).toBe("records");
  });
});

type Employee = { id: string };

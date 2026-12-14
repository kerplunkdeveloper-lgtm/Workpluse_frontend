import { describe, expect, it } from "vitest";
import { dueNote, myAction, requestsCsv, stageAmount, stageOf } from "./requestBoard";
import type { CompanyRequest } from "./requestMeta";

const request = (overrides: Partial<CompanyRequest>) => ({
  status: "SUBMITTED", requiredBy: null, deliveryDate: null, finalCost: null, indicativePrice: null, quantity: 1,
  particulars: "Laptop", category: "HARDWARE", reference: "REQ-0001", requesterName: "Asha", team: "IT", priority: "NORMAL",
  justification: "Work", canDecide: false, canPlan: false, canMarkOrdered: false, canMarkDelivered: false,
  ...overrides,
}) as CompanyRequest;

describe("request pipeline", () => {
  it("puts every status in one stage", () => {
    expect(["UNDER_REVIEW", "APPROVED", "SCHEDULED", "ORDERED", "CANCELLED"].map((s) => stageOf(s as CompanyRequest["status"])))
      .toEqual(["approval", "costing", "ordering", "transit", "closed"]);
  });

  it("offers only the next step, and nothing when it is someone else's turn", () => {
    expect(myAction(request({ canDecide: true }))?.kind).toBe("approve");
    expect(myAction(request({ status: "APPROVED", canPlan: true }))?.kind).toBe("cost");
    expect(myAction(request({ status: "SCHEDULED", canPlan: true, canMarkOrdered: true, canMarkDelivered: true }))?.kind).toBe("order");
    expect(myAction(request({ status: "ORDERED", canPlan: true, canMarkDelivered: true }))?.kind).toBe("deliver");
    expect(myAction(request({}))).toBeNull();
  });

  it("warns about late and close dates, but not once delivered", () => {
    const today = "2026-12-14";
    expect(dueNote(request({ requiredBy: "2026-12-18T00:00:00.000Z" }), today)?.text).toBe("Due in 4 days");
    expect(dueNote(request({ requiredBy: "2026-12-13T00:00:00.000Z" }), today)?.text).toBe("Overdue by 1 day");
    expect(dueNote(request({ status: "ORDERED", deliveryDate: "2026-12-10T00:00:00.000Z" }), today)?.text).toBe("Delivery overdue");
    expect(dueNote(request({ status: "SCHEDULED", requiredBy: "2026-12-18", deliveryDate: "2026-12-22" }), today)?.tone).toBe("soon");
    expect(dueNote(request({ status: "DELIVERED", requiredBy: "2026-12-01" }), today)).toBeNull();
    expect(dueNote(request({ requiredBy: "2027-01-30" }), today)).toBeNull();
  });

  it("adds fixed costs to estimates and says when an estimate is included", () => {
    expect(stageAmount([request({ finalCost: 500, indicativePrice: 900 }), request({ indicativePrice: 100 })])).toEqual({ total: 600, estimated: true });
    expect(stageAmount([request({ finalCost: 500 })])).toEqual({ total: 500, estimated: false });
  });

  it("keeps typed text from running as a spreadsheet formula", () => {
    const csv = requestsCsv([request({ particulars: '=HYPERLINK("x")' })]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

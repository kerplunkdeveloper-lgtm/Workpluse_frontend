import { describe, expect, it } from "vitest";
import { probationReviewDueDate, probationReviewsDue } from "./probationReview";

describe("probation review dates", () => {
  it("clamps month-end joining dates to the end of the target month", () => {
    expect(probationReviewDueDate({ dateOfJoining: "2026-01-31" }, 1)).toBe("2026-02-28");
    expect(probationReviewDueDate({ dateOfJoining: "2024-02-29" }, 12)).toBe("2025-02-28");
  });

  it("uses the configured period and ignores invalid dates or periods", () => {
    expect(probationReviewDueDate({ dateOfJoining: "2026-06-15" }, 3)).toBe("2026-09-15");
    expect(probationReviewDueDate({ dateOfJoining: "2026-02-30" }, 3)).toBeNull();
    expect(probationReviewDueDate({ dateOfJoining: "2026-01-01" }, -1)).toBeNull();
  });

  it("lists only probationary employees whose review date has arrived", () => {
    const employees = [
      { id: "due", status: "PROBATION", dateOfJoining: "2026-01-10" },
      { id: "upcoming", status: "PROBATION", dateOfJoining: "2026-02-10" },
      { id: "active", status: "ACTIVE", dateOfJoining: "2025-01-10" },
      { id: "no-date", status: "PROBATION" },
    ];

    expect(probationReviewsDue(employees, 3, "2026-04-10").map(({ employee, endDate }) => [employee.id, endDate])).toEqual([
      ["due", "2026-04-10"],
    ]);
  });
});

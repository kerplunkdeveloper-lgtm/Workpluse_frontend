import { describe, expect, it } from "vitest";
import { isNavActive, itemVisible, NAV_SECTIONS } from "./navConfig";

describe("isNavActive", () => {
  it("keeps route matching case-insensitive and slash-safe", () => {
    expect(isNavActive("/PAYROLL/", "/payroll")).toBe(true);
    expect(isNavActive("/payroll/payslips", "/payroll")).toBe(true);
    expect(isNavActive("/payroll-software", "/payroll")).toBe(false);
  });

  it("does not mark a plain route active when query parameters are present", () => {
    expect(isNavActive("/payroll?month=12", "/payroll")).toBe(false);
  });
});

describe("Leaves navigation access", () => {
  it("lets Finance / Payroll Admin open Leaves for self-service applications", () => {
    const leavesItem = NAV_SECTIONS.flatMap((section) => section.items).find((item) => item.href === "/leaves");
    expect(leavesItem).toBeDefined();
    expect(itemVisible(leavesItem!, "FINANCE_PAYROLL_ADMIN")).toBe(true);
  });

  it("lets HR open Leaves to review employee and Finance / Payroll Admin requests", () => {
    const leavesItem = NAV_SECTIONS.flatMap((section) => section.items).find((item) => item.href === "/leaves");
    expect(leavesItem).toBeDefined();
    expect(itemVisible(leavesItem!, "HR")).toBe(true);
  });
});

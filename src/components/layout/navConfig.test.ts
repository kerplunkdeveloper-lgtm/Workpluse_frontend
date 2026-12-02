import { describe, expect, it } from "vitest";
import { isNavActive } from "./navConfig";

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

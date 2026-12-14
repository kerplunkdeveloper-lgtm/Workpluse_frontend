import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { missingPayslipFields, payslipHtmlData, renderPayslipHtml, unknownPayslipFields } from "./payslipHtml";

const details = {
  period: { periodLabel: "December 2026" },
  employee: { name: "Asha <Rao>", employeeCode: "E-1", panNumber: null },
  totals: { grossSalary: 50000, totalDeductions: 1800, netSalary: 48200 },
  earnings: [{ label: "Basic", amount: 50000, category: "BASIC", ytd: 150000 }, { label: "HRA", amount: 0, ytd: 0 }],
  deductions: [{ label: "PF", amount: 1800, ytd: 5400 }],
};
const data = payslipHtmlData(details, { companyName: "Acme" });
const body = (template: string) => renderPayslipHtml(template, data).replace(/<meta[^>]*>|<style>.*<\/style>/g, "");

describe("custom payslip HTML", () => {
  it("fills values, escaping anything that came from data", () => {
    expect(body("<p>{{ employeeName }} {{netSalary}} {{companyName}}</p>")).toBe("<p>Asha &#60;Rao&#62; ₹48,200.00 Acme</p>");
  });

  it("repeats earnings and deductions, leaving out empty lines", () => {
    expect(body("{{#earnings}}[{{label}} {{amount}} {{ytd}}]{{/earnings}}{{#deductions}}[{{label}}]{{/deductions}}"))
      .toBe("[Basic ₹50,000.00 ₹1,50,000.00][PF]");
  });

  it("keeps or drops optional blocks", () => {
    expect(body("{{#panNumber}}PAN {{panNumber}}{{/panNumber}}{{^panNumber}}No PAN{{/panNumber}}")).toBe("No PAN");
  });

  it("flags a file with fixed sample text and misspelt fields", () => {
    expect(missingPayslipFields("<b>Gaurav ₹77,000.00</b>")).toEqual(["employeeName", "netSalary"]);
    expect(unknownPayslipFields("{{employeeName}} {{netPay}}")).toEqual(["netPay"]);
  });

  it("ships a starter design that uses only real fields and fills completely", () => {
    const starter = readFileSync("public/payslip-templates/starter.html", "utf8");
    expect(missingPayslipFields(starter)).toEqual([]);
    expect(unknownPayslipFields(starter)).toEqual([]);
    const html = renderPayslipHtml(starter, data);
    expect(html).not.toContain("{{");
    expect(html).not.toContain("Gaurav");
    expect(html).toContain("₹48,200.00");
  });
});

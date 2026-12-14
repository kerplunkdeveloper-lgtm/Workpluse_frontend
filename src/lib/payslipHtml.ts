/**
 * Fills a company's own payslip HTML with one employee's numbers.
 *
 *   {{employeeName}}                 a value (HTML-escaped)
 *   {{#earnings}}…{{/earnings}}      repeats per line, with {{label}} {{amount}} {{ytd}}
 *   {{#panNumber}}…{{/panNumber}}    kept only when the value exists; {{^panNumber}} for when it does not
 *
 * The result is only ever shown in a sandboxed frame with scripts disabled.
 */
export type PayslipLine = { label: string; amount: string; ytd: string };

export type PayslipHtmlData = {
  values: Record<string, string>;
  lists: { earnings: PayslipLine[]; deductions: PayslipLine[] };
};

export const PAYSLIP_FIELD_GROUPS: { title: string; fields: string[] }[] = [
  { title: "Company", fields: ["companyName", "companyAddress", "companyEmail", "companyPhone", "companyInitial", "logoUrl", "taxLabel", "taxNumber"] },
  { title: "Employee", fields: ["employeeName", "employeeCode", "designation", "department", "branch", "dateOfJoining", "panNumber", "uanNumber", "esiNumber", "bankName", "accountNumber", "ifscCode"] },
  { title: "Period and attendance", fields: ["periodLabel", "payDate", "payslipNumber", "workingDays", "presentDays", "paidLeaveDays", "paidDays", "lopDays", "overtimeHours"] },
  { title: "Totals", fields: ["grossSalary", "totalDeductions", "netSalary", "netSalaryWords", "ytdGross", "ytdDeductions", "ytdNet"] },
  { title: "Sign-off", fields: ["declaration", "signatoryName", "signatoryTitle", "signatureUrl"] },
];

const KNOWN_FIELDS = new Set([...PAYSLIP_FIELD_GROUPS.flatMap((group) => group.fields), "earnings", "deductions", "label", "amount", "ytd"]);

/** A template without these would show every employee the same fixed text. The server enforces the same rule. */
export const REQUIRED_PAYSLIP_FIELDS = ["employeeName", "netSalary"];

export const missingPayslipFields = (html?: string | null) =>
  REQUIRED_PAYSLIP_FIELDS.filter((field) => !new RegExp(`\\{\\{\\s*${field}\\s*\\}\\}`).test(html || ""));

/** Placeholder names in the HTML that nothing will fill, usually a typo. */
export const unknownPayslipFields = (html: string) => [
  ...new Set([...html.matchAll(/\{\{\s*[#^/]?\s*([\w.]+)\s*\}\}/g)].map((match) => match[1]).filter((name) => !KNOWN_FIELDS.has(name))),
];

// Braces are escaped too, so data that looks like a placeholder is never expanded.
const escapeHtml = (value: string) => value.replace(/[&<>"'{}]/g, (c) => `&#${c.charCodeAt(0)};`);

const SECTION = /\{\{\s*([#^])\s*(\w+)\s*\}\}([\s\S]*?)\{\{\s*\/\s*\2\s*\}\}/g;
const VALUE = /\{\{\s*([\w.]+)\s*\}\}/g;

function fill(html: string, values: Record<string, string>, lists: PayslipHtmlData["lists"]): string {
  return html
    .replace(SECTION, (_, type: string, name: string, body: string) => {
      const list = (lists as Record<string, PayslipLine[] | undefined>)[name];
      if (list && type === "#") return list.map((line) => fill(body, { ...values, ...line }, lists)).join("");
      const present = list ? list.length > 0 : Boolean(values[name]);
      return (type === "#") === present ? fill(body, values, lists) : "";
    })
    .replace(VALUE, (_, name: string) => escapeHtml(values[name] ?? ""));
}

// Defence in depth next to the sandbox: no scripts, no requests other than styles, fonts and images.
const GUARD =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src data: https:">` +
  // Buttons in an uploaded file cannot work without scripts; the app has its own Print button.
  `<style>button{display:none!important}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style>`;

export function renderPayslipHtml(template: string, data: PayslipHtmlData) {
  const html = fill(template, data.values, data.lists).replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi, "");
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => head + GUARD) : GUARD + html;
}

const money = (value: unknown) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const date = (value: unknown) => {
  const parsed = new Date(String(value || ""));
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleDateString("en-GB", { timeZone: "UTC" });
};

const text = (value: unknown) => (value === null || value === undefined || value === "N/A" ? "" : String(value));

type Company = { companyName: string; companyAddress?: string; logoUrl?: string | null };

/** Values for a real payslip, from GET /payroll/payslips/:id/details. */
export function payslipHtmlData(details: any, company: Company): PayslipHtmlData {
  const org = details?.organization || {};
  const emp = details?.employee || {};
  const attendance = details?.attendance || {};
  const totals = details?.totals || {};
  const template = details?.template || {};
  const ytd = details?.ytd?.totals || {};
  const lines = (rows: any[] | undefined) =>
    (rows || [])
      .filter((row) => row.category === "BASIC" || Number(row.amount) > 0 || Number(row.ytd) > 0)
      .map((row) => ({ label: String(row.label), amount: money(row.amount), ytd: money(row.ytd ?? row.amount) }));

  return {
    values: {
      companyName: company.companyName,
      companyAddress: company.companyAddress || "",
      companyEmail: text(org.contactEmail),
      companyPhone: text(org.contactPhone),
      companyInitial: company.companyName.trim().charAt(0).toUpperCase(),
      logoUrl: company.logoUrl || "",
      taxLabel: text(org.taxIdentifierLabel),
      taxNumber: text(org.taxIdentifierValue),
      employeeName: text(emp.name),
      employeeCode: text(emp.employeeCode),
      designation: text(emp.designation),
      department: text(emp.department),
      branch: text(emp.branch),
      dateOfJoining: date(emp.dateOfJoining),
      panNumber: text(emp.panNumber),
      uanNumber: text(emp.uanNumber),
      esiNumber: text(emp.esiNumber),
      bankName: text(emp.bankName),
      accountNumber: text(emp.accountNumber),
      ifscCode: text(emp.ifscCode),
      periodLabel: text(details?.period?.periodLabel),
      payDate: date(details?.governance?.disbursedAt || details?.governance?.generatedAt),
      payslipNumber: text(details?.referenceNo),
      workingDays: text(attendance.workingDays),
      presentDays: text(attendance.presentDays),
      paidLeaveDays: text(attendance.paidLeaveDays),
      paidDays: String(Number(attendance.presentDays || 0) + Number(attendance.paidLeaveDays || 0)),
      lopDays: text(attendance.unpaidLeaveDays ?? 0),
      overtimeHours: text(attendance.overtimeHours ?? 0),
      grossSalary: money(totals.grossSalary),
      totalDeductions: money(totals.totalDeductions),
      netSalary: money(totals.netSalary),
      netSalaryWords: text(totals.netSalaryInWords),
      ytdGross: money(ytd.grossSalary ?? totals.grossSalary),
      ytdDeductions: money(ytd.totalDeductions ?? totals.totalDeductions),
      ytdNet: money(ytd.netSalary ?? totals.netSalary),
      declaration: text(template.declarationText),
      signatoryName: text(template.signatoryName),
      signatoryTitle: text(template.signatoryTitle),
      signatureUrl: text(template.signatureImageUrl),
    },
    lists: { earnings: lines(details?.earnings), deductions: lines(details?.deductions) },
  };
}

/** Labelled blanks for the editor preview, so no employee record is invented. */
export function samplePayslipHtmlData(company: Company & Record<string, string | null | undefined>, periodLabel: string): PayslipHtmlData {
  const data = payslipHtmlData(
    {
      organization: { contactEmail: company.companyEmail, contactPhone: company.companyPhone, taxIdentifierLabel: company.taxLabel, taxIdentifierValue: company.taxNumber },
      employee: { name: "Employee name", employeeCode: "Employee code", designation: "Designation", department: "Department", branch: "Branch", panNumber: "PAN", uanNumber: "UAN", esiNumber: "ESI number", bankName: "Bank", accountNumber: "Account number", ifscCode: "IFSC" },
      period: { periodLabel },
      attendance: { workingDays: 0, presentDays: 0, paidLeaveDays: 0 },
      totals: { netSalaryInWords: "Amount in words" },
      template: { declarationText: company.declaration, signatoryName: company.signatoryName, signatoryTitle: company.signatoryTitle, signatureImageUrl: company.signatureUrl },
      earnings: [{ label: "Basic Salary", amount: 0, category: "BASIC" }, { label: "House Rent Allowance", amount: 0, category: "BASIC" }],
      deductions: [{ label: "Provident Fund (PF)", amount: 0, category: "BASIC" }],
      referenceNo: "Payslip number",
    },
    company,
  );
  data.values.dateOfJoining = "Joining date";
  data.values.payDate = "Pay date";
  return data;
}

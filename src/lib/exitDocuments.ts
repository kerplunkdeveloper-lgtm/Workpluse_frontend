/**
 * Exit (offboarding) documents: shared types, placeholders, sample data and presets.
 * The template studio preview and the printable document page render from the same
 * data through ExitDocumentPaper, so what HR sees while editing is what gets printed.
 */

export type LetterheadMode = "STANDARD" | "HEADER_FOOTER" | "FULL_PAGE";
export type ExitAssetKind = "signature" | "stamp" | "background" | "header" | "footer";

export type ExitBranding = {
  primaryColor: string;
  backgroundColor: string;
  footer: string;
  signatoryName: string;
  signatureImageUrl: string;
  stampImageUrl: string;
  backgroundImageUrl: string;
  headerImageUrl: string;
  footerImageUrl: string;
  letterheadMode: LetterheadMode;
  headerHeightMm: number;
  footerHeightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginSideMm: number;
  fontFamily: "SANS" | "SERIF";
  showReference: boolean;
  showDate: boolean;
  showEmployeePhoto: boolean;
  showLogo: boolean;
  tagline: string;
  website: string;
  registration: string;
};

export type CustomExitTemplate = {
  id: string;
  name: string;
  enabled: boolean;
  title: string;
  subtitle: string;
  addressTo: "NONE" | "EMPLOYEE";
  subject: string;
  body: string;
  closingLabel: string;
  signatoryTitle: string;
};

export type StandardDocType = "FF_STATEMENT" | "CLEARANCE_CERTIFICATE" | "RELIEVING_LETTER" | "EXPERIENCE_LETTER";

export type ExitTemplates = {
  branding: ExitBranding;
  customTemplates: CustomExitTemplate[];
} & Record<StandardDocType, Record<string, string>>;

export type ExitDocumentData = {
  docType: string;
  generatedDate: string;
  organization: { name: string; email?: string; phone?: string; address?: string; logoUrl?: string | null };
  template: ExitTemplates;
  employee: {
    id?: string;
    code?: string;
    name?: string;
    avatarUrl?: string | null;
    email?: string | null;
    phone?: string | null;
    designation?: string;
    department?: string;
    branch?: string;
    joiningDate?: string;
    lastWorkingDay?: string;
    tenure?: string;
  };
  exit?: { id?: string; exitType?: string; exitTypeLabel?: string; referenceNo?: string; status?: string; resignationDate?: string; reason?: string };
  settlement?: Record<string, any> | null;
  clearances?: Array<{ department: string; itemName: string; status: string; clearedBy?: string; clearedAt?: string; recoveryAmount?: number; remarks?: string }>;
};

export const STANDARD_DOCS: Array<{ id: StandardDocType; label: string; description: string }> = [
  { id: "FF_STATEMENT", label: "Full & Final Statement", description: "Earnings, recoveries and the net amount payable." },
  { id: "CLEARANCE_CERTIFICATE", label: "No-Dues Certificate", description: "Department sign-offs for assets and dues." },
  { id: "RELIEVING_LETTER", label: "Relieving Letter", description: "Confirms the employee is relieved from duty." },
  { id: "EXPERIENCE_LETTER", label: "Experience Certificate", description: "Tenure, last designation and conduct." },
];

export const isStandardDoc = (id: string): id is StandardDocType => STANDARD_DOCS.some((doc) => doc.id === id);

/** Editable fields of each standard document, in the order they appear on the page. */
export const STANDARD_FIELDS: Record<StandardDocType, Array<{ key: string; label: string; multiline?: boolean; hint?: string }>> = {
  FF_STATEMENT: [
    { key: "title", label: "Document title" },
    { key: "subtitle", label: "Subtitle", hint: "Leave empty to remove it." },
    { key: "paymentMode", label: "Payment mode" },
    { key: "signatoryTitle", label: "Company signature label" },
    { key: "acceptanceTitle", label: "Employee signature label", hint: "Leave empty to print without an employee signature." },
  ],
  CLEARANCE_CERTIFICATE: [
    { key: "title", label: "Document title" },
    { key: "subtitle", label: "Subtitle", hint: "Leave empty to remove it." },
    { key: "introduction", label: "Introduction", multiline: true },
    { key: "closing", label: "Closing statement", multiline: true },
    { key: "leftSignatoryTitle", label: "Left signature label" },
    { key: "rightSignatoryTitle", label: "Right signature label", hint: "Leave empty for a single signature." },
  ],
  RELIEVING_LETTER: [
    { key: "title", label: "Document title" },
    { key: "subject", label: "Subject line" },
    { key: "greeting", label: "Greeting" },
    { key: "paragraph1", label: "Paragraph 1", multiline: true },
    { key: "paragraph2", label: "Paragraph 2", multiline: true },
    { key: "paragraph3", label: "Paragraph 3", multiline: true },
    { key: "signatoryTitle", label: "Signatory title" },
    { key: "signatorySubtitle", label: "Signatory subtitle" },
  ],
  EXPERIENCE_LETTER: [
    { key: "title", label: "Document title" },
    { key: "subtitle", label: "Subtitle", hint: "For example: To Whomsoever It May Concern." },
    { key: "body", label: "Letter body", multiline: true, hint: "Leave a blank line between paragraphs." },
    { key: "closingLabel", label: "Closing line" },
    { key: "signatoryTitle", label: "Signatory title" },
    { key: "signatorySubtitle", label: "Signatory subtitle" },
  ],
};

export const EXPERIENCE_PARAGRAPHS = ["paragraph1", "paragraph2", "paragraph3", "paragraph4"] as const;

/** The experience letter keeps legacy paragraph fields; the editor shows them as one body. */
export const experienceBody = (section: Record<string, string> | undefined) => {
  if (!section) return "";
  if (section.body?.trim()) return section.body;
  return EXPERIENCE_PARAGRAPHS.map((key) => section[key]).filter((value) => value?.trim()).join("\n\n");
};

export const PLACEHOLDERS: Array<{ key: string; label: string }> = [
  { key: "employeeName", label: "Employee name" },
  { key: "employeeCode", label: "Employee code" },
  { key: "designation", label: "Designation" },
  { key: "department", label: "Department" },
  { key: "branch", label: "Branch" },
  { key: "joiningDate", label: "Joining date" },
  { key: "lastWorkingDay", label: "Last working day" },
  { key: "resignationDate", label: "Resignation date" },
  { key: "tenure", label: "Length of service" },
  { key: "exitType", label: "Exit type" },
  { key: "employeeEmail", label: "Employee email" },
  { key: "companyName", label: "Company name" },
  { key: "companyAddress", label: "Company address" },
  { key: "signatoryName", label: "Signatory name" },
  { key: "referenceNo", label: "Reference number" },
  { key: "today", label: "Issue date" },
];

const PLACEHOLDER_KEYS = new Set(PLACEHOLDERS.map((item) => item.key));
const TOKEN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function placeholderValues(data: ExitDocumentData): Record<string, string> {
  const emp = data.employee || {};
  return {
    employeeName: emp.name || "",
    employeeCode: emp.code || "",
    designation: emp.designation || "",
    department: emp.department || "",
    branch: emp.branch || "",
    joiningDate: emp.joiningDate || "",
    lastWorkingDay: emp.lastWorkingDay || "",
    resignationDate: data.exit?.resignationDate || "",
    tenure: emp.tenure || "",
    exitType: data.exit?.exitTypeLabel || humanize(data.exit?.exitType),
    employeeEmail: emp.email || "",
    companyName: data.organization?.name || "",
    companyAddress: data.organization?.address || "",
    signatoryName: data.template?.branding?.signatoryName || "",
    referenceNo: data.exit?.referenceNo || "",
    today: data.generatedDate || "",
  };
}

/** Replaces known placeholders. Unknown ones are removed, so a typo never prints as {{...}}. */
export function fillPlaceholders(text: string | undefined, values: Record<string, string>) {
  return String(text || "").replace(TOKEN, (_match, key: string) => (PLACEHOLDER_KEYS.has(key) ? values[key] ?? "" : ""));
}

/** Placeholders a template uses that the system does not know, for the editor's warning. */
export function unknownPlaceholders(text: string | undefined) {
  const found = new Set<string>();
  for (const match of String(text || "").matchAll(TOKEN)) if (!PLACEHOLDER_KEYS.has(match[1])) found.add(match[1]);
  return [...found];
}

/** Text placeholders found in a template, with spacing or other typos that still match a key. */
export function templateTextIssues(template: Record<string, unknown> | undefined) {
  const issues: Array<{ field: string; tokens: string[] }> = [];
  for (const [field, value] of Object.entries(template || {})) {
    if (typeof value !== "string") continue;
    const tokens = unknownPlaceholders(value);
    const unclosed = (value.match(/\{\{/g) || []).length !== (value.match(/\}\}/g) || []).length;
    if (tokens.length || unclosed) issues.push({ field, tokens: unclosed ? [...tokens, "unclosed {{ }}"] : tokens });
  }
  return issues;
}

export function humanize(value?: string | null) {
  if (!value) return "";
  return value.toLowerCase().split("_").map((part, index) => (index === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part)).join(" ");
}

export const formatInr = (value: unknown) => `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowThousand(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const restWords = rest < 20 ? ONES[rest] : `${TENS[Math.floor(rest / 10)]}${rest % 10 ? ` ${ONES[rest % 10]}` : ""}`;
  return [hundred ? `${ONES[hundred]} Hundred` : "", restWords].filter(Boolean).join(" ");
}

/** Indian numbering (lakh, crore) for the net amount line of the F&F statement. */
export function rupeesInWords(amount: number) {
  const value = Math.round(Math.abs(Number(amount) || 0) * 100);
  let rupees = Math.floor(value / 100);
  const paise = value % 100;
  if (!rupees && !paise) return "Rupees Zero Only";
  const parts: string[] = [];
  const crore = Math.floor(rupees / 10000000); rupees %= 10000000;
  const lakh = Math.floor(rupees / 100000); rupees %= 100000;
  const thousand = Math.floor(rupees / 1000); rupees %= 1000;
  if (crore) parts.push(`${crore >= 1000 ? rupeesInWords(crore).replace(/^Rupees | Only$/g, "") : belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowThousand(lakh)} Lakh`);
  if (thousand) parts.push(`${belowThousand(thousand)} Thousand`);
  if (rupees) parts.push(belowThousand(rupees));
  const words = parts.join(" ");
  return `${Number(amount) < 0 ? "Minus " : ""}Rupees ${words || "Zero"}${paise ? ` and ${belowThousand(paise)} Paise` : ""} Only`;
}

/** Realistic sample used by the template studio preview. */
export function sampleDocumentData(templates: ExitTemplates, docType: string, company?: { name?: string; address?: string | null; email?: string | null; phone?: string | null; logoUrl?: string | null } | null): ExitDocumentData {
  return {
    docType,
    generatedDate: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
    organization: {
      name: company?.name || "Your Company",
      address: company?.address || "",
      email: company?.email || "",
      phone: company?.phone || "",
      logoUrl: company?.logoUrl || null,
    },
    template: templates,
    employee: {
      code: "EMP-1042",
      name: "Priya Raman",
      email: "priya.raman@example.com",
      designation: "Senior Product Designer",
      department: "Design",
      branch: "Chennai",
      joiningDate: "3 June 2022",
      lastWorkingDay: "31 December 2026",
      tenure: "4 years 6 months",
    },
    exit: { exitType: "RESIGNATION", exitTypeLabel: "Resignation", referenceNo: "EXIT-EMP-1042-A1B2C3", resignationDate: "1 December 2026" },
    settlement: {
      status: "CALCULATED",
      workedDaysInFinalMonth: 22,
      finalSalaryPayable: 61290,
      leaveEncashmentDays: 6,
      leaveEncashmentAmount: 16700,
      pendingReimbursements: 2350,
      overtimePay: 0,
      gratuityOrBonus: 0,
      otherEarnings: 0,
      grossEarnings: 80340,
      lopDays: 0,
      lopDeduction: 0,
      noticeShortfallDays: 0,
      noticeShortfallDeduction: 0,
      assetRecoveryAmount: 0,
      loanOrAdvanceRecovery: 5000,
      statutoryDeductions: 2000,
      otherDeductions: 0,
      totalDeductions: 7000,
      netPayable: 73340,
    },
    clearances: [
      { department: "IT_ASSETS", itemName: "Laptop, charger and peripherals", status: "CLEARED", clearedBy: "IT Admin", clearedAt: "29 December 2026", recoveryAmount: 0 },
      { department: "REPORTING_MANAGER", itemName: "Project handover and documentation", status: "CLEARED", clearedBy: "Design Lead", clearedAt: "30 December 2026", recoveryAmount: 0 },
      { department: "FINANCE_PAYROLL", itemName: "Expense and travel claims", status: "CLEARED", clearedBy: "Finance", clearedAt: "30 December 2026", recoveryAmount: 0 },
      { department: "HR_ADMIN", itemName: "ID card and access badge", status: "CLEARED", clearedBy: "HR", clearedAt: "31 December 2026", recoveryAmount: 0 },
    ],
  };
}

export const newCustomTemplateId = () => `CUSTOM_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

/** Starting points for "New document". Every preset only uses placeholders the system fills. */
export const CUSTOM_TEMPLATE_PRESETS: Array<{ key: string; label: string; description: string; template: Omit<CustomExitTemplate, "id" | "enabled"> }> = [
  {
    key: "experience",
    label: "Experience letter",
    description: "Addressed letter confirming service, role and tenure.",
    template: {
      name: "Experience letter",
      title: "Experience Letter",
      subtitle: "",
      addressTo: "EMPLOYEE",
      subject: "Experience letter",
      body: "Dear {{employeeName}},\n\nThis is to certify that you were employed with {{companyName}} from {{joiningDate}} to {{lastWorkingDay}}, a period of {{tenure}}.\n\nAt the time of leaving, you held the position of {{designation}} in the {{department}} department.\n\nWe thank you for your contribution and wish you success in your future endeavours.",
      closingLabel: "For {{companyName}}",
      signatoryTitle: "Human Resources",
    },
  },
  {
    key: "relieving-experience",
    label: "Relieving cum experience letter",
    description: "One letter that relieves the employee and confirms service.",
    template: {
      name: "Relieving cum experience letter",
      title: "Relieving cum Experience Letter",
      subtitle: "",
      addressTo: "EMPLOYEE",
      subject: "Relieving and experience letter",
      body: "Dear {{employeeName}},\n\nWith reference to your resignation dated {{resignationDate}}, you are relieved from the services of {{companyName}} at the close of business on {{lastWorkingDay}}.\n\nYou worked with us from {{joiningDate}} to {{lastWorkingDay}} ({{tenure}}). Your last designation was {{designation}}, {{department}} department.\n\nWe confirm that your clearances are complete and wish you every success.",
      closingLabel: "For {{companyName}}",
      signatoryTitle: "Authorized Signatory",
    },
  },
  {
    key: "noc",
    label: "No Objection Certificate",
    description: "States the company has no objection to new employment.",
    template: {
      name: "No Objection Certificate",
      title: "No Objection Certificate",
      subtitle: "To Whomsoever It May Concern",
      addressTo: "NONE",
      subject: "",
      body: "This is to certify that {{employeeName}} (Employee Code: {{employeeCode}}) was employed with {{companyName}} as {{designation}} until {{lastWorkingDay}}.\n\n{{companyName}} has no objection to {{employeeName}} taking up employment with any other organization.",
      closingLabel: "For {{companyName}}",
      signatoryTitle: "Authorized Signatory",
    },
  },
  {
    key: "service",
    label: "Service certificate",
    description: "Short third-party certificate of employment dates.",
    template: {
      name: "Service certificate",
      title: "Service Certificate",
      subtitle: "To Whomsoever It May Concern",
      addressTo: "NONE",
      subject: "",
      body: "This is to certify that {{employeeName}} (Employee Code: {{employeeCode}}) served {{companyName}} from {{joiningDate}} to {{lastWorkingDay}}.\n\nTheir designation at the time of leaving was {{designation}}.",
      closingLabel: "For {{companyName}}",
      signatoryTitle: "Head of Human Resources",
    },
  },
  {
    key: "blank",
    label: "Blank document",
    description: "Start from an empty page.",
    template: {
      name: "New document",
      title: "Document Title",
      subtitle: "",
      addressTo: "NONE",
      subject: "",
      body: "",
      closingLabel: "For {{companyName}}",
      signatoryTitle: "Authorized Signatory",
    },
  },
];

/** A4 width in millimetres, used to size an uploaded header or footer strip from its pixels. */
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

export async function imageHeightAtA4Width(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const height = (A4_WIDTH_MM * bitmap.height) / Math.max(1, bitmap.width);
    bitmap.close();
    return Math.round(height);
  } catch {
    return null;
  }
}

export async function imageAspect(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const ratio = bitmap.width / Math.max(1, bitmap.height);
    bitmap.close();
    return ratio;
  } catch {
    return null;
  }
}

/**
 * Reads a full-page letterhead image and measures how much of the top and bottom of the
 * A4 page its artwork covers, so the text area can start below the header and stop above
 * the footer. Near-white pixels (a faint watermark) count as empty. Returns millimetres.
 */
export async function detectLetterheadMargins(file: File): Promise<{ topMm: number; bottomMm: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const width = 240;
    const height = Math.max(1, Math.round((width * bitmap.height) / Math.max(1, bitmap.width)));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const { data } = ctx.getImageData(0, 0, width, height);
    const inked = (y: number) => {
      let count = 0;
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (data[i + 3] > 20 && Math.min(data[i], data[i + 1], data[i + 2]) < 232) count++;
        if (count >= 2) return true;
      }
      return false;
    };
    const gap = Math.max(4, Math.round(height * 0.04));
    // Walk from one edge inward; the artwork ends where a clear band of at least `gap` rows begins.
    const extent = (fromTop: boolean) => {
      const rows = Array.from({ length: height }, (_, i) => (fromTop ? i : height - 1 - i));
      let last = -1;
      let clear = 0;
      for (let step = 0; step < rows.length; step++) {
        if (inked(rows[step])) { last = step; clear = 0; }
        else if (last >= 0 && ++clear >= gap) break;
      }
      return last + 1;
    };
    const toMm = (rows: number) => (rows / height) * A4_HEIGHT_MM;
    return { topMm: toMm(extent(true)), bottomMm: toMm(extent(false)) };
  } catch {
    return null;
  }
}

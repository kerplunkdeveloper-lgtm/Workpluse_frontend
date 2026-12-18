/** Offer letter templates: shared types, placeholders and starter content. */

export type PdfField = { page: number; x: number; y: number; fontSize: number; color: string; maxWidth: number };
export type BlockType = "heading" | "paragraph" | "bullet" | "pagebreak" | "spacer";
export type OfferBlock = { id: string; type: BlockType; text: string };
export type StoredPdf = { fileName?: string; bytes?: number } | null;

export type OfferTemplate = {
  layout: "STANDARD" | "CUSTOM";
  // Standard letter
  title: string;
  showTitle: boolean;
  greeting: string;
  introduction: string;
  terms: string[];
  includeDetailsTable: boolean;
  // Custom content
  blocks: OfferBlock[];
  showDate: boolean;
  dateLine: string;
  // Acceptance and signature
  acceptanceEnabled: boolean;
  acceptanceText: string;
  closingText: string;
  signatoryName: string;
  signatoryTitle: string;
  showCompanyUnderSignature: boolean;
  signatureImageUrl: string;
  stampImageUrl: string;
  // Look
  primaryColor: string;
  fontFamily: "SANS" | "SERIF";
  fontSizePt: number;
  showPageNumbers: boolean;
  footer: string;
  // Letterhead layers
  standardHeader: boolean;
  headerImageUrl: string;
  footerImageUrl: string;
  backgroundImageUrl: string;
  letterheadPdf: StoredPdf;
  headerPages: "ALL" | "FIRST";
  footerPages: "ALL" | "LAST";
  marginTopMm: number;
  marginBottomMm: number;
  marginSideMm: number;
  // Fill a designed PDF form (advanced)
  pdf: StoredPdf;
  pdfFields: Record<string, PdfField>;
  version?: number;
};

export type OfferTemplateItem = { id: string; name: string; isDefault: boolean; template: OfferTemplate };
export type OfferTemplateList = { defaultId: string; items: OfferTemplateItem[] };
export type OfferImageKind = "header" | "footer" | "background" | "signature" | "stamp";

export const MAX_TEMPLATES = 10;
export const MAX_TERMS = 8;
export const MAX_BLOCKS = 80;

export const IMAGE_FIELD: Record<OfferImageKind, keyof OfferTemplate> = {
  header: "headerImageUrl",
  footer: "footerImageUrl",
  background: "backgroundImageUrl",
  signature: "signatureImageUrl",
  stamp: "stampImageUrl",
};

export const BLOCK_LABEL: Record<BlockType, string> = {
  heading: "Heading",
  paragraph: "Paragraph",
  bullet: "Bullet point",
  pagebreak: "Page break",
  spacer: "Blank space",
};

export const STANDARD_TERMS = [
  "Probation period: 3 months.",
  "Notice period: 30 days after confirmation.",
  "Working hours: As per company policy.",
  "This offer is subject to verification of the information and documents provided during onboarding.",
  "Compensation, benefits and leave are governed by the company's current policies and applicable law.",
  "You must protect confidential company, customer and employee information and use personal data only for authorized business purposes.",
  "All work product and intellectual property created during employment for company business belongs to the company, subject to applicable law.",
  "This offer may be withdrawn or employment may be terminated in accordance with company policy, the employment agreement and applicable law.",
];

export const STANDARD_WORDING: Pick<OfferTemplate, "title" | "greeting" | "introduction" | "terms" | "footer" | "primaryColor"> = {
  title: "EMPLOYMENT OFFER LETTER",
  greeting: "Dear {{candidateName}},",
  introduction: "We are pleased to offer you employment with {{companyName}}. We believe your skills and experience will be a valuable addition to our team.",
  terms: STANDARD_TERMS,
  footer: "This is a digitally generated offer letter. Please retain a copy for your records.",
  primaryColor: "#163b8f",
};

/** Every placeholder the offer letter fills in, with a plain-language label. */
export const OFFER_PLACEHOLDERS: Array<{ key: string; label: string; group: "Candidate" | "Job" | "Pay" | "Company" }> = [
  { key: "candidateName", label: "Candidate name", group: "Candidate" },
  { key: "candidateFirstName", label: "First name", group: "Candidate" },
  { key: "email", label: "Email", group: "Candidate" },
  { key: "phone", label: "Phone", group: "Candidate" },
  { key: "currentAddress", label: "Address", group: "Candidate" },
  { key: "designation", label: "Designation", group: "Job" },
  { key: "department", label: "Department", group: "Job" },
  { key: "workLocation", label: "Work location", group: "Job" },
  { key: "joiningDate", label: "Joining date", group: "Job" },
  { key: "employeeCode", label: "Employee code", group: "Job" },
  { key: "probationMonths", label: "Probation (months)", group: "Job" },
  { key: "noticePeriodDays", label: "Notice (days)", group: "Job" },
  { key: "workingHours", label: "Working hours", group: "Job" },
  { key: "monthlyCtcNumber", label: "Monthly salary (number)", group: "Pay" },
  { key: "annualCtcNumber", label: "Annual CTC (number)", group: "Pay" },
  { key: "monthlyCtc", label: "Monthly salary (with INR)", group: "Pay" },
  { key: "annualCtc", label: "Annual CTC (with INR)", group: "Pay" },
  { key: "basicMonthly", label: "Basic (monthly)", group: "Pay" },
  { key: "hraMonthly", label: "HRA (monthly)", group: "Pay" },
  { key: "specialAllowanceMonthly", label: "Special allowance (monthly)", group: "Pay" },
  { key: "companyName", label: "Company name", group: "Company" },
  { key: "companyAddress", label: "Company address", group: "Company" },
  { key: "offerDate", label: "Offer date", group: "Company" },
  { key: "referenceNo", label: "Reference number", group: "Company" },
];

const KNOWN = new Set([
  ...OFFER_PLACEHOLDERS.map((item) => item.key),
  "employeeName", "organizationName", "salary", "annualSalary", "employee_name", "joining_date", "branch", "issuedDate",
]);

export function unknownOfferPlaceholders(text: string | undefined) {
  const found = new Set<string>();
  for (const match of String(text || "").matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) if (!KNOWN.has(match[1])) found.add(match[1]);
  return [...found];
}

export const PDF_FIELD_SUGGESTIONS = OFFER_PLACEHOLDERS.map((item) => item.key);
export const newPdfField = (): PdfField => ({ page: 1, x: 100, y: 200, fontSize: 10, color: "#111827", maxWidth: 0 });
export const newBlockId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const block = (type: BlockType, text = ""): OfferBlock => ({ id: newBlockId(), type, text });

type Starter = { key: string; label: string; description: string; patch: Partial<OfferTemplate> };

const FULL_OFFER_BLOCKS = (): OfferBlock[] => [
  block("paragraph", "Dear {{candidateName}},"),
  block("paragraph", "We are delighted to extend an offer for the position of {{designation}} at {{companyName}}. Your potential and skills are highly regarded, and we are excited to welcome you to our team, where we believe your contributions will greatly benefit both our company and our clients."),
  block("paragraph", "Effective from {{joiningDate}}, you will serve as a {{designation}} at our organization. Your annual remuneration will be Rs {{annualCtcNumber}}, reflecting the cost to the company (CTC), with a monthly salary of Rs {{monthlyCtcNumber}}. Salary payments will be made on or before the 5th of each calendar month."),
  block("paragraph", "You will be under a probationary period for the initial {{probationMonths}} months from your joining date. After the successful completion of this probationary period, your position will be confirmed following a satisfactory performance review."),
  block("paragraph", "Additional allowances and benefits, as determined by the management, may also be applicable to you. Furthermore, your salary will be subject to periodic reviews based on your performance."),
  block("paragraph", "Details regarding leave and other company policies are outlined in the attached Annexure. These policies are periodically reviewed and updated for your benefit by {{companyName}}'s management."),
  block("pagebreak"),
  block("heading", "ANNEXURE"),
  block("heading", "Personal Particulars:"),
  block("paragraph", "Kindly keep us informed of any changes in your residential address, family status, or any other relevant particulars. Additionally, please provide the name and address of your legal heir/nominee."),
  block("heading", "Nature of Work:"),
  block("paragraph", "Your responsibilities and the nature of your work will be assigned and explained to you by your senior colleagues from time to time, and we expect you to maintain high standards of initiative, creativity, efficiency, and economy in your role within the organization."),
  block("heading", "Working Hours:"),
  block("paragraph", "Our regular working hours are {{workingHours}}."),
  block("heading", "Assignment, Transfer, and Deputation:"),
  block("paragraph", "While you have been engaged for a specific position, {{companyName}} reserves the right to assign, transfer, or depute you to any of the company's branch offices, whether existing at the time of your appointment or established in the future."),
  block("heading", "Training:"),
  block("paragraph", "You should be prepared for training at any location whenever required. Such training will be conducted at the company's expense."),
  block("heading", "Intellectual Property Right:"),
  block("paragraph", "During the period of your employment with us, if you develop any inventions, process improvements, operational enhancements, or other methods likely to improve the company's activities, the company will have the right to use, utilize, and exploit these developments. The company will have sole ownership rights to all intellectual property created during your association with us."),
  block("heading", "Secrecy or Confidentiality:"),
  block("paragraph", "Throughout your employment and thereafter, you are prohibited from divulging or disclosing, for personal or other purposes, any information or knowledge obtained during your employment about the company's business or affairs. You are also required to prevent others from doing so."),
  block("heading", "Leave:"),
  block("paragraph", "You are entitled to leave as per the applicable laws and the Standing Orders of the company. Three days' advance notice is required to avail leave. In the case of sick leave, you will need to provide a doctor's certificate for the duration of the leave. Unapproved leave or absence from work is considered unpaid leave/absence."),
  block("heading", "Termination of Service"),
  block("bullet", "Either party can terminate this employment by serving one month's notice on the other; the company may opt to pay salary in lieu of the notice period for immediate termination."),
  block("bullet", "In the event that you decide to leave the company, you must provide at least one month's notice or pay to the company one month's salary in lieu of notice."),
  block("bullet", "During the probationary period, no notice period is required for employment termination."),
  block("bullet", "Breach of the company's code of conduct, non-conformance with contractual obligations, or violations of the terms and conditions of this agreement may result in immediate termination."),
  block("spacer"),
  block("paragraph", "Please note that the terms and conditions mentioned in this letter are based on current company policies and procedures."),
  block("paragraph", "You are signing this offer letter to confirm your acceptance of the terms and conditions and that you will be joining {{companyName}} on the given date."),
  block("paragraph", "I am looking forward to working with you!"),
];

export const STARTERS: Starter[] = [
  {
    key: "full",
    label: "Full offer letter with annexure",
    description: "Multi-page letter with an Annexure, bullet points and a candidate acceptance block.",
    patch: {
      layout: "CUSTOM", title: "Offer Letter", showTitle: true, showDate: true, dateLine: "Date : {{offerDate}}", includeDetailsTable: false,
      blocks: FULL_OFFER_BLOCKS(), closingText: "Sincerely,", showCompanyUnderSignature: true, signatoryTitle: "Authorized signatory",
      acceptanceEnabled: true,
      acceptanceText: "I, {{candidateName}}, confirm that I have read the terms of employment set out in this letter, that I fully understand them and their implications, and that I now accept the offer of employment.",
    },
  },
  {
    key: "short",
    label: "Short offer letter",
    description: "One page: offer, pay, joining date and acceptance.",
    patch: {
      layout: "CUSTOM", title: "Offer Letter", showTitle: true, showDate: true, dateLine: "Date : {{offerDate}}", includeDetailsTable: false,
      blocks: [
        block("paragraph", "Dear {{candidateName}},"),
        block("paragraph", "We are pleased to offer you the position of {{designation}} in the {{department}} department at {{companyName}}, based at {{workLocation}}."),
        block("paragraph", "Your joining date will be {{joiningDate}}. Your gross monthly salary will be Rs {{monthlyCtcNumber}} (Rs {{annualCtcNumber}} per year). You will be on probation for {{probationMonths}} months."),
        block("paragraph", "Please sign below to accept this offer. We look forward to welcoming you to the team."),
      ],
      closingText: "Sincerely,", showCompanyUnderSignature: true, acceptanceEnabled: true,
      acceptanceText: "I, {{candidateName}}, accept this offer of employment on the terms stated above.",
    },
  },
  {
    key: "standard",
    label: "Standard letter",
    description: "Greeting, introduction, an offer details table and terms. No custom wording needed.",
    patch: { layout: "STANDARD", includeDetailsTable: true, ...STANDARD_WORDING, acceptanceEnabled: false, closingText: "", showCompanyUnderSignature: false },
  },
  {
    key: "blank",
    label: "Blank custom letter",
    description: "Start with an empty page and write your own content.",
    patch: { layout: "CUSTOM", title: "Offer Letter", showTitle: true, showDate: true, dateLine: "Date : {{offerDate}}", includeDetailsTable: false, blocks: [block("paragraph", "Dear {{candidateName}},"), block("paragraph", "")], closingText: "Sincerely,", acceptanceEnabled: false },
  },
];

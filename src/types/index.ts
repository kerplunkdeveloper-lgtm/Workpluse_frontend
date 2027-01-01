export type UserRole = "SUPER_ADMIN" | "DEVELOPER" | "COMPANY_ADMIN" | "FINANCE_PAYROLL_ADMIN" | "DEPARTMENT_MANAGER" | "TEAM_LEADER" | "MANAGER" | "HR" | "EMPLOYEE";

export type AttendanceStatus =
  | "PRESENT"
  | "ABSENT"
  | "PUNCH_OUT"
  | "LATE"
  | "HALF_DAY"
  | "SHORT_HOURS"
  | "ON_LEAVE"
  | "HOLIDAY"
  | "WEEK_OFF"
  | "WORK_FROM_HOME";

export type RequestStatus = "PENDING" | "APPROVED" | "REJECTED";

export type SubscriptionPlan = "FREE_TRIAL" | "STARTER" | "PROFESSIONAL" | "ENTERPRISE";

export interface SubscriptionPlanOption {
  id: SubscriptionPlan;
  name: string;
  badge: string;
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  maxEmployees: number;
  maxBranches: number;
  storageGb?: number;
  description: string;
  features: string[];
  popular: boolean;
}

export interface WorkspaceFeatures {
  maxEmployees?: number;
  maxBranches?: number;
  hasPayroll?: boolean;
  hasApiAccess?: boolean;
  hasGeofence?: boolean;
  hasShiftPlanner?: boolean;
}

export interface WorkspaceEntitlement {
  state: string;
  allowApp: boolean;
  code?: string | null;
  message?: string | null;
  daysRemaining?: number | null;
  expiresAt?: string | Date | null;
}

export interface Organization {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  taxId?: string;
  timezone?: string;
  logoUrl?: string | null;
  requireAdminTwoFactor?: boolean;
  subscriptionPlan?: SubscriptionPlan;
  subscriptionStatus?: string;
  subscriptionExpiresAt?: string | Date | null;
  trialEndsAt?: string | Date | null;
  maxEmployees?: number;
  planLocked?: boolean;
  createdAt?: string | Date;
  branches?: Branch[];
  departments?: Department[];
}

export interface Branch {
  id: string;
  organizationId: string;
  name: string;
  address?: string;
  latitude: number | string;
  longitude: number | string;
  radiusMeters: number;
}

export interface Department {
  id: string;
  organizationId: string;
  name: string;
  managerId?: string;
  manager?: {
    id: string;
    firstName: string;
    lastName: string;
  };
}

export interface Shift {
  id: string;
  organizationId: string;
  name: string;
  startTime: string;
  endTime: string;
  overtimeStartTime?: string | null;
  graceMinutes: number;
  breakMinutes?: number;
  lunchMinutes?: number;
  breakIncluded?: boolean;
  lunchIncluded?: boolean;
  durationMinutes?: number;
  durationHours?: string;
  durationLabel?: string;
  scheduledWorkMinutes?: number;
  scheduledWorkHours?: string;
  scheduledWorkLabel?: string;
  workingDays: string;
  flexiblePunching?: boolean;
  totalWorkingMinutes?: number | null;
}

export interface Employee {
  id: string;
  organizationId: string;
  userId?: string;
  employeeCode: string | null;
  reportingManagerId?: string | null;
  reportingManager?: { id: string; firstName: string; lastName?: string | null; employeeCode?: string } | null;
  firstName: string;
  lastName: string;
  phone?: string;
  designation?: string;
  avatarUrl?: string;
  status: "ACTIVE" | "INACTIVE" | "TERMINATED" | "PROBATION" | "NOTICE_PERIOD";
  branchId?: string;
  departmentId?: string;
  shiftId?: string;
  flexiblePunching?: boolean;
  ctc?: number;
  gender?: "MALE" | "FEMALE" | null;
  bloodGroup?: "A_POSITIVE" | "A_NEGATIVE" | "B_POSITIVE" | "B_NEGATIVE" | "AB_POSITIVE" | "AB_NEGATIVE" | "A1B_POSITIVE" | "A1B_NEGATIVE" | "O_POSITIVE" | "O_NEGATIVE" | null;
  maritalStatus?: "MARRIED" | "UNMARRIED" | "DIVORCED" | "WIDOWED" | null;
  dateOfBirth?: string | null;
  dateOfJoining?: string | null;
  employmentType?: "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERN" | null;
  workEmail?: string | null;
  personalEmail?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  salaryStructure?: { annualCtc?: number | string | null; monthlyCtc?: number | string | null } | null;
  panNumber?: string;
  uanNumber?: string;
  esiNumber?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  branch?: Branch;
  department?: Department;
  shift?: Shift;
  user?: {
    id: string;
    email: string;
    role: UserRole;
    avatarUrl?: string;
    isActive?: boolean;
  };
  createdAt?: string;
}

export interface User {
  id: string;
  email: string;
  role: UserRole;
  organizationId: string;
  organization?: Organization;
  employee?: Employee;
  avatarUrl?: string;
  planLocked?: boolean;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
  /** Workspace policy blocks this admin until two-step verification is on. */
  twoFactorSetupRequired?: boolean;
  entitlement?: WorkspaceEntitlement;
  features?: WorkspaceFeatures;
}

export interface BreakRecord {
  id?: string;
  start: string;
  end?: string | null;
  durationMinutes?: number;
  durationSeconds?: number;
}

export interface Attendance {
  id: string;
  /** Approved shoots for this employee on this date (history API only). */
  shoots?: {
    id: string;
    shootName: string;
    location: string;
    /** Settlement hours; null until a settlement is submitted. */
    minutes: number | null;
    settlementStatus: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | null;
  }[];
  organizationId: string;
  employeeId: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  status: AttendanceStatus;
  /** Approved leave type associated with this date, included by attendance history. */
  leaveType?: Pick<LeaveType, "id" | "name" | "code" | "isPaid"> | null;
  workingMinutes?: number;
  breakMinutes?: number;
  lunchMinutes?: number;
  pausedMinutes?: number;
  totalPauseMinutes?: number;
  totalAttendanceMinutes?: number;
  scheduledWorkMinutes?: number;
  overtimeMinutes?: number;
  workHours?: number;
  workMinutes?: number;
  overtimeHours?: number;
  lateCount?: number;
  overtimeRequests?: {
    id: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    requestedMinutes: number;
    approvedMinutes?: number | null;
    reviewNote?: string | null;
    otCheckIn?: string | null;
    otCheckOut?: string | null;
    plannedStartTime?: string | null;
    plannedEndTime?: string | null;
    reason?: string | null;
  }[];
  lateMinutes?: number;
  isWorkFromHome?: boolean;
  wfhNote?: string;
  totalBreakMinutes?: number;
  totalLunchMinutes?: number;
  shift?: Pick<Shift, "id" | "name" | "startTime" | "endTime" | "overtimeStartTime" | "flexiblePunching"> | null;
  events?: { id: string; type: string; timestamp: string; method?: string | null }[];
  breaks?: BreakRecord[];
  checkInLatitude?: number;
  checkInLongitude?: number;
  checkOutLatitude?: number;
  checkOutLongitude?: number;
  checkInLocation?: string | null;
  checkOutLocation?: string | null;
  employee?: Employee;
  branch?: Branch;
  correctionReason?: string | null;
  correctionStatus?: string | null;
  correctionReviewNote?: string | null;
  holidayName?: string | null;
  holidayType?: "HOLIDAY" | "COMPANY_LEAVE" | null;
}
/** Day-off context and any authorization that permits punching. */
export interface DayOffInfo {
  kind: "PERSONAL_LEAVE" | "WEEK_OFF" | "HOLIDAY" | "COMPANY_LEAVE";
  /** The leave type, weekday, holiday name or company-leave title. */
  title: string;
  reason?: string | null;
  isPaid?: boolean;
  /** Set for approved half-day leave; full-day leave leaves this null. */
  halfDayPeriod?: "MORNING" | "AFTERNOON" | null;
  /** The employee's request to work today, if they made one. */
  workRequest?: {
    id: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    reasonType: string;
    note?: string | null;
    reviewNote?: string | null;
    approvalAfterWork?: boolean;
  } | null;
  /** True when a pre-approval or next-day review request permits today's punch. */
  canPunch: boolean;
}

export interface AttendanceTodayStatus {
  hasCheckedIn: boolean;
  hasCheckedOut: boolean;
  /** No punch-in is allowed because the assigned shift has ended. */
  punchingClosed?: boolean;
  punchingClosedReason?: string | null;
  /** The first-half work window has ended and approved afternoon leave is active. */
  halfDayLeaveActive?: boolean;
  isOnBreak: boolean;
  activePauseType?: "BREAK" | "LUNCH" | "PAUSE" | null;
  activePauseStartedAt?: string | null;
  isWorkFromHome: boolean;
  attendance?: Attendance;
  currentBreak?: BreakRecord;
  shift?: Shift;
  totalBreakMinutes?: number;
  totalLunchMinutes?: number;
  totalPauseMinutes?: number;
  workedMinutesToday?: number;
  dayOff?: DayOffInfo | null;
  approvedShoot?: { id: string; shootName: string; location: string; startTime: string; endTime: string } | null;
  flexiblePunching?: boolean;
  /** The employee's assigned branch, with its coordinates, so the browser can measure the distance. */
  branch?: Branch | null;
  department?: { id: string; name: string } | null;
  locationPolicy?: CheckInLocationPolicy;
}
/** Where the organization lets employees punch in (Policy → "Where can employees punch in?"). */
export interface CheckInLocationPolicy {
  mode: "ANYWHERE" | "OFFICE_ONLY";
  allowWfh: boolean;
  branchName: string | null;
  /** Null when the employee's branch has no location set, so it doesn't restrict punch-in. */
  radiusMeters: number | null;
}

export interface AttendanceCorrection {
  id: string;
  attendanceId: string;
  employeeId: string;
  requestedCheckIn?: string;
  requestedCheckOut?: string;
  requestedBreakMinutes?: number | null;
  requestedLunchMinutes?: number | null;
  reason: string;
  status: RequestStatus;
  reviewNote?: string;
  createdAt: string;
  employee?: Employee;
  attendance?: Attendance;
}

export interface LeaveType {
  id: string;
  name: string;
  code: string;
  daysAllowed: number;
  isPaid?: boolean;
}

export interface LeaveBalance {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  totalDays: number;
  usedDays: number;
  pendingDays?: number;
  remainingDays: number;
  monthlyPaidLeave?: {
    monthlyAllowance: number;
    carryForward: boolean;
    accruedDays: number;
    usedDays: number;
    remainingDays: number;
  } | null;
  leaveType?: LeaveType;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  isHalfDay?: boolean;
  halfDayPeriod?: "MORNING" | "AFTERNOON" | null;
  reason: string;
  status: RequestStatus;
  reviewNote?: string;
  createdAt: string;
  updatedAt?: string;
  employee?: Employee;
  leaveType?: LeaveType;
}

export interface CompOffBalance {
  id: string;
  employeeId: string;
  balanceDays: number;
  earnedDate?: string;
  expiryDate?: string;
}

export interface CompOffRedemption {
  id: string;
  employeeId: string;
  requestedDate: string;
  days: number;
  reason?: string;
  status: RequestStatus;
  createdAt: string;
  employee?: Employee;
}

export interface OvertimeRequest {
  id: string;
  employeeId: string;
  attendanceId?: string | null;
  plannedDate?: string | null;
  date: string;
  hours: number;
  reason?: string;
  status: RequestStatus;
  reviewNote?: string;
  createdAt: string;
  employee?: Employee;
}

export interface SalaryStructure {
  id: string;
  employeeId: string;
  basicSalary: number;
  hra: number;
  conveyance: number;
  medicalAllowance: number;
  specialAllowance: number;
  pfDeduction: number;
  esiDeduction: number;
  taxDeduction: number;
  grossSalary: number;
  netSalary: number;
  dailyPayroll?: any[];
}

export interface Payslip {
  id: string;
  payrollBatchId?: string;
  employeeId: string;
  month: number;
  year: number;
  workingDays?: number;
  presentDays?: number;
  halfDays?: number;
  paidLeaveDays?: number;
  unpaidLeaveDays?: number;
  holidayDays?: number;
  holidayList?: Array<{ date: string; name: string }>;
  companyLeaveDays?: number;
  companyLeaveList?: Array<{ date: string; title: string; isPaid: boolean }>;
  overtimeHours?: number;
  lateCount?: number;
  lateMinutes?: number;
  shortfallMinutes?: number;
  shortHoursDays?: number;
  hoursShortfallDeduction?: number;
  basicSalary: number;
  /** Backend payroll records use baseSalary; basicSalary remains for older clients. */
  baseSalary?: number;
  /** Configured monthly basic before joining-date proration. */
  configuredBaseSalary?: number | null;
  hra: number;
  transport?: number;
  special?: number;
  otherAllowance?: number;
  allowances?: number;
  allowancesTotal?: number;
  overtimePay: number;
  weeklyOffWorkPay?: number;
  travelAllowance?: number;
  travelAllowanceBreakdown?: Array<{ id: string; date: string; location: string; hours: number; amount: number; source?: "LOCATION_REQUEST" | "SHOOT_SETTLEMENT" }>;
  overtimePayOverride?: number;
  overtimeAdjustmentNote?: string | null;
  overtimeAdjustedBy?: string | null;
  overtimeAdjustedAt?: string | null;
  grossSalary: number;
  unpaidLeaveDeduction?: number;
  lopDeduction: number;
  lateDeduction?: number;
  breakDeduction?: number;
  lunchDeduction?: number;
  pauseDeduction?: number;
  permissionDeduction?: number;
  pfDeduction?: number;
  esiDeduction?: number;
  ptDeduction?: number;
  tdsDeduction?: number;
  loanRecovery?: number;
  loanRecoveryDetails?: Array<{
    repaymentId?: string;
    loanId?: string;
    amount: number;
    approvedAmount?: number;
    monthlyRecovery?: number;
    outstanding?: number;
    loanStatus?: string;
    payslipId?: string | null;
  }>;
  reimbursements?: number;
  totalDeductions: number;
  /** Backend payroll records use deductionsTotal; totalDeductions remains for older clients. */
  deductionsTotal?: number;
  netSalary: number;
  status: "DRAFT" | "GENERATED" | "APPROVED" | "PAID" | "DISBURSED" | "PENDING_APPROVAL" | "ON_HOLD" | "REJECTED";
  paidAt?: string;
  createdAt: string;
  employee?: Employee;
}

export interface PayrollBatch {
  id: string;
  month: number;
  year: number;
  totalEmployees: number;
  totalNetPayout: number;
  status: "DRAFT" | "PROCESSED" | "APPROVED" | "DISBURSED";
  payslips?: Payslip[];
  createdAt: string;
}

export interface ExpenseClaim {
  id: string;
  employeeId: string;
  category: "TRAVEL" | "CLIENT_ENTERTAINMENT" | "FUEL" | "INTERNET" | "LEARNING" | "OTHER" | "FOOD" | "ACCOMMODATION" | "SUPPLIES" | "UTILITIES" | "MISCELLANEOUS" | string;
  amount: number;
  currency?: string;
  title?: string;
  receiptUrl?: string;
  description?: string;
  status: "PENDING" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "PAID";
  reviewedBy?: string;
  reviewNote?: string;
  payslipId?: string | null;
  payslip?: { id: string; month?: number; year?: number; status?: string } | null;
  createdAt: string;
  employee?: Employee;
}

export interface OnboardingCandidate {
  id: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
  email: string;
  phone?: string;
  departmentId?: string;
  branchId?: string;
  designation: string;
  offeredSalary: number;
  joiningDate?: string;
  status:
    | "INVITED"
    | "PROFILE_SUBMITTED"
    | "UNDER_HR_REVIEW"
    | "HR_VERIFIED"
    | "ADMIN_APPROVED"
    | "OFFER_GENERATED"
    | "OFFER_SENT"
    | "OFFER_ACCEPTED"
    | "PRE_JOINING"
    | "JOINING_RESCHEDULED"
    | "NO_SHOW"
    | "OFFER_REJECTED"
    | "ACTIVATED"
    | "REJECTED"
    | "APPLIED"
    | "INTERVIEWING"
    | "OFFERED"
    | "ACCEPTED"
    | "ONBOARDED";
  token?: string;
  portalToken?: string;
  proposedSalary?: number;
  proposedGrossMonthly?: number | string | null;
  expectedJoinDate?: string;
  actualJoiningDate?: string;
  joiningConfirmedAt?: string;
  joiningRescheduledFrom?: string;
  joiningRescheduleReason?: string;
  noShowAt?: string;
  noShowReason?: string;
  offerLetterUrl?: string;
  offerExpiresAt?: string;
  documents?: CandidateDocument[];
  department?: Department;
  branch?: Branch;
  organization?: { id: string; name: string; logoUrl?: string | null };
  dateOfBirth?: string;
  gender?: string;
  bloodGroup?: string;
  maritalStatus?: string;
  currentAddress?: string;
  permanentAddress?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  panNumber?: string;
  aadhaarNumber?: string;
  createdAt: string;
}

export interface CandidateDocument {
  id: string;
  candidateId: string;
  documentType: "GOVT_ID" | "TAX_ID" | "DEGREE_CERTIFICATE" | "PREVIOUS_EXPERIENCE" | "BANK_PROOF" | "PHOTO" | "OTHER";
  fileUrl?: string | null;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  verifiedAt?: string;
}

export interface NotificationItem {
  id: string;
  /** The person the notification is about, when it is about one. */
  actor?: { name: string; avatarUrl: string | null };
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  [key: string]: any;
}

export type EmployeeDocumentType =
  | "AADHAAR"
  | "PAN"
  | "PASSPORT"
  | "DRIVING_LICENCE"
  | "EDUCATION_CERTIFICATE"
  | "EXPERIENCE_LETTER"
  | "OFFER_LETTER"
  | "EMPLOYMENT_CONTRACT"
  | "BANK_DOCUMENT"
  | "OTHER"
  | (string & {});

export type DocumentVerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";

export interface EmployeeDocument {
  id: string;
  organizationId: string;
  employeeId: string;
  documentType: EmployeeDocumentType;
  customDocumentType?: string | null;
  title?: string | null;
  fileName: string;
  fileUrl?: string | null;
  fileSize?: number | null;
  mimeType?: string | null;
  status: DocumentVerificationStatus;
  rejectionReason?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  expiryDate?: string | null;
  expiryReminderSent: boolean;
  kpiPoints?: number;
  isExpired?: boolean;
  isExpiringSoon?: boolean;
  daysUntilExpiry?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeDocumentChecklistItem {
  type: EmployeeDocumentType;
  label: string;
  description: string;
  isMandatory: boolean;
  hasExpiry: boolean;
  isUploaded: boolean;
  isVerified: boolean;
  status: "VERIFIED" | "PENDING" | "REJECTED" | "UPLOADED" | "MISSING";
  uploadedCount: number;
  kpiPoints?: number;
  latestDocument?: EmployeeDocument | null;
}

export interface EmployeeDocumentsData {
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName?: string | null;
    name: string;
    email?: string | null;
    department?: string;
    branch?: string;
  };
  summary: {
    totalDocuments: number;
    verifiedCount: number;
    pendingCount: number;
    rejectedCount: number;
    expiredCount: number;
    expiringSoonCount: number;
    completionPercentage: number;
    totalMandatory: number;
    uploadedMandatory: number;
    verifiedMandatory: number;
  };
  checklist: EmployeeDocumentChecklistItem[];
  documents: EmployeeDocument[];
}

export interface PendingEmployeeDocument {
  id: string;
  employeeId: string;
  documentType: EmployeeDocumentType;
  title?: string | null;
  fileName: string;
  mimeType?: string | null;
  createdAt: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName?: string | null;
    name: string;
    department?: { name: string } | null;
    branch?: { id: string; name: string } | null;
  };
}

// ─── Offboarding & Full & Final (F&F) Types ──────────────────────────────────
export type ExitType = "RESIGNATION" | "TERMINATION" | "RETIREMENT" | "MUTUAL_SEPARATION";

export type ExitStatus =
  | "RESIGNED"
  | "UNDER_HR_REVIEW"
  | "NOTICE_PERIOD"
  | "CLEARANCE_IN_PROGRESS"
  | "SETTLEMENT_CALCULATED"
  | "SETTLED"
  | "TERMINATED"
  | "REJECTED"
  | "WITHDRAWN";

export type ClearanceDept =
  | "IT_ASSETS"
  | "REPORTING_MANAGER"
  | "FINANCE_PAYROLL"
  | "HR_OPERATIONS"
  | "ADMIN_FACILITY";

export type ClearanceItemStatus = "PENDING" | "CLEARED" | "RECOVERABLE_DUE" | "WAIVED";

export interface EmployeeClearance {
  id: string;
  organizationId: string;
  exitId: string;
  department: ClearanceDept;
  itemName: string;
  itemDescription?: string | null;
  status: ClearanceItemStatus;
  recoveryAmount: number;
  clearedBy?: string | null;
  clearedAt?: string | null;
  remarks?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExitInterview {
  id: string;
  organizationId: string;
  exitId: string;
  reasonCategory?: string | null;
  feedbackRatings?: {
    managementRating?: number;
    cultureRating?: number;
    payRating?: number;
    workLifeRating?: number;
    [key: string]: any;
  } | null;
  whatWeDidWell?: string | null;
  whatCanWeImprove?: string | null;
  wouldRecommendCompany: boolean;
  conductedBy?: string | null;
  conductedAt?: string | null;
  notes?: string | null;
}

export interface FinalSettlement {
  id: string;
  organizationId: string;
  exitId: string;
  employeeId: string;
  workedDaysInFinalMonth: number;
  finalSalaryPayable: number;
  overtimePay: number;
  leaveEncashmentDays: number;
  leaveEncashmentAmount: number;
  pendingReimbursements: number;
  gratuityOrBonus: number;
  otherEarnings: number;
  lopDays: number;
  lopDeduction: number;
  noticeShortfallDays: number;
  noticeShortfallDeduction: number;
  assetRecoveryAmount: number;
  loanOrAdvanceRecovery: number;
  statutoryDeductions: number;
  otherDeductions: number;
  grossEarnings: number;
  totalDeductions: number;
  netPayable: number;
  status: "DRAFT" | "APPROVED" | "DISBURSED";
  approvedBy?: string | null;
  approvedAt?: string | null;
  disbursedAt?: string | null;
  paymentReference?: string | null;
  remarks?: string | null;
}

export interface EmployeeExit {
  id: string;
  organizationId: string;
  employeeId: string;
  exitType: ExitType;
  status: ExitStatus;
  resignationDate: string;
  preferredLastWorkingDate?: string | null;
  approvedLastWorkingDate?: string | null;
  noticePeriodDays: number;
  isNoticeWaived: boolean;
  waivedNoticeDays: number;
  reason: string;
  employeeComments?: string | null;
  hrNotes?: string | null;
  hrReviewerId?: string | null;
  hrReviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  employee: Employee;
  clearances?: EmployeeClearance[];
  interview?: ExitInterview | null;
  finalSettlement?: FinalSettlement | null;
  metrics?: {
    totalClearances: number;
    clearedCount: number;
    pendingClearances: number;
    clearanceProgress: number;
    hasSettlement: boolean;
    settlementStatus: string;
    netSettlementPayable?: number | null;
    allClearancesApproved?: boolean;
  };
  clearancesByDept?: Record<string, EmployeeClearance[]>;
}

// ─── Asset Management Types ──────────────────────────────────────────────────
export type AssetCategory =
  | "LAPTOP"
  | "DESKTOP"
  | "MONITOR"
  | "MOBILE_PHONE"
  | "TABLET"
  | "HEADPHONES_PERIPHERALS"
  | "SECURITY_TOKEN_KEY"
  | "OFFICE_FURNITURE"
  | "VEHICLE"
  | "OTHER";

export type AssetStatus =
  | "AVAILABLE"
  | "ASSIGNED"
  | "UNDER_MAINTENANCE"
  | "DAMAGED"
  | "RETIRED"
  | "LOST";

export type AssetCondition = "NEW" | "EXCELLENT" | "GOOD" | "FAIR" | "DAMAGED";

export type AssetAssignmentType = "ASSIGNMENT" | "RETURN" | "TRANSFER";

export interface AssetAssignment {
  id: string;
  organizationId: string;
  assetId: string;
  type: AssetAssignmentType;
  employeeId?: string | null;
  fromEmployeeId?: string | null;
  assignedDate: string;
  returnedDate?: string | null;
  conditionOnAssign: AssetCondition;
  conditionOnReturn?: AssetCondition | null;
  assignedBy?: string | null;
  returnedTo?: string | null;
  recoveryCharge?: number | null;
  remarks?: string | null;
  createdAt: string;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName?: string | null;
    department?: { name: string } | null;
  } | null;
  asset?: {
    id: string;
    assetCode: string;
    name: string;
    category: string;
    brand?: string | null;
    modelNumber?: string | null;
    serialNumber?: string | null;
  } | null;
}

export interface AssetMaintenance {
  id: string;
  organizationId: string;
  assetId: string;
  issueDescription: string;
  vendorName?: string | null;
  cost?: number | null;
  startDate: string;
  completedDate?: string | null;
  status: "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Asset {
  id: string;
  organizationId: string;
  submittedById?: string | null;
  assetCode: string;
  name: string;
  category: string;
  brand?: string | null;
  modelNumber?: string | null;
  serialNumber?: string | null;
  purchaseDate?: string | null;
  purchaseCost?: number | null;
  warrantyExpiry?: string | null;
  status: AssetStatus;
  approvalStatus?: "PENDING" | "APPROVED" | "REJECTED" | "CORRECTION_REQUIRED";
  rejectedReason?: string | null;
  ownershipType?: "COMPANY_OWNED" | "EMPLOYEE_OWNED" | "RENTED";
  condition: AssetCondition;
  specifications?: Record<string, any> | null;
  assignedToId?: string | null;
  assignedDate?: string | null;
  assignedCondition?: AssetCondition | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  assignedTo?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName?: string | null;
    avatarUrl?: string | null;
    phone?: string | null;
    department?: { name: string } | null;
    user?: { email: string } | null;
  } | null;
  assignments?: AssetAssignment[];
  maintenances?: AssetMaintenance[];
  _count?: {
    assignments: number;
    maintenances: number;
  };
}

export interface AssetMetrics {
  totalAssets: number;
  assignedCount: number;
  availableCount: number;
  underMaintenanceCount: number;
  damagedCount: number;
  retiredCount: number;
  totalAssetValue: number;
}




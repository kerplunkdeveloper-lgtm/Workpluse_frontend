"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity,
  Award,
  ChevronDown,
  ArrowRight,
  Building2,
  CalendarDays,
  Cake,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  MapPin,
  MessageSquare,
  Receipt,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
  Lock,
  UserPlus,
  BarChart3,
  BellRing,
  Wallet,
  RefreshCw,
  ArrowUpRight,
  Download,
  Loader2,
  Pause,
  Play,
} from "lucide-react";
import { buildMoments, type CelebrationPerson, type Moment } from "@/lib/celebrations";
import {
  downloadMomentCard,
  emptySaved,
  readSavedTemplates,
  type SavedTemplates,
} from "@/lib/celebrationTemplates";
import { useAuth } from "@/context/AuthContext";
import { useAttendance } from "@/context/AttendanceContext";
import {
  attendanceApi,
  leavesApi,
  holidaysApi,
  employeesApi,
  branchesApi,
  departmentsApi,
  offboardingApi,
  policyApi,
} from "@/lib/api";
import UnlockPlanModal from "@/components/auth/UnlockPlanModal";
import CompanyLogo from "@/components/ui/CompanyLogo";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import AnnouncementsCard from "./AnnouncementsCard";
import PunchConfirmDialog, {
  PunchConfirmAction,
} from "@/components/attendance/PunchConfirmDialog";
import PermissionQuickButton from "@/components/attendance/PermissionQuickButton";
import OvertimeQuickActions from "./OvertimeQuickActions";
import {
  formatHm,
  liveWorkedMs,
} from "@/components/attendance/attendanceUtils";
import {
  formatTime,
  formatDurationMinutes,
  unwrapList,
  unwrapItem,
} from "@/lib/utils";

import {
  dashboardCounts,
  rosterStatusFor,
  type KpiStatus,
} from "./dashboardMetrics";
import { RosterPerson, QuickAction } from "./dashboardTypes";
import {
  KPI_META,
  greetingFor,
  timeContextBadge,
  personName,
  isTodayRecord,
  leaveCoversDay,
} from "./dashboardUtils";
import { LiveClock } from "./LiveClock";
import PendingDocumentVerificationCard from "./PendingDocumentVerificationCard";
import SetupChecklist from "@/components/onboarding/SetupChecklist";
import { employeesOnProbation as getEmployeesOnProbation } from "@/lib/probationReview";

const ABSENT_META = {
  label: "Not Punched",
  hint: "Needs attendance action",
  color: "text-slate-700",
  ring: "ring-slate-400 border-slate-300 bg-slate-50",
  bar: "bg-slate-400",
  iconBg: "bg-slate-100 text-slate-600",
  gradient: "from-slate-500/10 via-slate-500/5 to-transparent",
  icon: Users,
} as const;

const formatLeaveDate = (value: unknown) => {
  const date = new Date(String(value || ""));
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const formatLeaveDateRange = (leave: { startDate?: unknown; endDate?: unknown }) => {
  const start = formatLeaveDate(leave.startDate);
  const end = formatLeaveDate(leave.endDate || leave.startDate);
  return start === end ? start : `${start} – ${end}`;
};

// Company and platform administrators own the workspace; they are not
// attendance workforce records. The attendance API applies the same rule,
// so the dashboard roster must apply it before building KPI breakdown lists.
const isAttendanceWorkforceEmployee = (employee: any) =>
  !["COMPANY_ADMIN", "SUPER_ADMIN"].includes(String(employee?.user?.role || "").toUpperCase());

/** Load a complete paginated collection for dashboard breakdowns. */
async function fetchAllPages<T>(
  fetchPage: (page: number, limit: number) => Promise<any>,
  limit = 500,
): Promise<T[]> {
  const first = await fetchPage(1, limit);
  const firstRows = unwrapList<T>(first);
  const totalPages = Math.max(
    1,
    Number(first?.totalPages ?? first?.pagination?.totalPages ?? 1),
  );

  if (totalPages === 1) return firstRows;

  const remaining = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) =>
      fetchPage(index + 2, limit).then((response) => unwrapList<T>(response)),
    ),
  );
  return [firstRows, ...remaining].flat();
}

export default function DashboardOverview() {
  const { user, role, refreshUser } = useAuth();
  const router = useRouter();
  const {
    todayStatus,
    checkIn,
    checkOut,
    startBreak,
    endBreak,
    startLunch,
    endLunch,
    isActionLoading,
    currentLocation,
    locationLabel,
    isWithinGeofence,
  } = useAttendance();

  const [summary, setSummary] = useState<any>(null);
  const [recentAttendance, setRecentAttendance] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [employeeTotal, setEmployeeTotal] = useState(0);
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [activeBreakdownTab, setActiveBreakdownTab] =
    useState<KpiStatus | "ABSENT" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  // Branch filter for the staff list. A chosen branch loads its own complete
  // list from the server instead of filtering a partial organization roster.
  const [branchOptions, setBranchOptions] = useState<
    { id: string; name: string }[]
  >([]);
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [branchRoster, setBranchRoster] = useState<RosterPerson[] | null>(null);
  const [branchRosterLoading, setBranchRosterLoading] = useState(false);
  const [allAttendance, setAllAttendance] = useState<any[]>([]);
  const [allLeaves, setAllLeaves] = useState<any[]>([]);
  const [allEmployees, setAllEmployees] = useState<any[]>([]);
  // Birth month/day + joining date. The employee list omits birth dates for privacy.
  const [celebrationPeople, setCelebrationPeople] = useState<any[]>([]);
  const [orgCounts, setOrgCounts] = useState<{
    branches: number | null;
    departments: number | null;
  }>({ branches: null, departments: null });
  const [currentTime, setCurrentTime] = useState(new Date());
  const [pendingPunch, setPendingPunch] = useState<PunchConfirmAction | null>(
    null,
  );
  const [selectedQuickAction, setSelectedQuickAction] =
    useState<QuickAction | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Server-side "today" the lists were last built for, and a guard so a slow
  // network never stacks overlapping live refreshes.
  const loadedDayRef = useRef<string | null>(null);
  const refreshInFlightRef = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const isPlanLocked = Boolean(
    user?.planLocked || user?.organization?.planLocked,
  );
  const isAdmin = role === "COMPANY_ADMIN" || role === "SUPER_ADMIN";
  const canManage = isAdmin || role === "MANAGER" || role === "HR";
  const canReviewDocuments = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN" || role === "MANAGER" || role === "HR";
  const canPunchForSelf = role !== "COMPANY_ADMIN" && role !== "SUPER_ADMIN";
  const [noticeSummary, setNoticeSummary] = useState<any>(null);
  const [probationMonths, setProbationMonths] = useState(3);
  const [probationActionId, setProbationActionId] = useState<string | null>(null);
  const [employeeHolidays, setEmployeeHolidays] = useState<any[]>([]);
  const [employeeLeaves, setEmployeeLeaves] = useState<any[]>([]);
  const [showIncompleteProfiles, setShowIncompleteProfiles] = useState(false);
  const [missingDocumentData, setMissingDocumentData] = useState<{ summary: any; employees: any[] } | null>(null);
  const [showMissingDocuments, setShowMissingDocuments] = useState(false);
  const [missingDocumentBranchFilter, setMissingDocumentBranchFilter] = useState("ALL");
  const [missingDocumentLoading, setMissingDocumentLoading] = useState(false);

  const fullEmployeeName = (employee: any) =>
    String(employee?.name || [employee?.firstName, employee?.lastName].filter(Boolean).join(" ") || employee?.employeeCode || "Employee").trim();

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    void policyApi.get().then((res) => {
      const policy = unwrapItem<any>(res, ["policy"]) || res?.policy || res?.data?.policy || res?.data || res;
      const value = Number(policy?.probationMonths);
      if (!cancelled && Number.isFinite(value) && value >= 0) setProbationMonths(value);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [canManage]);

  const confirmProbationCompletion = async (employee: any) => {
    if (!employee?.id || probationActionId) return;
    setProbationActionId(employee.id);
    try {
      const response = await employeesApi.update(employee.id, { status: "ACTIVE", employmentType: "FULL_TIME" });
      if (response?.success === false) throw new Error(response?.message || "Could not confirm this employee.");
      setAllEmployees((current) => current.map((row) => row.id === employee.id ? { ...row, ...response?.data, status: "ACTIVE", employmentType: "FULL_TIME" } : row));
      toast.success(`${fullEmployeeName(employee)} confirmed as full-time.`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || "Could not confirm this employee.");
    } finally {
      setProbationActionId(null);
    }
  };

  const loadDashboardData = async (silent = false): Promise<void> => {
    if (silent && !canManage) return;
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const [summaryRes, historyRes] = await Promise.allSettled([
        canManage
          ? attendanceApi.getSummary(undefined, undefined, {
              background: silent,
            })
          : Promise.resolve(null),
        silent
          ? Promise.resolve(null)
          : attendanceApi.getMyAttendance({ limit: 5, page: 1 }),
      ]);
      let todayKey: string | undefined;
      if (summaryRes.status === "fulfilled" && summaryRes.value) {
        const summaryData = unwrapItem(summaryRes.value) || summaryRes.value;
        todayKey =
          typeof summaryData?.date === "string" ? summaryData.date : undefined;
        if (
          silent &&
          todayKey &&
          loadedDayRef.current &&
          todayKey !== loadedDayRef.current
        ) {
          // A new day started while the page stayed open: rebuild every list.
          await loadDashboardData();
          return;
        }
        if (!silent) loadedDayRef.current = todayKey ?? null;
        setSummary(summaryData);
      }
      if (historyRes.status === "fulfilled" && historyRes.value) {
        setRecentAttendance(unwrapList(historyRes.value).slice(0, 5));
      }

      // Only today's rows: without the date the API returns every day ever
      // recorded, newest first, so older days crowd today out of the page.
      const attendanceParams = {
        ...(todayKey ? { date: todayKey } : {}),
      };
      if (silent) {
        const liveRes = await Promise.allSettled([
          fetchAllPages<any>((page, limit) =>
            attendanceApi.getAllAttendance(
              { ...attendanceParams, page, limit },
              { background: true },
            ),
          ),
        ]);
        if (liveRes[0].status === "fulfilled" && liveRes[0].value)
          setAllAttendance(liveRes[0].value);
        return;
      }

      // Do not block first paint on large workforce lists. These hydrate charts,
      // rosters, and people moments after the dashboard is already usable.
      setLoading(false);
      const [
        allAttendanceRes,
        leavesRes,
        employeesRes,
        branchesRes,
        departmentsRes,
        celebrationsRes,
        missingDocumentsRes,
      ] = canManage
        ? await Promise.allSettled([
          fetchAllPages<any>((page, limit) =>
            attendanceApi.getAllAttendance({ ...attendanceParams, page, limit }),
          ),
            // The list endpoint returns the newest 50 of every status; ask for what the dashboard needs.
            Promise.all([
              leavesApi.getAllLeaves({ status: "PENDING", limit: 200 }),
              leavesApi.getAllLeaves({ status: "APPROVED", limit: 200 }),
            ]).then(([pending, approved]) => ({
              data: [...unwrapList(pending), ...unwrapList(approved)],
            })),
            fetchAllPages<any>((page, limit) =>
              employeesApi.list({ page, limit, status: "WORKING" }),
            ),
            branchesApi.list(),
            departmentsApi.list(),
            employeesApi.celebrations(),
            employeesApi.getMissingSummary({ limit: 200 }),
          ])
        : [
            { status: "fulfilled", value: null },
            { status: "fulfilled", value: null },
            { status: "fulfilled", value: null },
            { status: "fulfilled", value: null },
            { status: "fulfilled", value: null },
            { status: "fulfilled", value: null },
            { status: "fulfilled", value: null },
          ];

      if (branchesRes.status === "fulfilled" && branchesRes.value) {
        setBranchOptions(
          unwrapList(branchesRes.value)
            .map((b: any) => ({ id: String(b.id), name: String(b.name) }))
            .sort((a: any, b: any) => a.name.localeCompare(b.name)),
        );
      }
      setOrgCounts((current) => ({
        branches:
          branchesRes.status === "fulfilled"
            ? unwrapList(branchesRes.value).length
            : current.branches,
        departments:
          departmentsRes.status === "fulfilled"
            ? unwrapList(departmentsRes.value).length
            : current.departments,
      }));
      if (allAttendanceRes.status === "fulfilled" && allAttendanceRes.value) {
        setAllAttendance(
          Array.isArray(allAttendanceRes.value)
            ? allAttendanceRes.value
            : unwrapList(allAttendanceRes.value),
        );
      }
      if (leavesRes.status === "fulfilled" && leavesRes.value) {
        setAllLeaves(unwrapList(leavesRes.value));
      }
      if (celebrationsRes.status === "fulfilled" && celebrationsRes.value) {
        setCelebrationPeople(unwrapList(celebrationsRes.value));
      }
      if (employeesRes.status === "fulfilled" && employeesRes.value) {
        const empList = Array.isArray(employeesRes.value)
          ? employeesRes.value
          : unwrapList(employeesRes.value);
        setAllEmployees(empList);
        setEmployeeTotal(
          Number(
            (employeesRes.value as any)?.total ??
              (employeesRes.value as any)?.pagination?.total ??
              empList.length,
          ),
        );
      }
      if (missingDocumentsRes.status === "fulfilled" && missingDocumentsRes.value) {
        const missingData = (missingDocumentsRes.value as any)?.data || missingDocumentsRes.value;
        setMissingDocumentData(missingData);
      }
      if (!canManage) {
        const [holidayRes, leaveRes] = await Promise.allSettled([
          holidaysApi.upcoming({ limit: 4 }),
          leavesApi.getMyLeaves(),
        ]);
        if (holidayRes.status === "fulfilled" && holidayRes.value)
          setEmployeeHolidays(unwrapList(holidayRes.value));
        if (leaveRes.status === "fulfilled" && leaveRes.value)
          setEmployeeLeaves(unwrapList(leaveRes.value));
      }
      if (canManage) {
        try {
          const noticeRes = await offboardingApi.noticeSummary();
          setNoticeSummary(noticeRes?.data || null);
        } catch {
          // The notice-period card is optional; the rest of the dashboard still renders.
        }
      }
    } catch (err: any) {
      console.error("Dashboard data load error:", err);
      setLoadError("Could not load latest live metrics. Please refresh.");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    setMissingDocumentLoading(true);
    void employeesApi.getMissingSummary({ ...(missingDocumentBranchFilter !== "ALL" ? { branchId: missingDocumentBranchFilter } : {}), limit: 200 })
      .then((response) => {
        if (!cancelled) setMissingDocumentData((response as any)?.data || response);
      })
      .catch(() => {
        if (!cancelled) toast.error("Branch document summary could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setMissingDocumentLoading(false);
      });
    return () => { cancelled = true; };
  }, [canManage, missingDocumentBranchFilter]);

  useEffect(() => {
    loadDashboardData();
  }, [canManage]);

  // Keep the "live" numbers live, and fresh for a new day: refresh every minute
  // and whenever the tab becomes visible again after sitting in the background.
  useEffect(() => {
    if (!canManage) return;
    const refresh = () => {
      if (document.visibilityState !== "visible" || refreshInFlightRef.current)
        return;
      refreshInFlightRef.current = true;
      loadDashboardData(true).finally(() => {
        refreshInFlightRef.current = false;
      });
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [canManage]);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    loadDashboardData();
  };

  // The tenant's "today" as reported by the server; the browser's own calendar
  // day is only a fallback until the first summary arrives.
  const localDayKey = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, "0")}-${String(currentTime.getDate()).padStart(2, "0")}`;
  const todayKey =
    typeof summary?.date === "string" ? summary.date : localDayKey;

  // Build live Roster
  const buildRoster = useCallback(
    (employees: any[], attendanceRows: any[]): RosterPerson[] => {
      if (!employees.length) return [];

      const attendanceByEmpId = new Map<string, any>();
      attendanceRows.forEach((att) => {
        if (isTodayRecord(att, todayKey)) {
          attendanceByEmpId.set(att.employeeId, att);
        }
      });

      // A leave that began earlier still covers today, so match the whole range.
      const leaveByEmpId = new Map<string, any>();
      allLeaves.forEach((leave) => {
        if (leave.status === "APPROVED" && leaveCoversDay(leave, todayKey)) {
          leaveByEmpId.set(leave.employeeId, leave);
        }
      });

      return employees.filter(isAttendanceWorkforceEmployee).map((emp) => {
        const att = attendanceByEmpId.get(emp.id);
        const leave = leaveByEmpId.get(emp.id);

        const status = rosterStatusFor(
          att,
          Boolean(leave),
          Boolean(summary?.isHoliday),
        );
        const checkInTime = att?.checkIn ? formatTime(att.checkIn) : undefined;
        const checkOutTime = att?.checkOut
          ? formatTime(att.checkOut)
          : undefined;

        return {
          id: emp.id,
          name: personName(emp),
          avatarUrl: emp.avatarUrl || emp.user?.avatarUrl || null,
          employeeCode: emp.employeeCode || emp.code || "Code pending",
          designation: emp.designation || "Staff",
          department:
            emp.department?.name ||
            (typeof emp.department === "string" ? emp.department : "General"),
          checkInTime,
          checkOutTime,
          breakMinutes: Number(
            att?.breakMinutes ?? att?.totalBreakMinutes ?? 0,
          ),
          lunchMinutes: Number(
            att?.lunchMinutes ?? att?.totalLunchMinutes ?? 0,
          ),
          location: att?.checkInLocation || att?.location || null,
          branchName: emp.branch?.name || undefined,
          status,
        };
      });
    },
    [allLeaves, todayKey, summary?.isHoliday],
  );

  const roster: RosterPerson[] = useMemo(
    () => buildRoster(allEmployees, allAttendance),
    [buildRoster, allEmployees, allAttendance],
  );

  // Choosing a branch loads everyone assigned to it and today's attendance for them.
  useEffect(() => {
    if (branchFilter === "ALL" || !canManage || !activeBreakdownTab) {
      setBranchRoster(null);
      return;
    }
    let cancelled = false;
    setBranchRosterLoading(true);
    Promise.all([
      fetchAllPages<any>((page, limit) =>
        employeesApi.list({
          page,
          limit,
          status: "WORKING",
          branchId: branchFilter,
        }),
      ),
      fetchAllPages<any>((page, limit) =>
        attendanceApi.getAllAttendance({
          page,
          limit,
          employeeBranchId: branchFilter,
          ...(todayKey ? { date: todayKey } : {}),
        }),
      ),
    ])
      .then(([empRes, attRes]) => {
        if (!cancelled)
          setBranchRoster(buildRoster(
            Array.isArray(empRes) ? empRes : unwrapList(empRes),
            Array.isArray(attRes) ? attRes : unwrapList(attRes),
          ));
      })
      .catch(() => {
        if (!cancelled) {
          setBranchRoster([]);
          toast.error("Could not load that branch. Please try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setBranchRosterLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [branchFilter, canManage, activeBreakdownTab, todayKey, buildRoster]);

  const counts = dashboardCounts(
    summary,
    roster,
    employeeTotal || allEmployees.length,
  );
  const totalEmployees = counts.total;
  const presentCount = counts.present;
  const officePresentCount = counts.officePresent;
  const wfhCount = counts.wfh;
  const leaveCount = counts.onLeave;
  const lateCount = counts.late;
  const pendingLeaves = allLeaves.filter(
    (leave) => leave.status === "PENDING",
  ).length;
  const todayLocalKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const employeesOnProbation = getEmployeesOnProbation(allEmployees, probationMonths);
  const employeesOnLeaveToday = useMemo(() => {
    const seen = new Set<string>();
    return (allLeaves
      .filter(
        (leave) =>
          leave.status === "APPROVED" && leaveCoversDay(leave, todayKey),
      )
      .map((leave) => {
        if (seen.has(String(leave.employeeId))) return null;
        seen.add(String(leave.employeeId));
        const employee =
          allEmployees.find((item) => item.id === leave.employeeId) ||
          leave.employee;
        return { leave, employee };
      })
      .filter(Boolean) as Array<{ leave: any; employee: any }>);
  }, [allLeaves, allEmployees, todayKey]);

  const leavePortionLabel = (leave: any) => {
    if (leave?.halfDayPeriod === "MORNING") return "First half";
    if (leave?.halfDayPeriod === "AFTERNOON") return "Second half";
    if (Number(leave?.totalDays) === 0.5) return "Half day";
    return "Full day";
  };

  const pct = (count: number) =>
    totalEmployees > 0 ? ((count / totalEmployees) * 100).toFixed(1) : "0.0";
  const presentPercentage = pct(presentCount);
  const wfhPercentage = pct(wfhCount);
  const leavePercentage = pct(leaveCount);
  const latePercentage = pct(lateCount);

  const completionPercent = counts.turnoutPercent;
  const completedCount = presentCount + lateCount;
  const inProgressCount = wfhCount;
  const notStartedCount = counts.notStarted;

  const displayName =
    user?.employee?.firstName || user?.email?.split("@")[0] || "User";
  const employeeUpcomingHolidays = employeeHolidays
    .filter(
      (holiday) =>
        holiday?.date &&
        new Date(holiday.date).getTime() >= new Date().setHours(0, 0, 0, 0),
    )
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .slice(0, 3);
  const employeeLeaveUpdates = employeeLeaves
    .slice()
    .sort(
      (a, b) =>
        new Date(b.createdAt || b.startDate || 0).getTime() -
        new Date(a.createdAt || a.startDate || 0).getTime(),
    )
    .slice(0, 3);
  const formattedDate = currentTime.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const totalBranches =
    orgCounts.branches ?? ((user?.organization as any)?.branches?.length || 1);
  const uniqueDepartments = useMemo(() => {
    const names = new Set<string>();
    allEmployees.forEach((employee: any) => {
      if (employee.department?.name) names.add(employee.department.name);
      else if (typeof employee.department === "string")
        names.add(employee.department);
    });
    return names.size || 1;
  }, [allEmployees]);


  const genderAnalytics = useMemo(() => {
    const counts = { male: 0, female: 0, unspecified: 0 };
    allEmployees.forEach((employee: any) => {
      const gender = String(employee.gender || employee.profile?.gender || "")
        .trim()
        .toLowerCase();
      if (gender === "male" || gender === "m") counts.male += 1;
      else if (gender === "female" || gender === "f") counts.female += 1;
      else counts.unspecified += 1;
    });
    const total = counts.male + counts.female + counts.unspecified;
    return {
      ...counts,
      total,
      malePercent: total ? Math.round((counts.male / total) * 100) : 0,
      femalePercent: total ? Math.round((counts.female / total) * 100) : 0,
      unspecifiedPercent: total
        ? Math.round((counts.unspecified / total) * 100)
        : 0,
    };
  }, [allEmployees]);

  const incompleteProfiles = useMemo(() => {
    const fields = [
      ["gender", "Gender"],
      ["bloodGroup", "Blood group"],
      ["maritalStatus", "Marital status"],
    ] as const;
    return allEmployees.map((employee: any) => {
      const missing = fields.filter(([key]) => !String(employee[key] || employee.profile?.[key] || "").trim()).map(([, label]) => label);
      return { employee, missing };
    }).filter((item) => item.missing.length > 0);
  }, [allEmployees]);

  const hasCheckedInToday = Boolean(
    todayStatus?.hasCheckedIn || todayStatus?.attendance?.checkIn,
  );
  const hasCheckedOutToday = Boolean(
    todayStatus?.hasCheckedOut || todayStatus?.attendance?.checkOut,
  );
  const isFlexibleShift = Boolean(todayStatus?.flexiblePunching || todayStatus?.shift?.flexiblePunching);
  const activePauseType = todayStatus?.activePauseType || null;
  const isOnBreak = Boolean(todayStatus?.isOnBreak);
  // Older/status responses may omit activePauseType for a regular break;
  // treat an untyped active pause as a break so the user can still end it.
  const isBreakActive = isOnBreak && activePauseType !== "LUNCH";
  const isLunchActive = isOnBreak && activePauseType === "LUNCH";
  const isCheckedIn = hasCheckedInToday && !hasCheckedOutToday;
  const todayCheckInTime = todayStatus?.attendance?.checkIn
    ? formatTime(todayStatus.attendance.checkIn)
    : null;
  const todayCheckOutTime = todayStatus?.attendance?.checkOut
    ? formatTime(todayStatus.attendance.checkOut)
    : null;
  const todayWorkingMinutes =
    (todayStatus?.attendance as any)?.workingMinutes ??
    todayStatus?.attendance?.workMinutes;
  // Worked minutes are only stored at punch-out, so while the shift runs the
  // figure is derived live from the punch-in time (minus breaks).
  const todayShiftHours = isCheckedIn
    ? formatHm(
        liveWorkedMs(
          todayStatus?.attendance,
          Boolean(todayStatus?.isOnBreak),
          currentTime.getTime(),
        ) / 60000,
      )
    : todayWorkingMinutes !== null && todayWorkingMinutes !== undefined
      ? formatDurationMinutes(Number(todayWorkingMinutes))
      : "0m";

  const filteredRoster = useMemo(() => {
    if (!activeBreakdownTab) return [];
    const q = searchQuery.trim().toLowerCase();
    const source = branchFilter === "ALL" ? roster : branchRoster || [];
    return source.filter((person) => {
      const matchesTab = activeBreakdownTab === "PRESENT"
        ? person.status === "PRESENT" || person.status === "LATE"
        : person.status === activeBreakdownTab;
      if (!matchesTab) return false;
      if (!q) return true;
      return (
        person.name.toLowerCase().includes(q) ||
        person.department.toLowerCase().includes(q) ||
        (person.employeeCode || "").toLowerCase().includes(q)
      );
    });
  }, [activeBreakdownTab, roster, branchRoster, branchFilter, searchQuery]);

  const hourlyData = useMemo(() => {
    // Two-hour windows (6-8am ... 8-10pm). Earlier and later punches fall into the first and last window.
    const buckets = [
      { time: "6-8am", hour: 6, count: 0 },
      { time: "8-10am", hour: 8, count: 0 },
      { time: "10am–12pm", hour: 10, count: 0 },
      { time: "12–2pm", hour: 12, count: 0 },
      { time: "2–4pm", hour: 14, count: 0 },
      { time: "4–6pm", hour: 16, count: 0 },
      { time: "6–8pm", hour: 18, count: 0 },
      { time: "8–10pm", hour: 20, count: 0 },
    ];
    const addClockIns = (hour: number, count: number) => {
      const index = Math.min(
        buckets.length - 1,
        Math.max(0, Math.floor((hour - 6) / 2)),
      );
      buckets[index].count += count;
    };
    // The server counts today's clock-ins by the tenant's local hour. Rows are
    // only a fallback for a backend that predates that field, and are limited to today.
    // Never use the browser/server UTC hour directly: a 09:00 IST punch is
    // stored as 03:30Z and would otherwise appear in the 6–8am bucket.
    const timezone = summary?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
    const hourInTimezone = (value: string) => {
      try {
        return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: timezone }).format(new Date(value))) % 24;
      } catch {
        return new Date(value).getHours();
      }
    };
    const serverHourly: unknown = summary?.hourlyCheckIns;
    if (Array.isArray(serverHourly) && serverHourly.length === 24) {
      serverHourly.forEach((count, hour) => {
        if (Number(count) > 0) addClockIns(hour, Number(count));
      });
    } else {
      allAttendance.forEach((att) => {
        if (att.checkIn && isTodayRecord(att, todayKey))
          addClockIns(hourInTimezone(att.checkIn), 1);
      });
    }
    const maxCount = Math.max(...buckets.map((b) => b.count), 0);
    return buckets.map((b) => ({
      ...b,
      peak: maxCount > 0 && b.count === maxCount,
    }));
  }, [summary, allAttendance, todayKey]);
  // Sum of the bars, so the headline number always matches the chart under it.
  const clockInsToday = hourlyData.reduce(
    (sum, bucket) => sum + bucket.count,
    0,
  );

  const absentCount = counts.notStarted;
  const kpis = canManage
    ? [
        {
          key: "PRESENT" as const,
          count: officePresentCount,
          percent: pct(officePresentCount),
        },
        { key: "REMOTE" as const, count: wfhCount, percent: wfhPercentage },
        {
          key: "ON_LEAVE" as const,
          count: leaveCount,
          percent: leavePercentage,
        },
        { key: "LATE" as const, count: lateCount, percent: latePercentage },
        { key: "ABSENT" as const, count: absentCount, percent: pct(absentCount) },
      ]
    : [];

  const chartTotal = Math.max(
    1,
    presentCount + wfhCount + leaveCount + lateCount + absentCount,
  );
  const pieStops = (() => {
    const colors = [
      "#10b981",
      "#8b5cf6",
      "#38bdf8",
      "#f59e0b",
      "var(--color-slate-300)",
    ];
    const values = [presentCount, wfhCount, leaveCount, lateCount, absentCount];
    let cursor = 0;
    return values
      .map((value, index) => {
        const start = cursor;
        cursor += (value / chartTotal) * 360;
        return `${colors[index]} ${start}deg ${cursor}deg`;
      })
      .join(", ");
  })();

  const peakWindow = hourlyData.find((item) => item.peak);

  // Same rules as the Celebrations page (lib/celebrations): one place decides who has a moment.
  const peopleMoments = useMemo(
    () =>
      buildMoments(celebrationPeople as CelebrationPerson[], currentTime).map((moment) => ({
        ...moment,
        type: moment.kind,
        month: moment.date.toLocaleDateString("en-IN", { month: "long" }),
        day: moment.date.getDate(),
      })),
    [celebrationPeople, currentTime],
  );

  // Default card templates are set on the Celebrations page and reused here.
  const orgIdForCards = String(user?.organization?.id || user?.organizationId || "org");
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplates>(emptySaved);
  const [cardBusyId, setCardBusyId] = useState<string | null>(null);
  useEffect(() => {
    // localStorage is browser-only, so it is read after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSavedTemplates(readSavedTemplates(orgIdForCards));
  }, [orgIdForCards]);

  const downloadMomentCardFor = async (moment: Moment) => {
    setCardBusyId(moment.id);
    try {
      const { skippedRemote } = await downloadMomentCard(
        moment,
        { companyName: user?.organization?.name || "Your company", logoUrl: user?.organization?.logoUrl || null },
        savedTemplates,
      );
      if (skippedRemote) toast.warning("Card saved without the photo/logo: their image host blocks downloads.");
      else toast.success(`${moment.name}'s card downloaded`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the card.");
    } finally {
      setCardBusyId(null);
    }
  };

  const momentMonths = useMemo(
    () => Array.from(new Set(peopleMoments.map((moment) => moment.month))),
    [peopleMoments],
  );
  const nextPeopleMoments = peopleMoments.slice(0, 6);
  const canSeePeopleNotifications =
    role === "SUPER_ADMIN" || role === "COMPANY_ADMIN" || role === "MANAGER" || role === "HR";
  const tomorrowBirthdays = peopleMoments.filter((moment) => {
    if (moment.type !== "Birthday") return false;
    const today = new Date(
      currentTime.getFullYear(),
      currentTime.getMonth(),
      currentTime.getDate(),
    );
    const daysUntil = Math.round(
      (moment.date.getTime() - today.getTime()) / 86400000,
    );
    return daysUntil === 1;
  });

  const quickActions: QuickAction[] = [
    {
      href: "/attendance",
      label: "Attendance",
      hint: "Punch history",
      icon: Clock,
      tone: "bg-indigo-50 text-indigo-600 border border-indigo-100",
      details: [
        "View daily punch-in and punch-out records",
        "Review work hours and attendance history",
        "Track location and work-from-home punches",
      ],
    },
    {
      href: "/leaves",
      label: "Leaves",
      hint: pendingLeaves ? `${pendingLeaves} pending` : "Apply or review",
      icon: CalendarDays,
      tone: "bg-emerald-50 text-emerald-600 border border-emerald-100",
      details: [
        "Apply for planned or emergency leave",
        "See leave balances and approval status",
        "Review the team leave calendar",
      ],
    },
    {
      href: "/payroll",
      label: "Payroll",
      hint: "Payslips",
      icon: Receipt,
      tone: "bg-sky-50 text-sky-600 border border-sky-100",
      details: [
        "View monthly salary and payslip records",
        "Review earnings, deductions, and net pay",
        "Download available payslips in PDF",
      ],
    },
    {
      href: "/expenses",
      label: "Expenses",
      hint: "Claims",
      icon: FileText,
      tone: "bg-amber-50 text-amber-600 border border-amber-100",
      details: [
        "Submit reimbursement claims with receipts",
        "Track pending, approved, and rejected claims",
        "Review expense history and payment status",
      ],
    },
    {
      href: "/chat",
      label: "Team Chat",
      hint: "Channels & DMs",
      icon: MessageSquare,
      tone: "bg-violet-50 text-violet-600 border border-violet-100",
      details: [
        "Direct messages with colleagues",
        "Dedicated department channels",
        "Live team notifications",
      ],
    },
    {
      href: "/overtime",
      label: "Overtime",
      hint: "Extra hours",
      icon: Layers,
      tone: "bg-rose-50 text-rose-600 border border-rose-100",
      details: [
        "Record extra working hours",
        "Submit overtime for approval",
        "Track approved overtime and comp-off balances",
      ],
    },
    ...(canManage
      ? [
          {
            href: "/approvals",
            label: "Approvals",
            hint: pendingLeaves ? `${pendingLeaves} waiting` : "HR inbox",
            icon: ShieldCheck,
            tone: "bg-teal-50 text-teal-700 border border-teal-100",
            details: [
              "Review pending leave and expense requests",
              "Approve, reject, or request corrections",
              "Keep an audited record of manager decisions",
            ],
          },
          {
            href: "/employees",
            label: "People Directory",
            hint: `${totalEmployees} staff`,
            icon: Users,
            tone: "bg-blue-50 text-blue-600 border border-blue-100",
            details: [
              "Full employee directory with search & filters",
              "Bulk import staff via Excel / CSV",
              "Manage roles, departments, shifts, and branches",
            ],
          },
          {
            href: "/reports",
            label: "Reports",
            hint: "PDF & CSV",
            icon: BarChart3,
            tone: "bg-slate-100 text-slate-800 border border-slate-200",
            details: [
              "Review attendance and workforce summaries",
              "Filter records by employee, branch, or date",
              "Export monthly muster rolls and daily attendance",
            ],
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            href: "/onboarding",
            label: "Onboarding",
            hint: "New joiners",
            icon: UserPlus,
            tone: "bg-fuchsia-50 text-fuchsia-600 border border-fuchsia-100",
            details: [
              "Track new-hire onboarding progress",
              "Collect joining documents and credentials",
              "Monitor offer, review, and account activation stages",
            ],
          },
        ]
      : []),
    {
      href: "/loans",
      label: "Salary Loans",
      hint: "EMI Advances",
      icon: Wallet,
      tone: "bg-lime-50 text-lime-700 border border-lime-100",
      details: [
        "Submit salary advance requests",
        "Track repayment schedules and EMI deductions",
        "Review approval status and balances",
      ],
    },
  ];

  const timeBadge = timeContextBadge(currentTime);
  const hourlyMax = Math.max(...hourlyData.map((entry) => entry.count), 1);
  const chartPoints = hourlyData.map((item, index) => ({
    ...item,
    x: 46 + (index / Math.max(hourlyData.length - 1, 1)) * 520,
    y: 142 - (item.count / hourlyMax) * 108,
  }));
  const chartPolyline = chartPoints.map((point) => `${point.x},${point.y}`).join(" ");
  const chartArea = `${chartPoints[0]?.x || 46},142 ${chartPolyline} ${chartPoints.at(-1)?.x || 566},142`;

  if (loading) {
    return (
      <div className="space-y-6 max-w-[1440px] mx-auto animate-pulse">
        <div className="h-56 rounded-3xl bg-slate-200/80" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-3xl bg-slate-200/80" />
          ))}
        </div>
        <div className="h-96 rounded-3xl bg-slate-200/80" />
      </div>
    );
  }

  return (
    <div className="wp-dashboard-v2 space-y-7 max-w-[1480px] mx-auto pb-8">
      {/* Load error banner if any */}
      {loadError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between">
          <span>{loadError}</span>
          <button
            onClick={handleManualRefresh}
            className="underline font-semibold hover:text-rose-900"
          >
            Retry
          </button>
        </div>
      )}

      {/* Plan lock warning */}
      {isPlanLocked && (
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white shadow-xl shadow-orange-500/15 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-sm">
                Enterprise Workspace Requires Plan Unlock
              </p>
              <p className="text-xs text-white/90">
                Enter your subscription unlock code to activate payroll,
                multi-branch geofencing, and muster roll PDF exports.
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowUnlockModal(true)}
            className="px-4 py-2.5 text-sm font-semibold rounded-2xl bg-white text-orange-700 shadow-md hover:bg-orange-50 transition"
          >
            Enter Unlock Code
          </button>
        </div>
      )}

      <section className="wp-dashboard-hero relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white p-6 sm:p-9 shadow-2xl border border-slate-800">
        {/* Subtle decorative background glow patterns */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-20 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 grid gap-6 xl:grid-cols-[1fr_330px] items-center">
          {/* Left Column: Greeting, Time, Workspace Statistics */}
          <div className="space-y-5 min-w-0">
            {/* Top pill bar */}
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-slate-200 text-xs font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live workspace
              </span>

              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${timeBadge.color}`}
              >
                <span>{timeBadge.icon}</span>
                {timeBadge.text}
              </span>

              <span className="hidden sm:inline text-slate-500">•</span>
              <span className="text-slate-400 text-xs">{formattedDate}</span>
              <span className="font-semibold tabular-nums text-indigo-200 bg-white/[0.06] px-2.5 py-0.5 rounded-lg ring-1 ring-white/10 text-xs">
                <LiveClock />
              </span>

              <button
                type="button"
                onClick={handleManualRefresh}
                title="Refresh metrics"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition ml-auto"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-indigo-400" : ""}`}
                />
              </button>
            </div>

            {/* Title & Organization Subtitle */}
            <div>
              <h1 className="text-[26px] sm:text-[32px] font-semibold tracking-[-0.035em] text-white flex items-center gap-3">
                {greetingFor(currentTime)}, {displayName}
              </h1>

              <p className="text-xs sm:text-sm text-slate-300 mt-2 max-w-2xl leading-relaxed">
                Workforce operations, real-time presence, and team payroll —
                active for
              </p>

              <div className="mt-2">
                <span className="inline-flex items-center gap-2 rounded-full bg-white/10 py-1 pl-1 pr-3 ring-1 ring-white/15 text-white font-semibold text-sm">
                  <CompanyLogo
                    name={user?.organization?.name || "Workspace"}
                    logoUrl={user?.organization?.logoUrl}
                    size="xs"
                    className="!rounded-full"
                  />
                  <span>{user?.organization?.name || "Your Workspace"}</span>
                </span>
              </div>
            </div>
            {/* Metric Snapshot Chips */}
            <div
              className={`grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 ${canManage ? "" : "hidden"}`}
            >
              {[
                {
                  icon: Users,
                  value: totalEmployees,
                  label: "Total Employees",
                  color: "text-indigo-400",
                },
                {
                  icon: Building2,
                  value: totalBranches,
                  label: "Branches",
                  color: "text-emerald-400",
                },
                {
                  icon: Layers,
                  value: orgCounts.departments ?? uniqueDepartments,
                  label: "Departments",
                  color: "text-amber-400",
                },
                {
                  icon: Activity,
                  value: `${completionPercent}%`,
                  label: "Turnout Today",
                  color: "text-sky-400",
                },
              ].map((chip) => (
                <div
                  key={chip.label}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.07] backdrop-blur-md border border-white/10 hover:bg-white/[0.12] transition"
                >
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    <chip.icon className={`w-4 h-4 ${chip.color}`} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-base sm:text-lg font-semibold tabular-nums tracking-[-0.02em] text-white leading-tight">
                      {chip.value}
                    </p>
                    <p className="text-xs text-slate-400 font-medium truncate">
                      {chip.label}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: personal punch widget for employees, team controls for admins */}
          {canPunchForSelf ? (
            <div className="rounded-3xl bg-white/10 backdrop-blur-xl border border-white/15 p-5 sm:p-6 space-y-4 shadow-xl">
              <div className="flex min-w-0 items-center justify-between gap-3 text-xs">
                <span className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold text-slate-200">
                  <MapPin
                    className={`w-4 h-4 ${isWithinGeofence ? "text-emerald-400" : "text-amber-400"}`}
                  />
                  <span className="min-w-0 truncate">
                    {(() => {
                      const rawLoc = todayStatus?.attendance?.checkInLocation;
                      const cleanLoc =
                        rawLoc && !/^ward\s+\d+/i.test(rawLoc) ? rawLoc : null;
                      if (isCheckedIn || hasCheckedOutToday) {
                        return (
                          cleanLoc ||
                          user?.employee?.branch?.name ||
                          "Punched in"
                        );
                      }
                      return user?.employee?.branch?.name
                        ? `${user.employee.branch.name}${isWithinGeofence ? " (In office zone)" : ""}`
                        : isWithinGeofence
                          ? "Office zone verified"
                          : "Anywhere Punch";
                    })()}
                  </span>
                </span>

                <span
                  className={`flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold leading-none ${
                    isCheckedIn
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : hasCheckedOutToday
                        ? "bg-slate-500/20 text-slate-300 border border-slate-500/40"
                        : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  }`}
                >
                  {isCheckedIn
                    ? "On shift"
                    : hasCheckedOutToday
                      ? "Shift ended"
                      : "Not in"}
                </span>
              </div>

              {/* Active shift hours tracker */}
              <dl className="grid grid-cols-3 divide-x divide-white/10 rounded-2xl bg-black/20 ring-1 ring-white/10">
                <div className="min-w-0 px-2.5 py-3">
                  <dt className="whitespace-nowrap text-[11px] font-medium text-slate-400">
                    Worked
                  </dt>
                  <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums text-white">
                    {todayShiftHours}
                  </dd>
                </div>
                <div className="min-w-0 px-2.5 py-3">
                  <dt className="whitespace-nowrap text-[11px] font-medium text-slate-400">
                    Punched in
                  </dt>
                  <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums text-white">
                    {todayCheckInTime || "—"}
                  </dd>
                </div>
                <div className="min-w-0 px-2.5 py-3">
                  <dt className="whitespace-nowrap text-[11px] font-medium text-slate-400">
                    Punched out
                  </dt>
                  <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums text-white">
                    {todayCheckOutTime || "—"}
                  </dd>
                </div>
              </dl>

              {/* Primary Action Button */}
              {!isCheckedIn ? (
                <button
                  type="button"
                  onClick={() => setPendingPunch("CHECK_IN")}
                  disabled={isActionLoading || hasCheckedOutToday}
                  className="w-full rounded-2xl bg-gradient-to-r from-indigo-500 to-indigo-600 py-3.5 text-white shadow-lg shadow-indigo-600/30 transition hover:from-indigo-400 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="flex items-center justify-center gap-2 text-sm font-semibold">
                    <Clock className="h-4 w-4" />
                    {hasCheckedOutToday ? "Shift completed" : todayStatus?.approvedShoot ? "Punch in · Shoot" : "Punch in"}
                  </span>
                  {!hasCheckedOutToday && todayStatus?.approvedShoot && (
                    <span className="mt-1 block text-xs font-medium text-indigo-100">
                      {todayStatus.approvedShoot.shootName} · {formatTime(todayStatus.approvedShoot.startTime)} – {formatTime(todayStatus.approvedShoot.endTime)}
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPendingPunch("CHECK_OUT")}
                  disabled={isActionLoading}
                  className="w-full rounded-2xl bg-gradient-to-r from-rose-500 to-rose-600 py-3.5 text-white shadow-lg shadow-rose-600/30 transition hover:from-rose-400 hover:to-rose-500 disabled:opacity-50"
                >
                  <span className="flex items-center justify-center gap-2 text-sm font-semibold">
                    <Clock className="h-4 w-4" />
                    {todayStatus?.approvedShoot ? "Punch out · Shoot" : "Punch out"}
                  </span>
                  {todayStatus?.approvedShoot && (
                    <span className="mt-1 block text-xs font-medium text-rose-100">
                      {todayStatus.approvedShoot.shootName} · {formatTime(todayStatus.approvedShoot.startTime)} – {formatTime(todayStatus.approvedShoot.endTime)}
                    </span>
                  )}
                </button>
              )}

              {isCheckedIn && isFlexibleShift && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void (isBreakActive ? endBreak() : startBreak())}
                    disabled={isActionLoading}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-sm font-semibold text-slate-100 ring-1 ring-white/15 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={isBreakActive ? "End break" : "Start break"}
                  >
                    {isBreakActive ? <Play className="h-4 w-4 text-emerald-300" /> : <Pause className="h-4 w-4 text-amber-300" />}
                    {isBreakActive ? "End break" : "Start break"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void (isLunchActive ? endLunch() : startLunch())}
                    disabled={isActionLoading || (isOnBreak && !isLunchActive)}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-sm font-semibold text-slate-100 ring-1 ring-white/15 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={isLunchActive ? "End lunch" : "Start lunch"}
                  >
                    <span aria-hidden="true">🍽️</span> {isLunchActive ? "End lunch" : "Start lunch"}
                  </button>
                </div>
              )}

              {isCheckedIn && !isFlexibleShift && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void (isBreakActive ? endBreak() : startBreak())}
                    disabled={isActionLoading || (isOnBreak && !isBreakActive)}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-sm font-semibold text-slate-100 ring-1 ring-white/15 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={isBreakActive ? "End break" : "Start break"}
                  >
                    <span aria-hidden="true">☕</span> {isBreakActive ? "End break" : "Start break"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void (isLunchActive ? endLunch() : startLunch())}
                    disabled={isActionLoading || (isOnBreak && !isLunchActive)}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-sm font-semibold text-slate-100 ring-1 ring-white/15 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={isLunchActive ? "End lunch" : "Start lunch"}
                  >
                    <span aria-hidden="true">🍽️</span> {isLunchActive ? "End lunch" : "Start lunch"}
                  </button>
                </div>
              )}

              {/* Overtime: start / end / request once the shift is closed */}
              <OvertimeQuickActions />

              {/* Quick Staff Fast-Links: equal size, same height as the action buttons */}
              <div className="grid grid-cols-1 gap-2 pt-1 min-[380px]:grid-cols-2">
                <Link
                  href="/leaves"
                  className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/10 px-3 py-3 text-sm font-semibold text-slate-100 transition hover:bg-white/15"
                >
                  <CalendarDays className="h-4 w-4 shrink-0 text-indigo-300" aria-hidden="true" />
                  <span className="truncate">Apply leave</span>
                  {pendingLeaves > 0 && (
                    <span
                      className="shrink-0 rounded-full bg-amber-400/20 px-1.5 text-[11px] font-bold leading-5 text-amber-200"
                      aria-label={`${pendingLeaves} pending`}
                    >
                      {pendingLeaves}
                    </span>
                  )}
                </Link>
                <Link
                  href="/payroll"
                  className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/10 px-3 py-3 text-sm font-semibold text-slate-100 transition hover:bg-white/15"
                >
                  <Receipt className="h-4 w-4 shrink-0 text-indigo-300" aria-hidden="true" />
                  <span className="truncate">My payslips</span>
                </Link>
                {/* Today's approved permission, only while there is one */}
                <PermissionQuickButton className="min-[380px]:col-span-2" />
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-white/10 backdrop-blur-xl border border-white/15 p-5 sm:p-6 shadow-xl">
              <div className="flex items-center gap-3">
                {/* <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-300/30">
                  <Users className="h-5 w-5" />
                </span> */}
                {/* <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">
                    Admin workspace
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-white">
                    Manage your workforce
                  </h2>
                </div> */}
              </div>
              <div className="mt-5 grid grid-cols-3 divide-x divide-white/10 rounded-2xl bg-black/20 ring-1 ring-white/10">
                <div className="px-2 py-3 text-center">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Working
                  </p>
                  <p className="mt-1 text-lg font-semibold text-white">
                    {presentCount + wfhCount}
                  </p>
                </div>
                <div className="px-2 py-3 text-center">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    On leave
                  </p>
                  <p className="mt-1 text-lg font-semibold text-sky-300">
                    {leaveCount}
                  </p>
                </div>
                <div className="px-2 py-3 text-center">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Pending
                  </p>
                  <p className="mt-1 text-lg font-semibold text-amber-300">
                    {pendingLeaves}
                  </p>
                </div>
              </div>
              <div className="mt-4 min-w-0">
                <div className="sticky top-0 z-10 mb-2 flex min-h-9 items-center justify-between gap-3 rounded-xl bg-slate-950/75 px-1.5 backdrop-blur-md">
                  <p className="min-w-0 truncate text-xs font-semibold text-slate-200">
                    Employees on leave today
                  </p>
                  <Link
                    href="/leaves"
                    className="inline-flex min-h-8 shrink-0 items-center rounded-lg bg-indigo-500/20 px-2.5 text-[11px] font-semibold text-indigo-100 ring-1 ring-indigo-300/25 transition hover:bg-indigo-500/35 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300"
                  >
                    View all <span aria-hidden="true" className="ml-1">→</span>
                  </Link>
                </div>
                {employeesOnLeaveToday.length ? (
                  <div className="max-h-[13.5rem] space-y-2 overflow-y-auto overscroll-contain pr-1 [scrollbar-color:rgba(165,180,252,.45)_transparent] [scrollbar-width:thin]">
                    {employeesOnLeaveToday.map(({ leave, employee }) => (
                      <div
                        key={leave.id}
                        className="flex min-h-[62px] items-center justify-between gap-3 rounded-xl bg-white/[0.07] px-3 py-2 ring-1 ring-white/10"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {personName(employee)}
                          </p>
                          <p className="truncate text-[10px] text-slate-400">
                            {employee?.branch?.name || "No branch"} ·{" "}
                            {employee?.user?.role ||
                              employee?.role ||
                              "EMPLOYEE"}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="max-w-[112px] truncate text-[10px] font-semibold text-sky-200">
                            {leave.leaveType?.name || "Leave"}
                          </p>
                          <span className="mt-1 inline-flex rounded-full bg-sky-400/15 px-2 py-0.5 text-[9px] font-bold text-sky-100 ring-1 ring-sky-300/20">
                            {leavePortionLabel(leave)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl bg-white/[0.06] px-3 py-3 text-xs text-slate-400">
                    No approved employee leave today.
                  </p>
                )}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Link
                  href="/employees"
                  className="rounded-xl bg-indigo-500 px-3 py-2.5 text-center text-xs font-semibold text-white transition hover:bg-indigo-400"
                >
                  Manage employees
                </Link>
                <Link
                  href="/attendance"
                  className="rounded-xl bg-white/10 px-3 py-2.5 text-center text-xs font-semibold text-white ring-1 ring-white/10 transition hover:bg-white/15"
                >
                  Team attendance
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {isAdmin && (
        <SetupChecklist
          organizationId={user?.organization?.id}
          hasCompanyProfile={Boolean(
            String(user?.organization?.name || "").trim() &&
            (String(user?.organization?.email || "").trim() ||
              String(user?.organization?.phone || "").trim()),
          )}
          isPlanLocked={isPlanLocked}
          onUnlock={() => setShowUnlockModal(true)}
        />
      )}

      <AnnouncementsCard />

      {!canManage && (
        <section
          className="grid gap-4 lg:grid-cols-[1.25fr_1fr_1fr]"
          aria-label="Employee workspace highlights"
        >
          <article className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-emerald-50 p-5 shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-600">
              Your Clocked
            </p>
            <h2 className="mt-2 text-xl font-semibold tracking-tight text-slate-950">
              Everything for your workday
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Track attendance, request leave, view payslips, and stay updated
              from one simple employee workspace.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/attendance"
                className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-500"
              >
                My attendance
              </Link>
              <Link
                href="/leaves"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Manage leave
              </Link>
            </div>
          </article>
          <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-600">
                  Next up
                </p>
                <h2 className="mt-1 text-base font-semibold text-slate-950">
                  Upcoming holidays
                </h2>
              </div>
              <CalendarDays className="h-5 w-5 text-emerald-500" />
            </div>
            <div className="mt-4 space-y-3">
              {employeeUpcomingHolidays.length ? (
                employeeUpcomingHolidays.map((holiday) => (
                  <div
                    key={holiday.id || holiday.date}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-800">
                        {holiday.name || holiday.title || "Company holiday"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(holiday.date).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                        })}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-700">
                      Holiday
                    </span>
                  </div>
                ))
              ) : (
                <p className="py-3 text-xs text-slate-500">
                  No upcoming holidays published yet.
                </p>
              )}
            </div>
          </article>
          <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-600">
                  Leave desk
                </p>
                <h2 className="mt-1 text-base font-semibold text-slate-950">
                  Leave updates
                </h2>
              </div>
              <BellRing className="h-5 w-5 text-amber-500" />
            </div>
            <div className="mt-4 space-y-3">
              {employeeLeaveUpdates.length ? (
                employeeLeaveUpdates.map((leave) => (
                  <div
                    key={leave.id}
                    className="rounded-2xl bg-slate-50 px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-slate-800">
                        {leave.leaveType?.name ||
                          leave.leaveTypeName ||
                          "Leave request"}
                      </p>
                      <span
                        className={`rounded-full px-2 py-1 text-[10px] font-bold ${leave.status === "APPROVED" ? "bg-emerald-100 text-emerald-700" : leave.status === "REJECTED" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}
                      >
                        {leave.status === "APPROVED"
                          ? "Approved"
                          : leave.status === "REJECTED"
                            ? "Rejected"
                            : "Pending"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {formatLeaveDateRange(leave)}
                      <span className="mx-1.5 text-slate-300">·</span>
                      {leave.status === "APPROVED"
                        ? "Leave approved successfully."
                        : leave.status === "REJECTED"
                          ? "Leave request needs your attention."
                          : "Waiting for HR approval."}
                    </p>
                  </div>
                ))
              ) : (
                <p className="py-3 text-xs text-slate-500">
                  No leave requests yet. Apply when you need time off.
                </p>
              )}
            </div>
          </article>
        </section>
      )}
      {/* ======================================================== */}
      {/* 2. EXECUTIVE METRIC KPI CARDS (4 Interactive Tiles)     */}
      {/* ======================================================== */}
      <section
        className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 ${canManage ? "" : "hidden"}`}
      >
        {kpis.map((kpi) => {
          const meta = kpi.key === "ABSENT" ? ABSENT_META : KPI_META[kpi.key];
          const Icon = meta.icon;
          const active = activeBreakdownTab === kpi.key;

          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => {
                setSearchQuery("");
                setActiveBreakdownTab(active ? null : kpi.key);
              }}
              className={`text-left p-5 rounded-3xl bg-white border transition-all duration-200 shadow-sm hover:shadow-lg relative overflow-hidden group ${
                active
                  ? `ring-2 ${meta.ring} shadow-md`
                  : "border-slate-200/90 hover:border-slate-300"
              }`}
            >
              {/* Subtle background gradient on active */}
              {active && (
                <div
                  className={`absolute inset-0 bg-gradient-to-br ${meta.gradient} pointer-events-none`}
                />
              )}

              <div className="relative z-10">
                <div className="flex items-center justify-between mb-4">
                  <span
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center ${meta.iconBg} shadow-xs`}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  <span
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${meta.iconBg}`}
                  >
                    {kpi.key === "LATE" || kpi.key === "ON_LEAVE" ? (
                      <TrendingDown className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingUp className="w-3.5 h-3.5" />
                    )}
                    {kpi.percent}%
                  </span>
                </div>

                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {meta.label}
                </p>

                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-slate-900 tracking-tight">
                    {kpi.count}
                  </span>
                  {kpi.key === "PRESENT" && (
                    <span className="text-xs font-medium text-slate-400">
                      / {totalEmployees} total
                    </span>
                  )}
                </div>

                {/* Progress bar */}
                <div className="mt-3.5 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${meta.bar}`}
                    style={{
                      width: `${Math.min(100, Math.max(4, Number(kpi.percent)))}%`,
                    }}
                  />
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
                  <span>{meta.hint}</span>
                  <span
                    className={`font-semibold ${active ? "text-indigo-600" : "group-hover:text-slate-600"}`}
                  >
                    {active ? "Hide List ▴" : "View Staff ▾"}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </section>

      <AnimatePresence>
        {activeBreakdownTab && (
          <motion.section
            initial={{ opacity: 0, height: 0, y: -8 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0, y: -8 }}
            className="overflow-hidden rounded-3xl border border-indigo-200 bg-white p-5 shadow-[0_18px_50px_-36px_rgba(79,70,229,0.5)] sm:p-6"
          >
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-600">
                  Selected workforce view
                </p>
                <h2 className="mt-1 text-lg font-semibold text-slate-950">
                  {(activeBreakdownTab === "ABSENT" ? ABSENT_META : KPI_META[activeBreakdownTab]).label} staff
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {branchRosterLoading
                    ? "Loading branch..."
                    : `${filteredRoster.length} ${filteredRoster.length === 1 ? "person matches" : "people match"} this status${branchFilter !== "ALL" ? ` in ${branchOptions.find((b) => b.id === branchFilter)?.name || "this branch"}` : ""}.`}
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                {branchOptions.length > 0 && (
                  <label className="relative block w-full sm:w-52">
                    <span className="sr-only">Filter by branch</span>
                    <Building2
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    />
                    <select
                      value={branchFilter}
                      onChange={(e) => setBranchFilter(e.target.value)}
                      className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-8 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 focus:bg-white"
                    >
                      <option value="ALL">All branches</option>
                      {branchOptions.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    />
                  </label>
                )}
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search staff"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>
            </div>
            {filteredRoster.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                No Employee  members match this status.
              </p>
            ) : (
              <div className="mt-4 grid max-h-80 grid-cols-1 gap-2.5 overflow-y-auto pr-1 md:grid-cols-2 xl:grid-cols-3">
                {filteredRoster.map((person) => (
                  <div
                    key={person.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AuthenticatedImage src={person.avatarUrl} alt={person.name} className="h-8 w-8 shrink-0 rounded-xl object-cover" fallback={<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-xs font-bold text-indigo-700">{person.name.slice(0, 2).toUpperCase()}</span>} />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-800">
                          {person.name}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {person.designation} · {person.department}
                          {branchFilter === "ALL" && person.branchName
                            ? ` · ${person.branchName}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs font-bold text-slate-700">
                        {person.checkInTime || "Not in"}
                      </p>
                      {person.employeeCode && (
                        <p className="font-mono text-[10px] text-slate-400">
                          {person.employeeCode}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      <section
        className={`grid gap-4 xl:grid-cols-[0.78fr_1.42fr] ${canManage ? "" : "hidden"}`}
        aria-label="Workforce analytics"
      >
        <article className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-600">
                Today at a glance
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">
                Attendance mix
              </h2>
            </div>
            <span className="rounded-lg bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-500">
              LIVE
            </span>
          </div>
          <div className="mt-6 flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6">
            <div
              className="relative flex h-36 w-36 shrink-0 items-center justify-center rounded-full"
              style={{ background: `conic-gradient(${pieStops})` }}
            >
              <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full bg-white shadow-inner">
                <span className="text-2xl font-bold tabular-nums text-slate-950">
                  {completionPercent}%
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  turnout
                </span>
              </div>
            </div>
            <div className="w-full min-w-0 flex-1 space-y-2.5 sm:w-auto">
              {[
                {
                  label: "Present",
                  value: presentCount,
                  color: "bg-emerald-500",
                },
                { label: "Remote", value: wfhCount, color: "bg-violet-500" },
                { label: "On leave", value: leaveCount, color: "bg-sky-400" },
                { label: "Late", value: lateCount, color: "bg-amber-400" },
                {
                  label: "Not punched",
                  value: absentCount,
                  color: "bg-slate-300",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-2 text-slate-600">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${item.color}`}
                    />
                    {item.label}
                  </span>
                  <span className="font-bold tabular-nums text-slate-900">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </article>

        <article className="min-w-0 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-600">
                Punch activity
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">
                When your team clocks in
              </h2>
            </div>
            <div>
              <Link href="/reports" className="inline-flex items-center gap-1.5 rounded-xl px-2 py-1 text-xs font-bold text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-700">
                Full reports <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="mt-5 rounded-2xl bg-slate-50/80 p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="font-semibold text-slate-700">Clock-ins by time block</p>
              <p className="text-slate-500"><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-indigo-500 align-middle" />Number of employees</p>
            </div>
            <svg
              viewBox="0 0 600 205"
              role="img"
              aria-label="Number of team clock-ins in each time block"
              className="h-52 w-full overflow-visible"
            >
              <defs>
                <linearGradient id="punchAreaGradient" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id="punchLineGradient" x1="0" x2="1">
                  <stop offset="0%" stopColor="#818cf8" />
                  <stop offset="100%" stopColor="#4f46e5" />
                </linearGradient>
              </defs>
              {[34, 70, 106, 142].map((y) => (
                <line key={y} x1="34" x2="580" y1={y} y2={y} style={{ stroke: "var(--color-slate-200)" }} strokeDasharray="2 6" />
              ))}
              <text x="28" y="39" textAnchor="end" fontSize="10" fontWeight="700" style={{ fill: "var(--color-slate-400)" }}>{hourlyMax}</text>
              <text x="28" y="145" textAnchor="end" fontSize="10" fontWeight="700" style={{ fill: "var(--color-slate-400)" }}>0</text>
              <polygon points={chartArea} fill="url(#punchAreaGradient)" />
              <polyline points={chartPolyline} fill="none" stroke="url(#punchLineGradient)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              {chartPoints.map((point) => (
                <g key={point.time}>
                  <title>{`${point.time}: ${point.count} ${point.count === 1 ? "clock-in" : "clock-ins"}`}</title>
                  <circle cx={point.x} cy={point.y} r={point.peak ? 7 : 5} fill={point.peak ? "#10b981" : "#ffffff"} stroke={point.peak ? "#047857" : "#4f46e5"} strokeWidth="3" />
                  {point.count > 0 && <text x={point.x} y={point.y - 13} textAnchor="middle" fontSize="11" fontWeight="800" style={{ fill: point.peak ? "#047857" : "#3730a3" }}>{point.count}</text>}
                  <text x={point.x} y="174" textAnchor="middle" fontSize="9" fontWeight="700" style={{ fill: "var(--color-slate-400)" }}>{point.time}</text>
                </g>
              ))}
              {clockInsToday === 0 && <text x="320" y="100" textAnchor="middle" fontSize="12" fontWeight="700" style={{ fill: "var(--color-slate-400)" }}>No clock-ins yet today</text>}
            </svg>
            <p className="mt-1 text-center text-[11px] text-slate-500">The line shows the team&apos;s clock-in rhythm across the day. Hover a point for the exact count.</p>
          </div>

          <div className="hidden">
            <div className="grid gap-2 sm:grid-cols-2">
              {([] as any[]).map((row) => (
                <button key={row.section} type="button">
                  <p className="mt-2 text-[10px] font-semibold text-slate-500">{row.present} on-site · {row.remote} remote · {row.total} total</p>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-emerald-50 p-3">
              <p className="text-[10px] font-semibold text-emerald-700">
                Peak window
              </p>
              <p className="mt-1 text-sm font-bold text-emerald-900">
                {peakWindow?.time || "—"}
              </p>
            </div>
            <div className="rounded-xl bg-indigo-50 p-3">
              <p className="text-[10px] font-semibold text-indigo-700">
                Clock-ins today
              </p>
              <p className="mt-1 text-sm font-bold text-indigo-900">
                {clockInsToday}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 p-3">
              <p className="text-[10px] font-semibold text-amber-700">
                Pending leave
              </p>
              <p className="mt-1 text-sm font-bold text-amber-900">
                {pendingLeaves}
              </p>
            </div>
          </div>
        </article>

        <article className="min-w-0 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)] sm:col-span-2 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-600">
                People analytics
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">
                Team gender distribution
              </h2>
            </div>
            <span className="rounded-lg bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-500">
              {genderAnalytics.total} PEOPLE
            </span>
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-[220px_1fr] lg:items-center">
            <div
              className="relative mx-auto flex h-40 w-40 items-center justify-center rounded-full"
              style={{
                background: `conic-gradient(#6366f1 0 ${genderAnalytics.malePercent}%, #ec4899 ${genderAnalytics.malePercent}% ${genderAnalytics.malePercent + genderAnalytics.femalePercent}%, var(--color-slate-300) ${genderAnalytics.malePercent + genderAnalytics.femalePercent}% 100%)`,
              }}
            >
              <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full bg-white shadow-inner">
                <span className="text-2xl font-bold tabular-nums text-slate-950">
                  {genderAnalytics.malePercent + genderAnalytics.femalePercent}%
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  specified
                </span>
              </div>
            </div>
            <div className="space-y-4">
              {[
                {
                  label: "Male",
                  value: genderAnalytics.male,
                  percent: genderAnalytics.malePercent,
                  color: "bg-indigo-500",
                  track: "bg-indigo-100",
                },
                {
                  label: "Female",
                  value: genderAnalytics.female,
                  percent: genderAnalytics.femalePercent,
                  color: "bg-pink-500",
                  track: "bg-pink-100",
                },
                {
                  label: "Not specified",
                  value: genderAnalytics.unspecified,
                  percent: genderAnalytics.unspecifiedPercent,
                  color: "bg-slate-400",
                  track: "bg-slate-100",
                },
              ].map((item) => (
                <div key={item.label}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-2 font-medium text-slate-700">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${item.color}`}
                      />
                      {item.label}
                    </span>
                    <span className="font-bold tabular-nums text-slate-900">
                      {item.value}{" "}
                      <span className="font-medium text-slate-400">
                        ({item.percent}%)
                      </span>
                    </span>
                  </div>
                  <div
                    className={`h-2 overflow-hidden rounded-full ${item.track}`}
                  >
                    <div
                      className={`h-full rounded-full ${item.color}`}
                      style={{ width: `${item.percent}%` }}
                    />
                  </div>
                </div>
              ))}
              <p className="pt-1 text-xs leading-5 text-slate-400">
                Based on employee profile data. Missing values remain visible as
                not specified.
              </p>
              {canManage && incompleteProfiles.length > 0 && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <button type="button" onClick={() => setShowIncompleteProfiles((open) => !open)} className="inline-flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100">
                    {showIncompleteProfiles ? "Hide profile update list" : `View ${incompleteProfiles.length} incomplete profile${incompleteProfiles.length === 1 ? "" : "s"}`}
                  </button>
                  <AnimatePresence initial={false}>
                    {showIncompleteProfiles && (
                      <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-3 overflow-hidden rounded-2xl border border-amber-200 bg-amber-50/60">
                        <div className="flex items-center justify-between gap-3 border-b border-amber-200 px-3 py-2.5">
                          <p className="text-xs font-bold text-amber-950">Profiles needing updates</p>
                          <button type="button" onClick={() => router.push("/employees")} className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-500">Open employee directory</button>
                        </div>
                        <div className="max-h-64 divide-y divide-amber-200/70 overflow-y-auto">
                          {incompleteProfiles.map(({ employee, missing }) => (
                            <button type="button" key={employee.id} onClick={() => router.push("/employees")} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition hover:bg-amber-100/70">
                              <span className="min-w-0"><span className="block truncate text-xs font-bold text-slate-900">{employee.firstName} {employee.lastName || ""}</span><span className="block truncate text-[11px] text-slate-500">{employee.employeeCode || "No employee code"}</span></span>
                              <span className="max-w-[55%] truncate text-right text-[11px] font-semibold text-amber-800" title={missing.join(", ")}>{missing.join(", ")}</span>
                            </button>
                          ))}
                        </div>
                        <p className="border-t border-amber-200 px-3 py-2 text-[11px] leading-5 text-amber-900">Open the employee profile to update the missing fields and manage required documents.</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </div>
        </article>

        {canManage && missingDocumentData && (
          <div className="min-w-0 sm:col-span-2 xl:col-span-2">
            <div className="grid min-w-0 gap-4 xl:grid-cols-[1.42fr_0.78fr]">
          <article className="min-w-0 overflow-hidden rounded-3xl border border-indigo-200/90 bg-white p-5 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)] sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-600">Compliance</p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">Employees missing documents</h2>
                <p className="mt-1 text-xs text-slate-500">Mandatory documents that are missing or rejected.</p>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <span className="sr-only">Filter missing documents by branch</span>
                <Building2 className="h-4 w-4 text-indigo-500" />
                <select value={missingDocumentBranchFilter} onChange={(event) => setMissingDocumentBranchFilter(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none transition focus:border-indigo-400">
                  <option value="ALL">All branches</option>
                  {branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-5 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-amber-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">People needing action</p><p className="mt-1 text-2xl font-bold text-amber-950">{missingDocumentData.summary?.employeesWithMissingDocuments ?? 0}</p></div>
              <div className="rounded-2xl bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Mandatory slots</p><p className="mt-1 text-2xl font-bold text-slate-900">{missingDocumentData.summary?.totalMandatory ?? 0}</p></div>
            </div>
            {(missingDocumentData.summary?.employeesWithMissingDocuments ?? 0) > 0 ? (
              <>
                <button type="button" onClick={() => setShowMissingDocuments((open) => !open)} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-sm font-semibold text-amber-800 transition hover:bg-amber-50">
                  {showMissingDocuments ? "Hide incomplete profiles" : `View ${missingDocumentData.summary?.employeesWithMissingDocuments ?? 0} incomplete profiles`}
                </button>
                {showMissingDocuments && (
              <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
                <div className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 bg-slate-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-500"><span>Employee</span><span>Missing / rejected</span><span>Progress</span></div>
                <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto overscroll-contain">
                  {missingDocumentLoading ? <div className="space-y-2 p-3" aria-busy="true" aria-label="Loading branch compliance">{[0, 1, 2].map((item) => <div key={item} className="skeleton-shimmer h-12 rounded-xl" />)}</div> : missingDocumentData.employees.length === 0 ? <div className="px-3 py-8 text-center text-xs font-semibold text-emerald-700">No incomplete profiles in this branch.</div> : missingDocumentData.employees.map((row: any) => <div key={row.employee.id} className="grid grid-cols-1 items-center gap-1 px-3 py-2.5 text-xs transition hover:bg-amber-50 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:gap-3"><span className="min-w-0"><span className="block truncate font-bold text-slate-900">{fullEmployeeName(row.employee)}</span><span className="block truncate text-[10px] text-slate-500">{row.employee.employeeCode || "No employee code"} · {row.employee.branch?.name || "No branch"}</span></span><span className="min-w-0 truncate font-semibold text-amber-800" title={row.missing.map((item: any) => item.label).join(", ")}>{row.missing.map((item: any) => item.label).join(", ")}</span><span className="whitespace-nowrap font-bold text-slate-700">{row.uploadedMandatory}/{row.totalMandatory}</span></div>)}
                </div>
              </div>)}
              </>
            ) : <div className="mt-5 rounded-2xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">All working employees have their mandatory documents uploaded.</div>}
            {(missingDocumentData.summary?.employeesWithMissingDocuments ?? 0) > 6 && <p className="mt-3 text-[11px] text-slate-500">Scroll the list to view all employees, or open Employee Documents for the full workflow.</p>}
          </article>
              {canReviewDocuments && <div className="min-w-0"><PendingDocumentVerificationCard /></div>}
            </div>
          </div>
        )}
        {canReviewDocuments && !missingDocumentData && <div className="min-w-0 sm:col-span-2"><PendingDocumentVerificationCard /></div>}

        {canManage && employeesOnProbation.length > 0 && (
          <article className="min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_20px_60px_-38px_rgba(15,23,42,0.4)] sm:col-span-2">
            <div className="flex flex-col gap-4 border-b border-slate-100 bg-gradient-to-br from-slate-50 via-white to-amber-50/70 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex min-w-0 items-start gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 ring-1 ring-amber-200/70"><Users className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-700">People operations workflow</p>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">Probation tracker</h2>
                  <p className="mt-1 text-xs leading-5 text-slate-500">Monitor progress and complete reviews when each period ends.</p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start rounded-full border border-slate-200 bg-white/90 px-3 py-1.5 shadow-sm sm:self-center">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                <span className="text-xs font-bold tabular-nums text-slate-800">{employeesOnProbation.length}</span>
                <span className="text-xs font-medium text-slate-500">in progress</span>
              </div>
            </div>
            <ul className="grid gap-3 p-3 sm:p-5 lg:grid-cols-2">
              {employeesOnProbation.map(({ employee, endDate }) => {
                const reviewIsDue = Boolean(endDate && endDate <= todayLocalKey);
                return (
                  <li key={employee.id} className={`min-w-0 rounded-2xl border p-4 transition-colors ${reviewIsDue ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-white hover:border-indigo-200 hover:bg-slate-50/70"}`}>
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{fullEmployeeName(employee)}</p>
                        <p className="mt-1 truncate text-[11px] font-medium text-slate-500">{employee.employeeCode || "No employee ID"}</p>
                      </div>
                      <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${reviewIsDue ? "bg-amber-100 text-amber-800" : "bg-indigo-50 text-indigo-700"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${reviewIsDue ? "bg-amber-500" : "bg-indigo-500"}`} />
                        {reviewIsDue ? "Review due" : "In progress"}
                      </span>
                    </div>
                    <div className="mt-4 flex flex-col gap-3 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2 text-xs">
                        <CalendarDays className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="text-slate-500">{endDate ? `${reviewIsDue ? "Ended" : "Ends"} ${formatLeaveDate(endDate)}` : "End date unavailable"}</span>
                      </div>
                      {reviewIsDue && <button type="button" onClick={() => void confirmProbationCompletion(employee)} disabled={probationActionId === employee.id || probationActionId !== null} className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60 sm:w-auto sm:py-2">
                        {probationActionId === employee.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        Confirm full-time
                      </button>}
                    </div>
                  </li>
                );})}
            </ul>
          </article>
        )}

        {canManage && noticeSummary && (
          <article className="min-w-0 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)] sm:col-span-2 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-rose-600">
                  Exits
                </p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">
                  Employees in notice period
                </h2>
              </div>
              <Link
                href="/offboarding"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                Open offboarding <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-rose-50 p-3">
                <p className="text-[10px] font-semibold text-rose-700">
                  Serving notice
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-rose-900">
                  {noticeSummary.inNoticeCount}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-[10px] font-semibold text-amber-700">
                  Leaving in 7 days
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-amber-900">
                  {noticeSummary.endingWithin7Days}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold text-slate-600">
                  Waiting for HR
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                  {noticeSummary.awaitingHrReview}
                </p>
              </div>
              <div className="rounded-xl bg-indigo-50 p-3">
                <p className="text-[10px] font-semibold text-indigo-700">
                  Waiting for admin
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-indigo-900">
                  {noticeSummary.awaitingAdminApproval}
                </p>
              </div>
            </div>
            {noticeSummary.employees?.length > 0 ? (
              <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-100">
                {noticeSummary.employees.slice(0, 5).map((row: any) => (
                  <li
                    key={row.employeeId}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                  >
                    <span className="min-w-0 truncate font-medium text-slate-800">
                      {row.name}{" "}
                      <span className="font-mono text-xs text-indigo-700">
                        {row.employeeCode}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-500">
                      {row.lastWorkingDate
                        ? row.daysLeft < 0
                          ? `${-row.daysLeft}d past LWD`
                          : row.daysLeft === 0
                            ? "Leaves today"
                            : `${row.daysLeft}d left · LWD ${row.lastWorkingDate}`
                        : "LWD not set"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-xs text-slate-400">
                No one is serving notice right now.
              </p>
            )}
          </article>
        )}
      </section>

      <AnimatePresence>
        {activeBreakdownTab && (
          <motion.section
            initial={{ opacity: 0, height: 0, y: -8 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0, y: -8 }}
            className="hidden rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-md overflow-hidden"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    {(activeBreakdownTab === "ABSENT" ? ABSENT_META : KPI_META[activeBreakdownTab]).label} Staff Roster
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Showing {filteredRoster.length} workforce members matching
                  this status
                </p>
              </div>

              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by name, code, dept..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition"
                />
              </div>
            </div>

            {filteredRoster.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-400 italic">
                No Employee  members currently match this filter.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto pr-1">
                {filteredRoster.map((person) => (
                  <div
                    key={person.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 hover:bg-slate-100/70 border border-slate-200/70 transition"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <AuthenticatedImage src={person.avatarUrl} alt={person.name} className="h-8 w-8 shrink-0 rounded-xl object-cover" fallback={<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-xs font-bold text-indigo-700">{person.name.slice(0, 2).toUpperCase()}</div>} />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">
                          {person.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {person.designation} • {person.department}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-mono font-bold text-slate-700 block">
                        {person.checkInTime || "—"}
                      </span>
                      {person.employeeCode && (
                        <span className="text-xs text-slate-400 font-mono">
                          {person.employeeCode}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      <section
        className={`grid grid-cols-1 gap-5 ${canManage ? "" : "hidden"}`}
      >
        {/* Left Column (8 cols): Hourly Attendance Rhythm & Functions */}
        <div className="space-y-5">
          {/* People moments: birthdays and work anniversaries */}
          <section className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm">
            <div className="border-b border-slate-100 bg-gradient-to-r from-indigo-50 via-white to-pink-50 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-600">
                    <BellRing className="h-3.5 w-3.5" /> People moments
                  </p>
                  <h3 className="mt-1 text-xl font-semibold tracking-tight text-slate-950">
                    Celebrate your team
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Upcoming birthdays and work anniversaries, organised month
                    by month.
                  </p>
                </div>
                <div className="rounded-2xl bg-white/80 px-3 py-2 text-right shadow-sm ring-1 ring-slate-200/70">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Next 12 months
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-slate-900">
                    {peopleMoments.length}{" "}
                    {peopleMoments.length === 1 ? "moment" : "moments"}
                  </p>
                </div>
              </div>
              {canSeePeopleNotifications && tomorrowBirthdays.length > 0 && (
                <div className="mt-5 flex items-start gap-3 rounded-2xl border border-pink-200 bg-pink-50 p-3.5 text-pink-950">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-500 text-white">
                    <BellRing className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold">
                      Birthday reminder for tomorrow
                    </p>
                    <p className="mt-0.5 text-xs leading-5 text-pink-800">
                      {tomorrowBirthdays
                        .map((moment) => moment.name)
                        .join(", ")}{" "}
                      {tomorrowBirthdays.length === 1 ? "has" : "have"} a
                      birthday tomorrow.
                    </p>
                  </div>
                </div>
              )}
            </div>
            {nextPeopleMoments.length > 0 ? (
              <div className="p-5 sm:p-6">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {nextPeopleMoments.map((moment) => (
                    <div
                      key={moment.id}
                      className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3"
                    >
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${moment.type === "Birthday" ? "bg-pink-100 text-pink-600" : "bg-indigo-100 text-indigo-600"}`}
                      >
                        {moment.type === "Birthday" ? (
                          <Cake className="h-5 w-5" />
                        ) : (
                          <Award className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-800">
                          {moment.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {moment.type} · {moment.month} {moment.day}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void downloadMomentCardFor(moment)}
                        disabled={cardBusyId !== null}
                        aria-label={`Download ${moment.name}'s ${moment.type === "Birthday" ? "birthday" : "anniversary"} card`}
                        title="Download card (uses your default template)"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
                      >
                        {cardBusyId === moment.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-3 text-right">
                  <Link
                    href="/celebrations"
                    className="text-xs font-bold text-indigo-600 hover:underline"
                  >
                    Set default templates and see everyone →
                  </Link>
                </div>
                {momentMonths.length > 0 && (
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    {momentMonths.slice(0, 6).map((month) => (
                      <span
                        key={month}
                        className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600"
                      >
                        {month} ·{" "}
                        {
                          peopleMoments.filter(
                            (moment) => moment.month === month,
                          ).length
                        }
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                  <Cake className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  No upcoming people moments yet
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Add date of birth or date of joining to employee profiles to
                  see notifications here.
                </p>
              </div>
            )}
          </section>
        </div>

            <div
          className={`grid gap-5 md:grid-cols-2 ${canManage ? "" : "hidden"}`}
        >
          {/* Shift completion gauge */}
          <div className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200/90 shadow-sm space-y-5">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Workforce Shift Coverage
            </h3>

            <div className="flex items-center gap-5">
              <div className="relative w-28 h-28 shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke="#F1F5F9"
                    strokeWidth="12"
                    fill="none"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke="#10B981"
                    strokeWidth="12"
                    strokeDasharray="251.2"
                    strokeDashoffset={251.2 * (1 - completionPercent / 100)}
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold text-slate-900">
                    {completionPercent}%
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Punched In
                  </span>
                </div>
              </div>

              <div className="flex-1 space-y-2 text-xs">
                <div className="flex justify-between items-center p-1.5 rounded-xl bg-slate-50">
                  <span className="text-slate-600 font-medium flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Present On-Site
                  </span>
                  <span className="font-bold text-slate-900">
                    {completedCount}
                  </span>
                </div>
                <div className="flex justify-between items-center p-1.5 rounded-xl bg-slate-50">
                  <span className="text-slate-600 font-medium flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-violet-500" />
                    Remote / WFH
                  </span>
                  <span className="font-bold text-slate-900">
                    {inProgressCount}
                  </span>
                </div>
                <div className="flex justify-between items-center p-1.5 rounded-xl bg-slate-50">
                  <span className="text-slate-600 font-medium flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-300" />
                    Not Punched Yet
                  </span>
                  <span className="font-bold text-slate-900">
                    {notStartedCount}
                  </span>
                </div>
              </div>
            </div>
          </div>

           {canManage && (
            <div className="p-5 rounded-3xl bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-950 text-white shadow-lg space-y-3 border border-indigo-800">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-bold tracking-wider text-indigo-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
                  Management Clearance
                </span>
                <span className="text-xs font-bold bg-white/10 px-2 py-0.5 rounded-md">
                  Realtime
                </span>
              </div>

              <div>
                <p className="text-sm font-bold text-white">Pending Requests</p>
                <p className="text-xs text-indigo-200 mt-0.5">
                  {pendingLeaves > 0
                    ? `${pendingLeaves} leave applications await manager review.`
                    : "All employee leave and expense requests are currently cleared."}
                </p>
              </div>

              <Link
                href="/approvals"
                className="inline-flex items-center gap-2 w-full justify-center py-2.5 rounded-xl bg-white text-[#1e1b4b] font-bold text-xs hover:bg-indigo-50 transition shadow-sm"
              >
                Open Clearance Inbox
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>
      </section>
 
      <PunchConfirmDialog
        action={pendingPunch}
        initialWorkMode={todayStatus?.approvedShoot ? "SHOOT" : undefined}
        forceWorkMode={
          pendingPunch === "CHECK_IN" && todayStatus?.approvedShoot
            ? "SHOOT"
            : undefined
        }
        loading={isActionLoading}
        locationLabel={locationLabel}
        onCancel={() => setPendingPunch(null)}
        onConfirm={async (options) => {
          const ok =
            pendingPunch === "CHECK_OUT"
              ? await checkOut()
              : await checkIn(options);
          if (ok) {
            setPendingPunch(null);
            loadDashboardData();
          }
        }}
      />

      {showUnlockModal && (
        <UnlockPlanModal
          isOpen={showUnlockModal}
          onClose={() => setShowUnlockModal(false)}
          onSuccess={() => {
            setShowUnlockModal(false);
            refreshUser();
            loadDashboardData();
          }}
        />
      )}
    </div>
  );
}

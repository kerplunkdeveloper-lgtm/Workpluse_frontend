"use client";

import React, { useEffect, useState } from "react";
import { policyApi, shiftsApi } from "@/lib/api";
import { formatTime, unwrapItem, unwrapList } from "@/lib/utils";
import { SlidersHorizontal, Loader2, CheckCircle2, Globe, Building2, Check, Pencil, Trash2, CalendarDays, MapPin, Smartphone, WalletCards, Save, Clock } from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/ui/PageHeader";
import WeeklyOffCard from "./WeeklyOffCard";
import { cyclePeriod, formatCycleDate, MONTH_NAMES } from "@/lib/payrollCycle";
import Select from "@/components/ui/Select";
import TravelAllowanceSettings from "./TravelAllowanceSettings";
import ShortHoursPolicyCard from "./ShortHoursPolicyCard";

const CYCLE_PRESETS = [
  { label: "Calendar month (1st to last day)", startDay: 1, endDay: 31 },
  { label: "1st to 30th", startDay: 1, endDay: 30 },
  { label: "5th to 5th", startDay: 5, endDay: 5 },
  { label: "20th to 20th", startDay: 20, endDay: 20 },
  { label: "21st to 20th", startDay: 21, endDay: 20 },
];

const DAY_BASIS_OPTIONS = [
  { value: "ACTUAL_DAYS", label: "Actual days in the cycle (28, 30 or 31)" },
  { value: "FIXED_30", label: "Always 30 days" },
  { value: "WORKING_DAYS", label: "Policy working days (set above)" },
];

const DEFAULTS = {
  payrollCycleStartDay: 1,
  payrollCycleEndDay: 31,
  payrollDayBasis: "ACTUAL_DAYS",
  weeklyOffWorkMultiplier: 1,
  weeklyOffWorkCountsAsOvertime: false,
  workingDaysPerMonth: 26,
  probationMonths: 3,
  monthlyPaidLeaveDays: 1,
  paidLeaveCarryForward: true,
  monthlyPermissionHours: 3,
  permissionRequiresProbation: true,
  leaveEligibilityActive: true,
  halfDayThresholdMinutes: 240,
  halfDaySalaryMode: "HALF_DAY_RATE",
  maxLatesBeforeDeduction: 3,
  lateDeductionPercent: 0.25,
  breakDeductionEnabled: false,
  lunchDeductionEnabled: false,
  pauseDeductionStartDate: "",
  pauseDeductionEndDate: "",
  breakGraceMinutes: 0,
  lunchGraceMinutes: 0,
  pauseDeductionSalaryBasis: "BASE_SALARY",
  breakDeductionMethod: "HOURLY_RATE",
  lunchDeductionMethod: "HOURLY_RATE",
  breakFixedPerMinute: 0,
  lunchFixedPerMinute: 0,
  maxPauseDeductionPerDay: 0,
  pauseOverdueAlertEnabled: true,
  pauseOverdueRepeatMinutes: 5,
  pauseOverdueMaxReminders: 3,
  pauseOverdueEscalateMinutes: 15,
  pauseAutoEndMinutes: 0,
  allowWfh: true,
  requireOtApproval: false,
  otCashPayoutEnabled: true,
  geofenceStrict: false,
  requireTrustedDevice: false,
  deviceVerificationEnabled: true,
  deviceConflictAlertEnabled: true,
  deviceConflictAutoBlock: false,
  allowSharedKioskDevice: false,
  shootRecoveryEnabled: true,
  shootRecoveryThresholdMinutes: 720,
  shootTravelOtEnabled: true,
  shootTravelOtThresholdMinutes: 360,
  shootTravelOtMultiplier: 0.5,
  shootOtMultiplier: 1.5,
  shootOtSalaryBasis: "BASE_SALARY",
};

const PANEL = "rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_32px_-24px_rgba(15,23,42,0.22)]";

type LateRule = { id: string; lateDays: number; lopDays: number; graceMinutes: number; isActive: boolean; remarks?: string | null };
type PolicyRecord = Partial<typeof DEFAULTS> & { isDefault?: boolean; weeklyOffDays?: string | number };
type OvertimeShift = { id: string; name: string; startTime: string; endTime: string; overtimeStartTime?: string | null; flexiblePunching?: boolean };

const errorMessage = (error: unknown, fallback: string) => {
  if (error && typeof error === "object") {
    const value = error as { message?: unknown; response?: { data?: { message?: unknown } } };
    if (typeof value.response?.data?.message === "string") return value.response.data.message;
    if (typeof value.message === "string") return value.message;
  }
  return fallback;
};

export default function PolicyView() {
  const [form, setForm] = useState(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  // Saving is only safe over values that came from the server, never over DEFAULTS.
  const [loadError, setLoadError] = useState("");
  // The company weekly off saves on its own (it updates every shift), not with the main "Save policy" button.
  const [weeklyOff, setWeeklyOff] = useState("0");
  const [customCycle, setCustomCycle] = useState(false);
  const [lateRules, setLateRules] = useState<LateRule[]>([]);
  const [lateRuleForm, setLateRuleForm] = useState({ lateDays: "", lopDays: "1", graceMinutes: "15", isActive: true, remarks: "" });
  const [editingLateRuleId, setEditingLateRuleId] = useState<string | null>(null);
  const [lateRulesLoading, setLateRulesLoading] = useState(true);
  const [lateRuleSaving, setLateRuleSaving] = useState(false);
  const [overtimeShifts, setOvertimeShifts] = useState<OvertimeShift[]>([]);
  const [overtimeShiftsLoading, setOvertimeShiftsLoading] = useState(true);
  const [savingOvertimeShiftId, setSavingOvertimeShiftId] = useState<string | null>(null);

  const loadLateRules = async () => {
    try {
      const res = await policyApi.listLateComingLop();
      const rules = res?.rules ?? res?.data;
      setLateRules(Array.isArray(rules) ? rules : []);
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Failed to load late-coming rules"));
    } finally {
      setLateRulesLoading(false);
    }
  };

  // This effect intentionally loads the company rules when the policy screen opens.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadLateRules(); }, []);

  const loadOvertimeShifts = async () => {
    setOvertimeShiftsLoading(true);
    try {
      const res = await shiftsApi.list({ fresh: true });
      setOvertimeShifts(unwrapList<OvertimeShift>(res));
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Failed to load shift OT settings"));
    } finally {
      setOvertimeShiftsLoading(false);
    }
  };

  // Shifts are listed here so OT timing is configured with the other company policies.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadOvertimeShifts(); }, []);

  const updateOvertimeShiftTime = (id: string, overtimeStartTime: string) => {
    setOvertimeShifts((current) => current.map((shift) => shift.id === id ? { ...shift, overtimeStartTime } : shift));
  };

  const saveOvertimeShift = async (shift: OvertimeShift) => {
    if (!shift.overtimeStartTime || savingOvertimeShiftId) return;
    setSavingOvertimeShiftId(shift.id);
    try {
      const res = await shiftsApi.update(shift.id, { overtimeStartTime: shift.overtimeStartTime });
      if (res?.success === false) throw new Error(res?.message || "Could not save OT start time");
      toast.success(`OT start saved for ${shift.name}`);
      await loadOvertimeShifts();
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Could not save OT start time"));
    } finally {
      setSavingOvertimeShiftId(null);
    }
  };

  const resetLateRuleForm = () => {
    setLateRuleForm({ lateDays: "", lopDays: "1", graceMinutes: "15", isActive: true, remarks: "" });
    setEditingLateRuleId(null);
  };

  const applyLatePreset = (lateDays: number, lopDays: string, graceMinutes: number, remarks: string) => {
    setLateRuleForm({ lateDays: String(lateDays), lopDays, graceMinutes: String(graceMinutes), isActive: true, remarks });
    setEditingLateRuleId(null);
  };

  const saveLateRule = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLateRuleSaving(true);
    try {
      const payload = { ...lateRuleForm, lateDays: Number(lateRuleForm.lateDays), lopDays: Number(lateRuleForm.lopDays), graceMinutes: Number(lateRuleForm.graceMinutes) };
      if (editingLateRuleId) await policyApi.updateLateComingLop(editingLateRuleId, payload);
      else await policyApi.createLateComingLop(payload);
      toast.success(editingLateRuleId ? "Late-coming rule updated" : "Late-coming rule added");
      resetLateRuleForm();
      await loadLateRules();
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Could not save rule"));
    } finally {
      setLateRuleSaving(false);
    }
  };

  const editLateRule = (rule: LateRule) => {
    setEditingLateRuleId(rule.id);
    setLateRuleForm({ lateDays: String(rule.lateDays), lopDays: String(rule.lopDays), graceMinutes: String(rule.graceMinutes ?? 0), isActive: Boolean(rule.isActive), remarks: rule.remarks || "" });
  };

  const deleteLateRule = async (id: string) => {
    if (!window.confirm("Delete this late-coming LOP rule?")) return;
    try { await policyApi.deleteLateComingLop(id); toast.success("Late-coming rule deleted"); if (editingLateRuleId === id) resetLateRuleForm(); await loadLateRules(); }
    catch (err: unknown) { toast.error(errorMessage(err, "Could not delete rule")); }
  };

  const matchedPreset = CYCLE_PRESETS.findIndex(
    (preset) => preset.startDay === form.payrollCycleStartDay && preset.endDay === form.payrollCycleEndDay,
  );
  const selectedPreset = customCycle || matchedPreset === -1 ? "custom" : String(matchedPreset);

  const applyPreset = (value: string) => {
    if (value === "custom") {
      setCustomCycle(true);
      return;
    }
    const preset = CYCLE_PRESETS[Number(value)];
    setCustomCycle(false);
    setForm((prev) => ({ ...prev, payrollCycleStartDay: preset.startDay, payrollCycleEndDay: preset.endDay }));
  };

  const now = new Date();
  const exampleMonth = now.getMonth() + 1;
  const exampleYear = now.getFullYear();
  const example = cyclePeriod(exampleMonth, exampleYear, form.payrollCycleStartDay, form.payrollCycleEndDay);
  const exampleLabel = `${MONTH_NAMES[exampleMonth - 1]} ${exampleYear}`;
  const exampleBasisDays =
    form.payrollDayBasis === "FIXED_30"
      ? 30
      : form.payrollDayBasis === "WORKING_DAYS"
        ? form.workingDaysPerMonth
        : example.days;

  const loadPolicy = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const res = await policyApi.get();
        const policy = unwrapItem<PolicyRecord>(res, ["policy"]) || res?.policy;
        if (res?.success === false || !policy) throw new Error(res?.message || "Failed to load policy");
        setForm({
            workingDaysPerMonth: Number(policy.workingDaysPerMonth ?? DEFAULTS.workingDaysPerMonth),
            probationMonths: Number(policy.probationMonths ?? DEFAULTS.probationMonths),
            monthlyPaidLeaveDays: Number(policy.monthlyPaidLeaveDays ?? DEFAULTS.monthlyPaidLeaveDays),
            paidLeaveCarryForward: Boolean(policy.paidLeaveCarryForward ?? DEFAULTS.paidLeaveCarryForward),
            monthlyPermissionHours: Number(policy.monthlyPermissionHours ?? DEFAULTS.monthlyPermissionHours),
            permissionRequiresProbation: Boolean(policy.permissionRequiresProbation ?? DEFAULTS.permissionRequiresProbation),
            leaveEligibilityActive: Boolean(policy.leaveEligibilityActive ?? policy.permissionRequiresProbation ?? DEFAULTS.leaveEligibilityActive),
            halfDayThresholdMinutes: Number(policy.halfDayThresholdMinutes ?? DEFAULTS.halfDayThresholdMinutes),
            halfDaySalaryMode: String(policy.halfDaySalaryMode ?? DEFAULTS.halfDaySalaryMode),
            maxLatesBeforeDeduction: Number(policy.maxLatesBeforeDeduction ?? DEFAULTS.maxLatesBeforeDeduction),
            lateDeductionPercent: Number(policy.lateDeductionPercent ?? DEFAULTS.lateDeductionPercent),
            breakDeductionEnabled: Boolean(policy.breakDeductionEnabled ?? DEFAULTS.breakDeductionEnabled),
            lunchDeductionEnabled: Boolean(policy.lunchDeductionEnabled ?? DEFAULTS.lunchDeductionEnabled),
            pauseDeductionStartDate: String(policy.pauseDeductionStartDate ?? "").slice(0, 10),
            pauseDeductionEndDate: String(policy.pauseDeductionEndDate ?? "").slice(0, 10),
            breakGraceMinutes: Number(policy.breakGraceMinutes ?? DEFAULTS.breakGraceMinutes),
            lunchGraceMinutes: Number(policy.lunchGraceMinutes ?? DEFAULTS.lunchGraceMinutes),
            pauseDeductionSalaryBasis: String(policy.pauseDeductionSalaryBasis ?? DEFAULTS.pauseDeductionSalaryBasis),
            breakDeductionMethod: String(policy.breakDeductionMethod ?? DEFAULTS.breakDeductionMethod),
            lunchDeductionMethod: String(policy.lunchDeductionMethod ?? DEFAULTS.lunchDeductionMethod),
            breakFixedPerMinute: Number(policy.breakFixedPerMinute ?? DEFAULTS.breakFixedPerMinute),
            lunchFixedPerMinute: Number(policy.lunchFixedPerMinute ?? DEFAULTS.lunchFixedPerMinute),
            maxPauseDeductionPerDay: Number(policy.maxPauseDeductionPerDay ?? DEFAULTS.maxPauseDeductionPerDay),
            pauseOverdueAlertEnabled: Boolean(policy.pauseOverdueAlertEnabled ?? DEFAULTS.pauseOverdueAlertEnabled),
            pauseOverdueRepeatMinutes: Number(policy.pauseOverdueRepeatMinutes ?? DEFAULTS.pauseOverdueRepeatMinutes),
            pauseOverdueMaxReminders: Number(policy.pauseOverdueMaxReminders ?? DEFAULTS.pauseOverdueMaxReminders),
            pauseOverdueEscalateMinutes: Number(policy.pauseOverdueEscalateMinutes ?? DEFAULTS.pauseOverdueEscalateMinutes),
            pauseAutoEndMinutes: Number(policy.pauseAutoEndMinutes ?? DEFAULTS.pauseAutoEndMinutes),
            allowWfh: Boolean(policy.allowWfh),
            requireOtApproval: Boolean(policy.requireOtApproval),
            otCashPayoutEnabled: Boolean(policy.otCashPayoutEnabled ?? DEFAULTS.otCashPayoutEnabled),
            geofenceStrict: Boolean(policy.geofenceStrict),
            requireTrustedDevice: Boolean(policy.requireTrustedDevice ?? DEFAULTS.requireTrustedDevice),
            deviceVerificationEnabled: Boolean(policy.deviceVerificationEnabled ?? DEFAULTS.deviceVerificationEnabled),
            deviceConflictAlertEnabled: Boolean(policy.deviceConflictAlertEnabled ?? DEFAULTS.deviceConflictAlertEnabled),
            deviceConflictAutoBlock: Boolean(policy.deviceConflictAutoBlock ?? DEFAULTS.deviceConflictAutoBlock),
            allowSharedKioskDevice: Boolean(policy.allowSharedKioskDevice ?? DEFAULTS.allowSharedKioskDevice),
            shootRecoveryEnabled: Boolean(policy.shootRecoveryEnabled ?? DEFAULTS.shootRecoveryEnabled),
            shootRecoveryThresholdMinutes: Number(policy.shootRecoveryThresholdMinutes ?? DEFAULTS.shootRecoveryThresholdMinutes),
            shootTravelOtEnabled: Boolean(policy.shootTravelOtEnabled ?? DEFAULTS.shootTravelOtEnabled),
            shootTravelOtThresholdMinutes: Number(policy.shootTravelOtThresholdMinutes ?? DEFAULTS.shootTravelOtThresholdMinutes),
            shootTravelOtMultiplier: Number(policy.shootTravelOtMultiplier ?? DEFAULTS.shootTravelOtMultiplier),
            shootOtMultiplier: Number(policy.shootOtMultiplier ?? DEFAULTS.shootOtMultiplier),
            shootOtSalaryBasis: String(policy.shootOtSalaryBasis ?? DEFAULTS.shootOtSalaryBasis),
            payrollCycleStartDay: Number(policy.payrollCycleStartDay ?? DEFAULTS.payrollCycleStartDay),
            payrollCycleEndDay: Number(policy.payrollCycleEndDay ?? DEFAULTS.payrollCycleEndDay),
            payrollDayBasis: String(policy.payrollDayBasis ?? DEFAULTS.payrollDayBasis),
            weeklyOffWorkMultiplier: Number(policy.weeklyOffWorkMultiplier ?? DEFAULTS.weeklyOffWorkMultiplier),
            weeklyOffWorkCountsAsOvertime: Boolean(policy.weeklyOffWorkCountsAsOvertime ?? DEFAULTS.weeklyOffWorkCountsAsOvertime),
          });
          setWeeklyOff(String(policy.weeklyOffDays ?? "0"));
          setIsDefault(Boolean(policy.isDefault));
      } catch (err: unknown) {
        setLoadError(errorMessage(err, "Failed to load policy"));
      } finally {
        setLoading(false);
      }
  };

  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { void loadPolicy(); }, []);

  const setNum = (key: keyof typeof DEFAULTS, value: string) => {
    setForm((prev) => ({ ...prev, [key]: Number(value) }));
  };

  // The punch-in location rule applies to every employee at once, so it saves
  // immediately instead of waiting for the main "Save policy" button.
  const [savingLocation, setSavingLocation] = useState(false);
  const setLocationRule = async (officeOnly: boolean) => {
    if (officeOnly === form.geofenceStrict || savingLocation) return;
    const previous = form.geofenceStrict;
    setForm((prev) => ({ ...prev, geofenceStrict: officeOnly }));
    setSavingLocation(true);
    try {
      const res = await policyApi.update({ geofenceStrict: officeOnly });
      if (res?.success === false) throw new Error(res?.message || "Save failed");
      setIsDefault(false);
      toast.success(officeOnly ? "Office-only punch-in is on" : "Punch-in from anywhere is on", {
        description: officeOnly
          ? "Employees must be inside their branch radius to punch in. Work From Home, Client Visit and Travel still work from anywhere."
          : "All employees can now punch in from any location.",
      });
    } catch (err: unknown) {
      setForm((prev) => ({ ...prev, geofenceStrict: previous }));
      toast.error(errorMessage(err, "Couldn't update the punch-in rule. Please try again."));
    } finally {
      setSavingLocation(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await policyApi.update(form);
      if (res?.success) {
        toast.success(res.message || "Attendance policy saved");
        setIsDefault(false);
      } else {
        toast.error(res?.message || "Save failed");
      }
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Save failed"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[1240px] space-y-5" aria-busy="true" aria-label="Loading attendance policy">
        <div className="skeleton-shimmer h-16 rounded-2xl" />
        <div className="grid gap-4 md:grid-cols-2"><div className="skeleton-shimmer h-64 rounded-3xl" /><div className="skeleton-shimmer h-64 rounded-3xl" /></div>
        <div className="skeleton-shimmer h-48 rounded-3xl" />
        <div className="skeleton-shimmer h-64 rounded-3xl" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto w-full max-w-[1240px] space-y-5">
        <PageHeader icon={SlidersHorizontal} title="Attendance policy" description="Control attendance, payroll, leave, device security and break deductions from one policy workspace." />
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          <p className="font-semibold">Your policy could not be loaded.</p>
          <p className="mt-1 text-xs">{loadError}. Nothing can be saved until it loads, so current settings stay as they are.</p>
          <button type="button" onClick={() => void loadPolicy()} className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white">Try again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1240px] space-y-5">
    <form onSubmit={handleSave} className="space-y-5">
      <div>
        <PageHeader
          icon={SlidersHorizontal}
          title="Attendance policy"
          badge={isDefault ? "Platform defaults" : "Organization policy"}
          description="Control attendance, payroll, leave, device security and break deductions from one policy workspace."
          actions={
            <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? "Saving..." : "Save policy"}
            </button>
          }
        />
        {isDefault && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"><span className="mt-0.5 font-bold">!</span><p><strong>Platform defaults are active.</strong> Save this policy once to create the organization&apos;s own policy settings.</p></div>
        )}
      </div>

      <PolicyOverview form={form} weeklyOff={weeklyOff} />
      <nav className={`${PANEL} flex gap-2 overflow-x-auto p-2`} aria-label="Policy sections">
        {[['late-coming-policy', 'Late coming'], ['short-hours-policy', 'Short hours'], ['weekly-off-policy', 'Weekly off'], ['weekly-off-work-policy', 'Weekly off pay'], ['checkin-location-heading', 'Punch location'], ['device-security-heading', 'Device security'], ['payroll-cycle-policy', 'Payroll'], ['leave-policy', 'Leave & permissions'], ['pause-deduction-heading', 'Break & lunch'], ['overtime-policy', 'Overtime'], ['travel-allowance-policy', 'Travel allowance']].map(([id, title]) => <a key={id} href={`#${id}`} className="whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700">{title}</a>)}
      </nav>

      <section id="late-coming-policy" className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(260px,0.34fr)_minmax(0,1fr)] items-start">
        <div className={PANEL}>
          <h2 className="text-lg font-semibold text-slate-950">Company Late-coming LOP Policy</h2>
          <p className="mt-1 text-xs text-slate-500">Configure the grace window and the salary impact for each completed block of late arrivals in the payroll cycle.</p>
          <div className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Quick setup</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => applyLatePreset(3, "1", 15, "Standard: 3 late arrivals after 15 minutes = 1 LOP day")} className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 transition hover:bg-indigo-100">Standard · 3 → 1 LOP</button>
              <button type="button" onClick={() => applyLatePreset(2, "1", 15, "Strict: 2 late arrivals after 15 minutes = 1 LOP day")} className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 transition hover:bg-indigo-100">Strict · 2 → 1 LOP</button>
              <button type="button" onClick={() => applyLatePreset(5, "1", 15, "Flexible: 5 late arrivals after 15 minutes = 1 LOP day")} className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 transition hover:bg-indigo-100">Flexible · 5 → 1 LOP</button>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-indigo-800">Presets only fill the form. Click Save Policy to apply the selected company rule.</p>
          </div>
          <div className="mt-5 space-y-4">
            <label className="block space-y-1.5"><span className="text-sm font-semibold text-slate-800">Late days <span className="text-rose-500">*</span></span><input required type="number" min="1" step="1" value={lateRuleForm.lateDays} onChange={(e) => setLateRuleForm((p) => ({ ...p, lateDays: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm" /><span className="text-xs text-slate-400">Every this many late arrivals counts as LOP.</span></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold text-slate-800">LOP days <span className="text-rose-500">*</span></span><Select required value={lateRuleForm.lopDays} onChange={(e) => setLateRuleForm((p) => ({ ...p, lopDays: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"><option value="0.5">0.5 day</option><option value="1">1 day</option><option value="1.5">1.5 days</option><option value="2">2 days</option></Select><span className="text-xs text-slate-400">LOP applied for each completed block of late days.</span></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold text-slate-800">Grace (minutes)</span><input type="number" min="0" max="1440" value={lateRuleForm.graceMinutes} onChange={(e) => setLateRuleForm((p) => ({ ...p, graceMinutes: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm" /><span className="text-xs text-slate-400">Punch-in after shift start + grace counts as late.</span></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold text-slate-800">Status</span><Select value={lateRuleForm.isActive ? "true" : "false"} onChange={(e) => setLateRuleForm((p) => ({ ...p, isActive: e.target.value === "true" }))} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"><option value="true">Active</option><option value="false">Inactive</option></Select></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold text-slate-800">Remarks</span><input value={lateRuleForm.remarks} onChange={(e) => setLateRuleForm((p) => ({ ...p, remarks: e.target.value }))} placeholder="Optional note" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm" /></label>
            <div className="flex gap-3 pt-1"><button disabled={lateRuleSaving} type="button" onClick={() => void saveLateRule()} className="policy-save-button inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-5 py-3 text-sm font-semibold text-white hover:bg-cyan-800 disabled:opacity-60"><CheckCircle2 className="h-4 w-4" />{lateRuleSaving ? "Saving..." : editingLateRuleId ? "Update Rule" : "Save Policy"}</button>{editingLateRuleId && <button type="button" onClick={resetLateRuleForm} className="rounded-xl bg-slate-100 px-5 py-3 text-sm font-semibold text-slate-600">Cancel</button>}</div>
          </div>
        </div>
        <div className={`${PANEL} overflow-x-auto`}>
          <h2 className="text-lg font-semibold text-slate-950">Late-coming LOP Rules</h2>
          {lateRulesLoading ? <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading late-coming rules">{Array.from({ length: 4 }, (_, index) => <div key={index} className="skeleton-shimmer h-12 rounded-xl" />)}</div> : lateRules.length === 0 ? <div className="py-12 text-center text-sm text-slate-400">No rules yet. Add the first late-coming rule.</div> : <table className="mt-6 w-full min-w-[720px] text-left"><thead><tr className="text-xs font-semibold text-slate-400"><th className="pb-3">S.No</th><th className="pb-3">Late Days</th><th className="pb-3">LOP Days</th><th className="pb-3">Grace Time</th><th className="pb-3">Status</th><th className="pb-3">Remarks</th><th className="pb-3 text-right">Action</th></tr></thead><tbody>{lateRules.map((rule, index) => <tr key={rule.id} className="border-t border-dashed border-slate-200 text-sm text-slate-800"><td className="py-4">{index + 1}</td><td className="py-4 font-semibold">{rule.lateDays} late days</td><td className="py-4">{rule.lopDays} LOP day(s)</td><td className="py-4 text-cyan-600">◷ {rule.graceMinutes} mins</td><td className="py-4"><span className={`rounded-lg px-3 py-2 text-xs font-semibold ${rule.isActive ? "bg-sky-50 text-sky-600" : "bg-slate-100 text-slate-500"}`}>{rule.isActive ? "Active" : "Inactive"}</span></td><td className="py-4 max-w-[180px] truncate text-slate-500">{rule.remarks || "-"}</td><td className="py-4"><div className="flex justify-end gap-2"><button type="button" title="Edit rule" onClick={() => editLateRule(rule)} className="rounded-lg bg-cyan-50 p-2 text-cyan-600 hover:bg-cyan-100"><Pencil className="h-4 w-4" /></button><button type="button" title="Delete rule" onClick={() => void deleteLateRule(rule.id)} className="rounded-lg bg-rose-50 p-2 text-rose-500 hover:bg-rose-100"><Trash2 className="h-4 w-4" /></button></div></td></tr>)}</tbody></table>}
        </div>
      </section>

      <ShortHoursPolicyCard />

      <section id="weekly-off-policy"><WeeklyOffCard saved={weeklyOff} onSaved={(days) => { setWeeklyOff(days); setIsDefault(false); }} /></section>

      <section id="weekly-off-work-policy" className={PANEL + " space-y-4"} aria-labelledby="weekly-off-work-heading">
        <div>
          <h2 id="weekly-off-work-heading" className="text-lg font-semibold text-slate-950">Weekly-off work payroll</h2>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">Choose whether approved, completed weekly-off work is handled as overtime or paid directly as a separate earning.</p>
        </div>
        <label className="block max-w-sm space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Work-hour pay multiplier</span>
          <Select value={String(form.weeklyOffWorkMultiplier)} onChange={(e) => setForm((p) => ({ ...p, weeklyOffWorkMultiplier: Number(e.target.value) }))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="1">1× hourly rate</option>
            <option value="2">2× hourly rate</option>
          </Select>
          <span className="block text-xs leading-5 text-slate-500">Used when the switch below is OFF. At 2×, 4 worked hours are paid as 8 hourly-rate units.</span>
        </label>
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div>
            <p className="text-sm font-semibold text-slate-800">Pay week-off work as overtime</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">ON: add completed hours to OT, use the OT rate, and keep the Week-off Work log. OFF: pay directly under Weekly-off Work Pay using the multiplier above. Save Policy to apply.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.weeklyOffWorkCountsAsOvertime}
            onClick={() => setForm((p) => ({ ...p, weeklyOffWorkCountsAsOvertime: !p.weeklyOffWorkCountsAsOvertime }))}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${form.weeklyOffWorkCountsAsOvertime ? "bg-emerald-600" : "bg-slate-300"}`}
          >
            <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${form.weeklyOffWorkCountsAsOvertime ? "translate-x-6" : "translate-x-1"}`} />
            <span className="sr-only">{form.weeklyOffWorkCountsAsOvertime ? "On" : "Off"}</span>
          </button>
        </div>
      </section>

      <section id="punch-location-policy" className={PANEL + " space-y-4"} aria-labelledby="checkin-location-heading">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="checkin-location-heading" className="text-sm font-semibold text-slate-900">Where can employees punch in?</h2>
            <p className="text-xs text-slate-500">Applies to all employees right away. You can switch it back at any time.</p>
          </div>
          {savingLocation && <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" aria-label="Saving" />}
        </div>
        <div role="radiogroup" aria-labelledby="checkin-location-heading" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              officeOnly: false,
              icon: Globe,
              title: "Anywhere",
              body: "Employees can punch in from any location. Their location is still recorded on each punch.",
            },
            {
              officeOnly: true,
              icon: Building2,
              title: "Office only",
              body: "Employees must be inside their branch radius. Work From Home, Client Visit and Travel still work from anywhere.",
            },
          ].map((option) => {
            const selected = form.geofenceStrict === option.officeOnly;
            return (
              <button
                key={option.title}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={savingLocation}
                onClick={() => void setLocationRule(option.officeOnly)}
                className={`relative text-left rounded-2xl border p-4 transition disabled:opacity-60 ${
                  selected ? "border-indigo-500 bg-indigo-50/60 ring-1 ring-indigo-500" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${selected ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                    <option.icon className="h-4 w-4" />
                  </span>
                  <span className="text-sm font-semibold text-slate-900">{option.title}</span>
                  {selected && <Check className="ml-auto h-4 w-4 text-indigo-600" aria-hidden="true" />}
                </span>
                <span className="mt-2 block text-xs leading-5 text-slate-600">{option.body}</span>
              </button>
            );
          })}
        </div>
        {form.geofenceStrict && (
          <p className="text-xs text-slate-500">
            Each branch&apos;s location and radius are set on the Branches page. Branches without a location don&apos;t restrict punch-in.
          </p>
        )}
      </section>

      <section id="device-security-policy" className={PANEL + " space-y-4"} aria-labelledby="device-security-heading">
        <div>
          <h2 id="device-security-heading" className="text-sm font-semibold text-slate-900">Device security & duplicate punch alerts</h2>
          <p className="text-xs text-slate-500">Register the employee&apos;s device and show a review alert when the same personal device is used by another employee.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {[
            ["deviceVerificationEnabled", "Enable device verification", "Record device name, type and unique ID with every punch."],
            ["requireTrustedDevice", "Require HR-approved device", "Unapproved devices cannot punch in."],
            ["deviceConflictAlertEnabled", "Alert HR on duplicate device", "Create a HIGH-risk audit event for another employee using the device."],
            ["deviceConflictAutoBlock", "Block duplicate device automatically", "Reject the punch instead of waiting for HR review."],
            ["allowSharedKioskDevice", "Allow shared office kiosk devices", "Use this only for an approved shared desktop/tablet."],
          ].map(([key, title, body]) => <label key={key} className="flex gap-3 rounded-2xl border border-slate-200 p-4 hover:bg-slate-50"><input type="checkbox" checked={Boolean(form[key as keyof typeof form])} onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.checked }))} className="mt-1" /><span><span className="block text-sm font-semibold text-slate-900">{title}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{body}</span></span></label>)}
        </div>
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">Recommended: keep automatic blocking off initially. HR can review the audit event and mark it approved, rejected, or false positive.</p>
      </section>

      <div id="payroll-cycle-policy" className={PANEL + " space-y-5"}>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Payroll cycle</h2>
          <p className="text-xs text-slate-500">
            Set the days your salary period runs. A month&apos;s payroll can be generated once its last day has ended.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-600 uppercase">Cycle</span>
            <Select
              value={selectedPreset}
              onChange={(e) => applyPreset(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {CYCLE_PRESETS.map((preset, index) => (
                <option key={preset.label} value={String(index)}>
                  {preset.label}
                </option>
              ))}
              <option value="custom">Custom days</option>
            </Select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-600 uppercase">Day basis for deductions</span>
            <Select
              value={form.payrollDayBasis}
              onChange={(e) => setForm((prev) => ({ ...prev, payrollDayBasis: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {DAY_BASIS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <span className="text-xs text-slate-400">Sets the daily rate used for loss-of-pay and permission deductions.</span>
          </label>
        </div>
        {selectedPreset === "custom" && (
          <div className="grid grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 uppercase">Starts on day</span>
              <input
                type="number"
                min={1}
                max={31}
                value={form.payrollCycleStartDay}
                onChange={(e) => setNum("payrollCycleStartDay", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 uppercase">Ends on day</span>
              <input
                type="number"
                min={1}
                max={31}
                value={form.payrollCycleEndDay}
                onChange={(e) => setNum("payrollCycleEndDay", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </label>
          </div>
        )}
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
          Example: payroll for {exampleLabel} runs {formatCycleDate(example.start)} to {formatCycleDate(example.end)} ({example.days} days).
          Deductions use {exampleBasisDays} days as the divisor.
        </p>
      </div>

      <div id="leave-policy" className={PANEL + " grid grid-cols-1 gap-4 sm:grid-cols-2"}>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600 uppercase">Working days / month</span>
          <input
            type="number"
            min={1}
            max={31}
            value={form.workingDaysPerMonth}
            onChange={(e) => setNum("workingDaysPerMonth", e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600 uppercase">Probation period (months)</span>
          <input type="number" min={0} max={24} value={form.probationMonths} onChange={(e) => setNum("probationMonths", e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <span className="text-xs text-slate-400">Dashboard probation reviews are due after this period. Paid leave and monthly permissions also unlock then.</span>
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600 uppercase">Monthly permission allowance</span>
          <input type="number" step="0.5" min={0} max={24} value={form.monthlyPermissionHours} onChange={(e) => setNum("monthlyPermissionHours", e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <span className="text-xs text-slate-400">Hours per payroll cycle with no salary deduction. Example: 3 hours = 180 minutes.</span>
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600 uppercase">Paid leave earned / month</span>
          <input type="number" step="0.5" min={0} max={31} value={form.monthlyPaidLeaveDays} onChange={(e) => setNum("monthlyPaidLeaveDays", e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <span className="text-xs text-slate-400">Shared across paid leave types. Unpaid leave is not affected.</span>
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600 uppercase">Half-day threshold (minutes)</span>
          <input
            type="number"
            min={0}
            value={form.halfDayThresholdMinutes}
            onChange={(e) => setNum("halfDayThresholdMinutes", e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600 uppercase">Lates before deduction</span>
          <input
            type="number"
            min={0}
            value={form.maxLatesBeforeDeduction}
            onChange={(e) => setNum("maxLatesBeforeDeduction", e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600 uppercase">Late deduction (fraction of daily rate)</span>
          <input
            type="number"
            step="0.01"
            min={0}
            max={1}
            value={form.lateDeductionPercent}
            onChange={(e) => setNum("lateDeductionPercent", e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </label>

        <label className="flex items-center gap-2 text-sm text-slate-800 sm:col-span-2">
          <input
            type="checkbox"
            checked={form.allowWfh}
            onChange={(e) => setForm((p) => ({ ...p, allowWfh: e.target.checked }))}
          />
          Allow work-from-home punch
        </label>
        <div className="sm:col-span-2 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4" aria-labelledby="leave-eligibility-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p id="leave-eligibility-heading" className="text-sm font-semibold text-slate-900">Paid leave eligibility</p>
              <p className="mt-1 max-w-xl text-xs leading-5 text-slate-600">When active, paid leave unlocks after the employee completes the configured {form.probationMonths}-month eligibility period. Unpaid leave remains available for exceptional cases.</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${form.leaveEligibilityActive ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{form.leaveEligibilityActive ? "Active" : "Inactive"}</span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="leave-eligibility-heading">
            {[{ active: true, title: "Active", body: "Use the eligibility waiting period before paid leave opens." }, { active: false, title: "Inactive", body: "Open paid leave immediately, regardless of probation." }].map((option) => {
              const selected = form.leaveEligibilityActive === option.active;
              return <button key={option.title} type="button" role="radio" aria-checked={selected} onClick={() => setForm((p) => ({ ...p, leaveEligibilityActive: option.active }))} className={`rounded-xl border p-3 text-left transition ${selected ? "border-indigo-500 bg-white ring-1 ring-indigo-500" : "border-indigo-100 bg-white/60 hover:border-indigo-300"}`}><span className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-slate-900">{option.title}</span>{selected && <Check className="h-4 w-4 text-indigo-600" aria-hidden="true" />}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{option.body}</span></button>;
            })}
          </div>
        </div>
        <div className="sm:col-span-2 rounded-2xl border border-sky-100 bg-sky-50/60 p-4" aria-labelledby="permission-eligibility-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p id="permission-eligibility-heading" className="text-sm font-semibold text-slate-900">Permission eligibility</p>
              <p className="mt-1 max-w-xl text-xs leading-5 text-slate-600">Choose separately whether monthly permission hours unlock after the configured {form.probationMonths}-month probation period.</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${form.permissionRequiresProbation ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{form.permissionRequiresProbation ? "After probation" : "Immediately"}</span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="permission-eligibility-heading">
            {[{ active: true, title: "After probation", body: "Require the eligibility waiting period before monthly permissions open." }, { active: false, title: "Immediately", body: "Allow monthly permissions from the employee's joining date." }].map((option) => {
              const selected = form.permissionRequiresProbation === option.active;
              return <button key={option.title} type="button" role="radio" aria-checked={selected} onClick={() => setForm((p) => ({ ...p, permissionRequiresProbation: option.active }))} className={`rounded-xl border p-3 text-left transition ${selected ? "border-sky-500 bg-white ring-1 ring-sky-500" : "border-sky-100 bg-white/60 hover:border-sky-300"}`}><span className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-slate-900">{option.title}</span>{selected && <Check className="h-4 w-4 text-sky-600" aria-hidden="true" />}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{option.body}</span></button>;
            })}
          </div>
        </div>
        <div className="sm:col-span-2 grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            {
              key: "paidLeaveCarryForward",
              title: "Carry forward unused paid leave",
              enabled: form.paidLeaveCarryForward,
              description: "On: unused paid leave is added to next month's balance. Off: only this month's allowance is available.",
              update: (enabled: boolean) => setForm((p) => ({ ...p, paidLeaveCarryForward: enabled })),
            },
            {
              key: "requireOtApproval",
              title: "Manager approval for paid overtime",
              enabled: form.requireOtApproval,
              description: "On: a manager must approve overtime before it can be paid. Planned overtime always needs approval before it starts.",
              update: (enabled: boolean) => setForm((p) => ({ ...p, requireOtApproval: enabled })),
            },
            {
              key: "otCashPayoutEnabled",
              title: "Pay remaining overtime as cash",
              enabled: form.otCashPayoutEnabled,
              description: "On: OT left after permission, OT leave, or comp-off is paid with salary. Off: remaining OT expires unpaid. This setting does not affect shoot OT payments.",
              update: (enabled: boolean) => setForm((p) => ({ ...p, otCashPayoutEnabled: enabled })),
            },
          ].map((option) => (
            <section key={option.key} className="rounded-xl border border-slate-200 bg-white p-4" aria-labelledby={`${option.key}-heading`}>
              <h3 id={`${option.key}-heading`} className="text-sm font-semibold text-slate-900">{option.title}</h3>
              <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">{option.description}</p>
              <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label={option.title}>
                {[{ value: true, label: "On" }, { value: false, label: "Off" }].map((choice) => {
                  const selected = option.enabled === choice.value;
                  return (
                    <button
                      key={choice.label}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => option.update(choice.value)}
                      className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${selected ? "border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500" : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300"}`}
                    >
                      {choice.label}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_32px_-24px_rgba(15,23,42,0.22)]" aria-labelledby="pause-deduction-heading">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-amber-500 p-2.5 text-white"><CheckCircle2 className="h-5 w-5" /></div>
          <div>
            <h2 id="pause-deduction-heading" className="text-lg font-semibold text-slate-950">Extra break & lunch salary deduction</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">The shift allowance remains free. Only completed attendance records exceeding the shift allowance plus the grace period are deducted during payroll.</p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-white p-4">
            <input type="checkbox" checked={form.breakDeductionEnabled} onChange={(e) => setForm((p) => ({ ...p, breakDeductionEnabled: e.target.checked }))} className="mt-1" />
            <span><span className="block text-sm font-semibold text-slate-900">Deduct extra short break</span><span className="mt-1 block text-xs leading-5 text-slate-500">Uses each employee&apos;s shift break allowance.</span></span>
          </label>
          <label className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-white p-4">
            <input type="checkbox" checked={form.lunchDeductionEnabled} onChange={(e) => setForm((p) => ({ ...p, lunchDeductionEnabled: e.target.checked }))} className="mt-1" />
            <span><span className="block text-sm font-semibold text-slate-900">Deduct extra lunch</span><span className="mt-1 block text-xs leading-5 text-slate-500">Uses each employee&apos;s shift lunch allowance.</span></span>
          </label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Salary basis</span><Select value={form.pauseDeductionSalaryBasis} onChange={(e) => setForm((p) => ({ ...p, pauseDeductionSalaryBasis: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="BASE_SALARY">Base salary</option><option value="GROSS_SALARY">Gross salary excluding overtime</option><option value="MONTHLY_CTC">Monthly CTC</option></Select><span className="text-xs text-slate-500">Hourly rate = selected monthly amount ÷ payroll day basis ÷ 8 hours.</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Maximum pause deduction / day</span><input type="number" min={0} step="0.01" value={form.maxPauseDeductionPerDay} onChange={(e) => setNum("maxPauseDeductionPerDay", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">0 means no cap. A cap protects employees from an accidental long pause.</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Break grace (minutes)</span><input type="number" min={0} max={1440} value={form.breakGraceMinutes} onChange={(e) => setNum("breakGraceMinutes", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Lunch grace (minutes)</span><input type="number" min={0} max={1440} value={form.lunchGraceMinutes} onChange={(e) => setNum("lunchGraceMinutes", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Break calculation</span><Select value={form.breakDeductionMethod} onChange={(e) => setForm((p) => ({ ...p, breakDeductionMethod: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="HOURLY_RATE">Salary-based hourly rate</option><option value="FIXED_PER_MINUTE">Fixed amount per extra minute</option><option value="HALF_DAY_SALARY">Half-day salary deduction</option></Select>{form.breakDeductionMethod === "FIXED_PER_MINUTE" && <input type="number" min={0} step="0.01" value={form.breakFixedPerMinute} onChange={(e) => setNum("breakFixedPerMinute", e.target.value)} placeholder="Amount per minute" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" />}<span className="block text-xs leading-5 text-slate-500">{form.breakDeductionMethod === "HALF_DAY_SALARY" ? "Any chargeable extra break calculates 50% of the selected daily salary once that day, before the daily cap." : form.breakDeductionMethod === "FIXED_PER_MINUTE" ? "Only chargeable minutes beyond the shift allowance and grace period use the amount per minute." : "Only chargeable minutes beyond the shift allowance and grace period use the selected salary-based hourly rate."}</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Lunch calculation</span><Select value={form.lunchDeductionMethod} onChange={(e) => setForm((p) => ({ ...p, lunchDeductionMethod: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="HOURLY_RATE">Salary-based hourly rate</option><option value="FIXED_PER_MINUTE">Fixed amount per extra minute</option><option value="HALF_DAY_SALARY">Half-day salary deduction</option></Select>{form.lunchDeductionMethod === "FIXED_PER_MINUTE" && <input type="number" min={0} step="0.01" value={form.lunchFixedPerMinute} onChange={(e) => setNum("lunchFixedPerMinute", e.target.value)} placeholder="Amount per minute" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" />}</label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Deduction start date</span><input type="date" value={form.pauseDeductionStartDate} max={form.pauseDeductionEndDate || undefined} onChange={(e) => setForm((p) => ({ ...p, pauseDeductionStartDate: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">Inclusive. Leave blank for no start limit.</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Deduction end date</span><input type="date" value={form.pauseDeductionEndDate} min={form.pauseDeductionStartDate || undefined} onChange={(e) => setForm((p) => ({ ...p, pauseDeductionEndDate: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">Inclusive. Leave blank for no end limit.</span></label>
        </div>
        <div className="mt-4 rounded-2xl border border-amber-200 bg-white/80 p-4 text-xs leading-5 text-amber-950"><strong>Payroll rule:</strong> no deduction is created while an attendance session is still open. The final amount appears in payroll preview, payslip deductions and the employee&apos;s daily audit.</div>
      </section>

      <section className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm" aria-labelledby="pause-alert-heading">
        <h2 id="pause-alert-heading" className="text-lg font-semibold text-slate-950">Break &amp; lunch overdue alerts</h2>
        <p className="mt-1 text-xs leading-5 text-slate-600">For employees who forget to end a break or lunch. Uses each shift&apos;s allowance.</p>
        <label className="mt-4 flex items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" checked={form.pauseOverdueAlertEnabled} onChange={(e) => setForm((p) => ({ ...p, pauseOverdueAlertEnabled: e.target.checked }))} />
          Ring and notify when break or lunch time is over
        </label>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Remind every (minutes)</span><input type="number" min={1} max={120} value={form.pauseOverdueRepeatMinutes} onChange={(e) => setNum("pauseOverdueRepeatMinutes", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">Time between repeat reminders.</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Maximum repeat reminders</span><input type="number" min={0} max={12} value={form.pauseOverdueMaxReminders} onChange={(e) => setNum("pauseOverdueMaxReminders", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">Sent after the first &quot;time is over&quot; alert.</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Alert HR after (minutes over)</span><input type="number" min={0} max={480} value={form.pauseOverdueEscalateMinutes} onChange={(e) => setNum("pauseOverdueEscalateMinutes", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">0 means HR is not alerted.</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Auto end after (minutes over)</span><input type="number" min={0} max={480} value={form.pauseAutoEndMinutes} onChange={(e) => setNum("pauseAutoEndMinutes", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">0 means off. When on, the system ends the pause and work time starts counting again, even if the person has not returned.</span></label>
        </div>
      </section>

      {false && <section className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_32px_-24px_rgba(15,23,42,0.22)]" aria-labelledby="shoot-policy-heading">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-violet-600 p-2.5 text-white"><CheckCircle2 className="h-5 w-5" /></div>
          <div>
            <h2 id="shoot-policy-heading" className="text-lg font-semibold text-slate-950">Shoot time, travel records & recovery leave</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">Employees submit shoot time, recorded travel time and company expenses separately after the shoot. Only shoot overtime is considered for payroll. Recovery leave becomes available only when the approved return journey crosses the threshold below.</p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Recovery leave threshold (hours)</span><input type="number" min={1} max={48} step={0.5} value={Number(form.shootRecoveryThresholdMinutes) / 60} onChange={(e) => setNum("shootRecoveryThresholdMinutes", String(Number(e.target.value || 12) * 60))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">Default: 12 hours. If the employee returns the next day and total travel + shoot time reaches this limit, the employee can claim a full-day recovery leave.</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Shoot OT multiplier</span><input type="number" min={0} max={5} step={0.25} value={form.shootOtMultiplier} onChange={(e) => setNum("shootOtMultiplier", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><span className="text-xs text-slate-500">Example: 1.5 means 150% of the employee hourly rate.</span></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">OT salary basis</span><Select value={form.shootOtSalaryBasis} onChange={(e) => setForm((p) => ({ ...p, shootOtSalaryBasis: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="BASE_SALARY">Base salary</option><option value="MONTHLY_CTC">Monthly CTC</option></Select><span className="text-xs text-slate-500">Hourly rate = selected monthly salary ÷ working days per month ÷ 8 hours.</span></label>
          <div className="space-y-2 text-sm text-slate-700"><label className="flex items-center gap-2"><input type="checkbox" checked={form.shootRecoveryEnabled} onChange={(e) => setForm((p) => ({ ...p, shootRecoveryEnabled: e.target.checked }))} /> Enable recovery leave eligibility</label></div>
        </div>
        <div className="mt-5 rounded-2xl border border-violet-200 bg-white/80 p-4 text-xs leading-5 text-violet-950"><strong>Employee-friendly explanation:</strong> Travel time is recorded for the settlement and does not create overtime pay. Approved food, room and transport claims move as reimbursement. Recovery Leave remains a separate eligibility option.</div>
      </section>}

    </form>
    <section id="overtime-policy" className={`${PANEL} mx-auto w-full max-w-[1240px]`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-violet-600 p-2.5 text-white shadow-sm"><Clock className="h-5 w-5" /></div>
          <div>
            <h2 className="text-lg font-semibold text-slate-950">Overtime eligibility by shift</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">Set when overtime becomes eligible for each existing shift. The buffer after shift end is excluded. An employee must finish the regular shift, submit a request, receive approval, and complete a separate OT punch session before OT is included in payroll.</p>
          </div>
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">Times shown in IST</span>
      </div>
      {overtimeShiftsLoading ? <div className="mt-5 space-y-3" aria-busy="true" aria-label="Loading overtime shifts">{Array.from({ length: 3 }, (_, index) => <div key={index} className="skeleton-shimmer h-20 rounded-2xl" />)}</div> : overtimeShifts.length === 0 ? <div className="mt-5 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No shifts configured yet. Add a shift first, then set its OT eligibility time here.</div> : <div className="mt-5 space-y-3">{overtimeShifts.map((shift) => <div key={shift.id} className="grid grid-cols-1 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_240px_auto]">
        <div>
          <p className="font-semibold text-slate-900">{shift.name}</p>
          <p className="mt-1 text-xs text-slate-500">{shift.flexiblePunching ? "Flexible shift · no fixed-clock OT start" : `Regular shift · ${formatTime(shift.startTime)}–${formatTime(shift.endTime)}`}</p>
        </div>
        <label className="block space-y-1.5 text-sm font-medium text-slate-700">
          <span>OT eligible from</span>
          <input lang="en-US" aria-label={`OT eligible from for ${shift.name}`} type="time" value={shift.overtimeStartTime || ""} disabled={Boolean(shift.flexiblePunching)} onChange={(e) => updateOvertimeShiftTime(shift.id, e.target.value)} className="h-[54px] w-full rounded-[16px] border border-[#d9deed] bg-[#f6f7fc] px-4 text-base font-medium text-[#111b35] shadow-none transition focus:border-indigo-400 focus:outline-none focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-100 disabled:text-slate-400" />
          <span className="block text-[11px] font-normal leading-4 text-slate-500">{shift.flexiblePunching ? "Fixed OT start is unavailable for flexible shifts." : "Employees can request OT from this time. Approval is still required."}</span>
        </label>
        <button type="button" disabled={Boolean(shift.flexiblePunching) || !shift.overtimeStartTime || savingOvertimeShiftId !== null} onClick={() => void saveOvertimeShift(shift)} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
          {savingOvertimeShiftId === shift.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {savingOvertimeShiftId === shift.id ? "Saving…" : "Save shift rule"}
        </button>
      </div>)}</div>}
      <div className="mt-4 grid gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-4 text-xs leading-5 text-violet-950 sm:grid-cols-[auto_1fr]">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white text-violet-700"><Clock className="h-4 w-4" /></span>
        <p><strong>Example:</strong> for a 09:00 AM–06:00 PM shift, set 07:00 PM. The 06:00–07:00 PM buffer is not overtime. A late regular punch-out without an approved request and separate OT punches remains attendance only.</p>
      </div>
    </section>
    <TravelAllowanceSettings />
    </div>
  );
}

function PolicyOverview({ form, weeklyOff }: { form: typeof DEFAULTS; weeklyOff: string }) {
  const location = form.geofenceStrict ? "Office only" : "Anywhere";
  const device = form.deviceConflictAlertEnabled ? "Duplicate alerts on" : "Duplicate alerts off";
  const pause = form.breakDeductionEnabled || form.lunchDeductionEnabled ? "Extra pause deductions on" : "Pause deductions off";
  const cycle = `${form.payrollCycleStartDay} → ${form.payrollCycleEndDay === 31 ? "last day" : form.payrollCycleEndDay}`;
  const weeklyOffLabel = weeklyOff === "0" ? "Sunday off" : `${weeklyOff.split(",").filter(Boolean).length} weekly off day(s)`;
  const cards = [
    { icon: CalendarDays, label: "Payroll cycle", value: cycle, hint: `${form.payrollDayBasis.replace(/_/g, " ")} · ${weeklyOffLabel}`, tone: "indigo" },
    { icon: MapPin, label: "Punch location", value: location, hint: form.allowWfh ? "WFH is allowed" : "WFH is off", tone: "emerald" },
    { icon: Smartphone, label: "Device security", value: device, hint: form.deviceConflictAutoBlock ? "Auto-block enabled" : "HR review workflow", tone: "violet" },
    { icon: WalletCards, label: "Break & lunch", value: pause, hint: form.pauseDeductionSalaryBasis.replace(/_/g, " "), tone: "amber" },
  ] as const;
  return <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Policy summary">{cards.map(({ icon: Icon, label, value, hint, tone }) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_32px_-24px_rgba(15,23,42,0.22)]"><div className="flex items-center gap-3"><span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${tone === "indigo" ? "bg-indigo-50 text-indigo-600" : tone === "emerald" ? "bg-emerald-50 text-emerald-600" : tone === "violet" ? "bg-violet-50 text-violet-600" : "bg-amber-50 text-amber-700"}`}><Icon className="h-5 w-5" /></span><div className="min-w-0"><p className="truncate text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p><p className="truncate text-sm font-bold text-slate-900">{value}</p><p className="truncate text-[11px] text-slate-500">{hint}</p></div></div></div>)}</section>;
}

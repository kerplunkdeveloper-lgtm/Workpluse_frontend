"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { Employee } from "@/types";
import { employeesApi, branchesApi, departmentsApi, shiftsApi, notificationsApi, orgApi } from "@/lib/api";
import { formatCurrency, roleLabel, unwrapList } from "@/lib/utils";
import { formatHoursWords, shiftLengthMinutes } from "@/components/attendance/attendanceUtils";
import { Users, Search, Eye, Trash2, Plus, Mail, Loader2, UserX, UserCheck, Send, FileSpreadsheet, Megaphone, KeyRound, Download, Settings2, Check } from "lucide-react";
import { toast } from "sonner";

import { confetti } from "@/lib/confetti";
import EmployeeProfileModal from "./EmployeeProfileModal";
import EmployeeProfileFields from "./EmployeeProfileFields";
import {
  EMPTY_PROFILE,
  firstErrorKey,
  toProfilePayload,
  validateProfile,
  BLOOD_GROUPS,
  type EmployeeProfileValues,
  type ProfileErrors,
} from "@/lib/employeeProfile";
import dynamic from "next/dynamic";

// Loaded on demand: pulls in the Excel parser, which most visits never need.
const BulkImportModal = dynamic(() => import("./BulkImportModal"), { ssr: false });
import ProfilePhotoPicker from "@/components/profile/ProfilePhotoPicker";
import Pagination from "@/components/ui/Pagination";
import Select from "@/components/ui/Select";
import Modal from "@/components/ui/Modal";
import PhoneInput, { toE164, validatePhone, type CountryCode } from "@/components/ui/PhoneInput";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import { usePublishAssistantContext } from "@/lib/assistantContext";

const PROFILE_FIELD_OPTIONS = [
  ["gender", "Gender", "Personal details"], ["bloodGroup", "Blood group", "Personal details"], ["maritalStatus", "Marital status", "Personal details"],
  ["dateOfBirth", "Date of birth", "Personal details"], ["dateOfJoining", "Date of joining", "Employment"], ["designation", "Designation", "Employment"],
  ["employmentType", "Employment type", "Employment"], ["branchId", "Branch", "Employment"], ["departmentId", "Department", "Employment"], ["shiftId", "Shift", "Employment"],
  ["address", "Address", "Personal details"], ["emergencyContactName", "Emergency contact name", "Emergency contact"], ["emergencyContactPhone", "Emergency contact phone", "Emergency contact"],
  ["personalEmail", "Personal email", "Contact"], ["bankName", "Bank name", "Payroll"], ["bankAccountNumber", "Bank account number", "Payroll"], ["bankIfsc", "IFSC code", "Payroll"], ["ctc", "Annual CTC", "Payroll"],
] as const;

export default function EmployeeDirectory() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [resendingInviteId, setResendingInviteId] = useState<string | null>(null);
  const { user, role: viewerRole, refreshUser } = useAuth();
  const [hrRolesAccess, setHrRolesAccess] = useState(true);
  useEffect(() => { if (viewerRole === "MANAGER" || viewerRole === "HR") orgApi.get().then((res) => setHrRolesAccess(res?.data?.hrAccess?.ROLES !== false)).catch(() => setHrRolesAccess(true)); }, [viewerRole]);
  const canManageAccess = viewerRole === "SUPER_ADMIN" || viewerRole === "COMPANY_ADMIN" || ((viewerRole === "MANAGER" || viewerRole === "HR") && hrRolesAccess);
  const canManageCompanyAdmins = viewerRole === "SUPER_ADMIN" || viewerRole === "COMPANY_ADMIN";
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingAction, setPendingAction] = useState<"DEACTIVATE" | "ACTIVATE" | "DELETE" | null>(null);
  const [updating, setUpdating] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState({ departmentId: "", branchId: "", shiftId: "", role: "", status: "", loginAccess: "" });
  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const setFilter = (key: keyof typeof filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [totalEmployees, setTotalEmployees] = useState(0);
  const designationOptions = Array.from(new Set(employees.map((employee) => employee.designation?.trim()).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b));

  // Profile & Documents Modal State
  const [selectedEmployeeForProfile, setSelectedEmployeeForProfile] = useState<Employee | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [avatarViewerEmployee, setAvatarViewerEmployee] = useState<Employee | null>(null);
  // Deep link from the company chart: /employees?profile=<employee id> opens that person's profile once.
  const deepLinkHandled = useRef(false);
  useEffect(() => {
    if (deepLinkHandled.current || employees.length === 0 || typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("profile");
    if (!id) { deepLinkHandled.current = true; return; }
    const match = employees.find((row) => row.id === id);
    deepLinkHandled.current = true;
    if (match) { setSelectedEmployeeForProfile(match); setProfileModalOpen(true); }
  }, [employees]);
  // While a profile is open, "this employee" in the AI Assistant means that person.
  usePublishAssistantContext(profileModalOpen && selectedEmployeeForProfile ? { view: "Employee profile", employeeId: selectedEmployeeForProfile.id, employeeName: `${selectedEmployeeForProfile.firstName || ""} ${selectedEmployeeForProfile.lastName || ""}`.trim() } : null);
  const [avatarDownloading, setAvatarDownloading] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const canExport = viewerRole === "SUPER_ADMIN" || viewerRole === "COMPANY_ADMIN";
  const canManageProfileRequirements = viewerRole === "SUPER_ADMIN" || viewerRole === "COMPANY_ADMIN" || viewerRole === "MANAGER" || viewerRole === "HR";
  const [mandatoryProfileFields, setMandatoryProfileFields] = useState<string[]>([]);
  const [profileRequirementsOpen, setProfileRequirementsOpen] = useState(false);
  const [savingProfileRequirements, setSavingProfileRequirements] = useState(false);

  const downloadEmployeeAvatar = async () => {
    if (!avatarViewerEmployee?.avatarUrl) return;
    setAvatarDownloading(true);
    try {
      let blob: Blob;
      let fileName = `${avatarViewerEmployee.employeeCode || avatarViewerEmployee.firstName || "employee"}-avatar`;
      try {
        const response = await employeesApi.downloadAvatar(avatarViewerEmployee.id);
        blob = response.data;
        const disposition = response.headers?.["content-disposition"] || "";
        const match = disposition.match(/filename="?([^";]+)"?/i);
        if (match?.[1]) fileName = match[1];
      } catch {
        // Older public avatar URLs do not have an S3 storage key. Preserve
        // download support for those records without bypassing the secure API
        // for private employee photos.
        const response = await fetch(avatarViewerEmployee.avatarUrl);
        if (!response.ok) throw new Error("Avatar download failed");
        blob = await response.blob();
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName.includes(".") ? fileName : `${fileName}.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Employee avatar downloaded");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not download employee avatar");
    } finally {
      setAvatarDownloading(false);
    }
  };

  useEffect(() => {
    if (!canManageProfileRequirements) return;
    orgApi.get().then((res) => setMandatoryProfileFields(res?.data?.mandatoryProfileFields || [])).catch(() => setMandatoryProfileFields([]));
  }, [canManageProfileRequirements]);

  const saveProfileRequirements = async () => {
    setSavingProfileRequirements(true);
    try {
      await orgApi.update({ mandatoryProfileFields });
      toast.success("Mandatory profile fields saved");
      setProfileRequirementsOpen(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not save mandatory profile fields");
    } finally {
      setSavingProfileRequirements(false);
    }
  };

  // Exports exactly what the filters above show (all pages), as a CSV that opens in Excel.
  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await employeesApi.exportCsv({
        status: filters.status || undefined,
        departmentId: filters.departmentId || undefined,
        branchId: filters.branchId || undefined,
      });
      if (!res?.success || !res.data) throw new Error(res?.message || "Export failed");
      const file = res.data;
      const blob = new Blob(["﻿" + file.content], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.fileName;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${file.rowCount} employee${file.rowCount === 1 ? "" : "s"}.${file.truncated ? " The list was capped at 5,000." : ""}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not export the directory.");
    } finally {
      setExporting(false);
    }
  };


  // Create / Invite Employee Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [inviteMode, setInviteMode] = useState<"INVITE" | "MANUAL">("INVITE");
  const [form, setForm] = useState<EmployeeProfileValues>(EMPTY_PROFILE);
  const [formErrors, setFormErrors] = useState<ProfileErrors>({});
  const setField = (key: keyof EmployeeProfileValues, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    // Clear the message as soon as the person starts fixing that field.
    setFormErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [employeeCode, setEmployeeCode] = useState("");
  const [nextEmployeeCode, setNextEmployeeCode] = useState("");
  const [loadingNextEmployeeCode, setLoadingNextEmployeeCode] = useState(false);
  const [role, setRole] = useState("EMPLOYEE");
  const [showCreateDepartment, setShowCreateDepartment] = useState(false);
  const [newDepartmentName, setNewDepartmentName] = useState("");
  const [creatingDepartment, setCreatingDepartment] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastTitle, setBroadcastTitle] = useState("");
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [companyAdminCountryCode, setCompanyAdminCountryCode] = useState<CountryCode>("+91");

  const loadData = async () => {
    setLoading(true);
    try {
      const [empRes, brRes, deptRes, shiftRes] = await Promise.allSettled([
        employeesApi.list({
          page,
          limit: pageSize,
          search: searchQuery || undefined,
          departmentId: filters.departmentId || undefined,
          branchId: filters.branchId || undefined,
          shiftId: filters.shiftId || undefined,
          role: filters.role || undefined,
          status: filters.status || undefined,
          loginAccess: filters.loginAccess || undefined,
        }),
        branchesApi.list(),
        departmentsApi.list(),
        shiftsApi.list(),
      ]);

      if (empRes.status === "fulfilled") {
        setEmployees(unwrapList(empRes.value));
        setTotalPages(empRes.value?.totalPages || 1);
        setTotalEmployees(empRes.value?.total || unwrapList(empRes.value).length);
      }
      if (brRes.status === "fulfilled") {
        setBranches(unwrapList(brRes.value));
      }
      if (deptRes.status === "fulfilled") {
        setDepartments(unwrapList(deptRes.value));
      }
      if (shiftRes.status === "fulfilled") {
        setShifts(unwrapList(shiftRes.value));
      }
    } catch (err) {
      console.error("Failed to load employees:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [page, pageSize, filters]);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      loadData();
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);


  const handleBroadcast = async () => {
    const title = broadcastTitle.trim();
    const message = broadcastMessage.trim();
    if (!title || !message) {
      toast.error("Title and message are required");
      return;
    }
    if (!window.confirm(`Send "${title}" to every active user in your organization?`)) return;

    setSendingBroadcast(true);
    try {
      const res = await notificationsApi.broadcast({ title, message });
      if (res?.success) {
        toast.success(res.message);
        setBroadcastOpen(false);
        setBroadcastTitle("");
        setBroadcastMessage("");
      } else {
        toast.error(res?.message || "Could not send notification");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Could not send notification");
    } finally {
      setSendingBroadcast(false);
    }
  };

  const openAddModal = (mode: "INVITE" | "MANUAL") => {
    setInviteMode(mode);
    setFormErrors({});
    // Pre-pick the workspace defaults so the common case is one less click; the person can still change them.
    setForm((current) => ({
      ...current,
      branchId: current.branchId || branches[0]?.id || "",
      departmentId: current.departmentId || departments[0]?.id || "",
      shiftId: current.shiftId || shifts[0]?.id || "",
    }));
    setModalOpen(true);
  };

  useEffect(() => {
    if (!modalOpen || role === "COMPANY_ADMIN") {
      setNextEmployeeCode("");
      return;
    }
    let cancelled = false;
    setLoadingNextEmployeeCode(true);
    employeesApi.nextCode({ role, dateOfJoining: form.dateOfJoining || undefined })
      .then((res) => {
        if (!cancelled) setNextEmployeeCode(res?.data?.employeeCode || "");
      })
      .catch(() => {
        if (!cancelled) setNextEmployeeCode("");
      })
      .finally(() => {
        if (!cancelled) setLoadingNextEmployeeCode(false);
      });
    return () => { cancelled = true; };
  }, [modalOpen, role, form.dateOfJoining]);

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = role === "COMPANY_ADMIN"
      ? validateProfile(form, { skip: (Object.keys(EMPTY_PROFILE) as (keyof EmployeeProfileValues)[]).filter((key) => key !== "email") })
      : validateProfile(form);
    if (role === "COMPANY_ADMIN") {
      const phoneError = validatePhone(form.phone, companyAdminCountryCode, true);
      if (phoneError) errors.phone = phoneError;
    }
    const badPassword = inviteMode === "MANUAL" && role !== "COMPANY_ADMIN" && password.trim().length < 8;
    setFormErrors(errors);
    setPasswordError(badPassword ? "Temporary password must be at least 8 characters" : "");
    const firstKey = firstErrorKey(errors);
    if (firstKey || badPassword) {
      toast.error("Please fix the highlighted fields.");
      const target = firstKey ? `emp-${firstKey}` : "emp-password";
      document.querySelector<HTMLElement>(`[data-field="${target}"] input, [data-field="${target}"] select, [data-field="${target}"] button`)?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      // Blank PAN, UAN and ESI go through as empty, which the server stores as "not provided".
      const payload = {
        ...toProfilePayload(form),
        ...(role === "COMPANY_ADMIN" ? { phone: toE164(companyAdminCountryCode, form.phone) } : {}),
        employeeCode: employeeCode.trim() || undefined,
        role,
      };
      const res =
        inviteMode === "INVITE"
          ? await employeesApi.inviteEmployee(payload)
          : await employeesApi.create({ ...payload, password: password.trim() });

      if (res?.success) {
        const createdId = res.data?.id || res.employee?.id;
        if (photoFile && createdId) {
          try {
            await employeesApi.uploadAvatar(createdId, photoFile);
          } catch (err: any) {
            toast.error(err.response?.data?.message || "Employee saved, but the photo did not upload.");
          }
        }
        if (inviteMode === "INVITE") {
          if (res.emailDelivery?.success) {
            toast.success(`Employee created; Resend accepted the credentials for ${payload.email}.`);
          } else {
            toast.error(`Employee created, but credentials could not be emailed to ${payload.email}. Retry from the employee row.`);
          }
        } else {
          toast.success("Employee onboarded and account credentials created!");
        }
        confetti({ particleCount: 60, spread: 60 });
        setModalOpen(false);
        // Reset form, keeping nothing from this employee.
        setForm(EMPTY_PROFILE);
        setFormErrors({});
        setPassword("");
        setEmployeeCode("");
        setNextEmployeeCode("");
        setPhotoFile(null);
        loadData();
      } else {
        toast.error(res?.message || "Failed to add employee");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to add employee");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateDepartment = async () => {
    const departmentName = newDepartmentName.trim();
    if (!departmentName) {
      toast.error("Enter a department name first.");
      return;
    }
    setCreatingDepartment(true);
    try {
      const res = await departmentsApi.create({ name: departmentName });
      if (!res?.success) {
        toast.error(res?.message || "Could not create department");
        return;
      }
      const created = res.data;
      setDepartments((current) => [created, ...current]);
      setField("departmentId", created.id);
      setNewDepartmentName("");
      setShowCreateDepartment(false);
      toast.success(`${departmentName} department created and selected.`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Could not create department");
    } finally {
      setCreatingDepartment(false);
    }
  };

  const filteredEmployees = employees;
  const canEditEmployee = (emp: Employee) =>
    canManageAccess || (viewerRole === "MANAGER" && (emp.user?.role || "EMPLOYEE") === "EMPLOYEE");
  const isCompanyAdminAccount = (emp: Employee) => emp.user?.role === "COMPANY_ADMIN" || emp.user?.role === "SUPER_ADMIN";

  const updateEmployeeFromTable = async (employeeId: string, payload: Record<string, unknown>, message: string) => {
    try {
      const res = await employeesApi.update(employeeId, payload);
      if (res?.success === false) throw new Error(res?.message || "Could not update employee");
      setEmployees((current) => current.map((row) => (row.id === employeeId ? { ...row, ...res.data } : row)));
      toast.success(message);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not update employee");
    }
  };

  // The signed-in user's own row can never be selected (you cannot lock yourself out).
  const isSelectable = (emp: Employee) => canManageAccess && emp.userId !== user?.id;
  const selectableOnPage = filteredEmployees.filter(isSelectable);
  const selectedOnPage = selectableOnPage.filter((e) => selectedIds.has(e.id));
  const allSelected = selectableOnPage.length > 0 && selectedOnPage.length === selectableOnPage.length;
  const someSelected = selectedOnPage.length > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected;
  }, [someSelected]);

  // Selection belongs to the rows on screen, so reset it when they change.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [page, pageSize, searchQuery, filters]);

  useEffect(() => {
    if (pendingAction) cancelDeleteRef.current?.focus();
  }, [pendingAction]);

  const toggleOne = (id: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelectedIds(allSelected ? new Set() : new Set(selectableOnPage.map((e) => e.id)));

  const selectedEmployees = filteredEmployees.filter((e) => selectedIds.has(e.id));

  const isLoginOn = (e: Employee) => e.status !== "INACTIVE" && e.status !== "TERMINATED";
  const activeSelected = selectedEmployees.filter(isLoginOn);
  const inactiveSelected = selectedEmployees.filter((e) => e.status === "INACTIVE");
  const dialogTargets = pendingAction === "ACTIVATE" ? inactiveSelected : pendingAction === "DELETE" ? selectedEmployees : activeSelected;

  const closeDialog = () => {
    if (!updating) setPendingAction(null);
  };

  const confirmAction = async () => {
    if (!pendingAction || dialogTargets.length === 0) return;
    setUpdating(true);
    try {
      if (pendingAction === "DELETE") {
        const ids = dialogTargets.map((e) => e.id);
        const res = await employeesApi.bulkDelete(ids);
        const result = res?.data || {};
        if ((result.deletedCount || 0) > 0) {
          toast.success(`Deleted ${result.deletedCount} employee${result.deletedCount === 1 ? "" : "s"} successfully.`);
        }
        (result.failed || []).forEach((f: { name?: string; reason: string }) =>
          toast.warning(`${f.name ? f.name + ": " : ""}${f.reason}`),
        );
      } else {
        const res = await employeesApi.bulkSetAccess(
          dialogTargets.map((e) => e.id),
          pendingAction,
        );
        const result = res?.data || {};
        if ((result.changedCount || 0) > 0) {
          const verb = pendingAction === "ACTIVATE" ? "Reactivated" : "Deactivated";
          toast.success(`${verb} ${result.changedCount} employee${result.changedCount === 1 ? "" : "s"}.`);
        }
        (result.failed || []).forEach((f: { name?: string; reason: string }) =>
          toast.warning(`${f.name ? f.name + ": " : ""}${f.reason}`),
        );
      }
      setSelectedIds(new Set());
      setPendingAction(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Operation could not be completed. Please try again.");
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Add Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Users className="w-7 h-7 text-indigo-600" />
            Employees
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage organization members, assign branches, departments, shifts, and configure compensation
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setBroadcastOpen(true)}
            className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm font-semibold text-sm flex items-center gap-2 transition"
          >
            <Megaphone className="w-4 h-4" />
            Notify all
          </button>
          <button
            onClick={() => setImportModalOpen(true)}
            className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm font-semibold text-sm flex items-center gap-2 transition"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Import Excel
          </button>
          {canExport && (
            <button
              onClick={handleExport}
              disabled={exporting}
              className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm font-semibold text-sm flex items-center gap-2 transition disabled:opacity-60"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-indigo-600" />}
              Export CSV
            </button>
          )}

          {canManageAccess && (
            <button
              onClick={() => openAddModal("INVITE")}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm flex items-center gap-2 shadow-sm shadow-indigo-600/25 transition"
            >
              <Mail className="w-4 h-4" />
              Invite new joiner
            </button>
          )}

          <button
            onClick={() => openAddModal("MANUAL")}
            className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm font-semibold text-sm flex items-center gap-2 transition"
          >
            <Plus className="w-4 h-4" />
            Add manually
          </button>
        </div>
      </div>

      {canManageProfileRequirements && (
        <section className="overflow-hidden rounded-3xl border border-indigo-100 bg-gradient-to-br from-white to-indigo-50/50 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
            <div className="flex items-start gap-3"><span className="rounded-2xl bg-indigo-100 p-3 text-indigo-700"><Settings2 className="h-5 w-5" /></span><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-indigo-600">Profile policy</p><h2 className="mt-1 text-lg font-bold text-slate-950">Mandatory employee fields</h2><p className="mt-1 text-xs text-slate-500">Choose which profile fields HR must complete when adding or updating workforce employees.</p></div></div>
            <button type="button" onClick={() => setProfileRequirementsOpen((open) => !open)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-500">{profileRequirementsOpen ? "Hide options" : "Configure fields"}</button>
          </div>
          {profileRequirementsOpen && <div className="border-t border-indigo-100 bg-white/80 p-5 sm:p-6"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{PROFILE_FIELD_OPTIONS.map(([key, label, group]) => { const checked = mandatoryProfileFields.includes(key); return <label key={key} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition ${checked ? "border-indigo-200 bg-indigo-50/70" : "border-slate-200 bg-white hover:border-indigo-200"}`}><input type="checkbox" checked={checked} onChange={() => setMandatoryProfileFields((current) => checked ? current.filter((field) => field !== key) : [...current, key])} className="mt-0.5 h-4 w-4 accent-indigo-600" /><span className="min-w-0"><span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">{label}{checked && <Check className="h-3.5 w-3.5 text-indigo-600" />}</span><span className="text-[11px] text-slate-500">{group}</span></span></label>; })}</div><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-[11px] text-slate-500">Configured by HR, Managers, Company Admin, or Super Admin. Gender is available under Personal details.</p><button type="button" onClick={() => void saveProfileRequirements()} disabled={savingProfileRequirements} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50">{savingProfileRequirements && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Save mandatory fields</button></div></div>}
        </section>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs" role="search" aria-label="Search and filter employees">
        <div className="flex items-center gap-3 px-1">
          <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search employees by name, designation, code, email..."
            aria-label="Search employees"
            className="w-full border-none bg-transparent py-1.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
          />
          {(searchQuery || activeFilterCount > 0) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setFilters({ departmentId: "", branchId: "", shiftId: "", role: "", status: "", loginAccess: "" });
                setPage(1);
              }}
              className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-bold text-indigo-600 transition hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
            >
              Clear all
            </button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 px-1 pt-3">
          {(
            [
              { key: "departmentId", label: "Department", all: "All departments", options: departments.map((d: any) => ({ value: d.id, text: d.name })) },
              { key: "branchId", label: "Branch", all: "All branches", options: branches.map((b: any) => ({ value: b.id, text: b.name })) },
              { key: "shiftId", label: "Shift", all: "All shifts", options: shifts.map((sh: any) => ({ value: sh.id, text: sh.name })) },
              {
                key: "role",
                label: "Role",
                all: "All roles",
                options: [
                  { value: "EMPLOYEE", text: "Employee" },
                  { value: "HR", text: "HR" },
                  { value: "MANAGER", text: "Manager" },
                  { value: "COMPANY_ADMIN", text: "Company admin" },
                ],
              },
              {
                key: "status",
                label: "Status",
                all: "All statuses",
                options: [
                  { value: "ACTIVE", text: "Active" },
                  { value: "PROBATION", text: "Probation" },
                  { value: "NOTICE_PERIOD", text: "Notice period" },
                  { value: "INACTIVE", text: "Inactive (login off)" },
                  { value: "TERMINATED", text: "Terminated" },
                ],
              },
              {
                key: "loginAccess",
                label: "Login access",
                all: "Any login access",
                options: [
                  { value: "ON", text: "Login on" },
                  { value: "OFF", text: "Login off (deactivated)" },
                ],
              },
            ] as const
          ).map((f) => (
            <Select
              key={f.key}
              value={filters[f.key]}
              onChange={(e) => setFilter(f.key, e.target.value)}
              aria-label={`Filter by ${f.label.toLowerCase()}`}
              className={`rounded-xl border px-3 py-2 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-100 ${
                filters[f.key]
                  ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
              }`}
            >
              <option value="">{f.all}</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.text}
                </option>
              ))}
            </Select>
          ))}
          <p className="ml-auto text-[11px] text-slate-500" aria-live="polite">
            {totalEmployees} {totalEmployees === 1 ? "employee" : "employees"}
            {activeFilterCount > 0 ? ` · ${activeFilterCount} filter${activeFilterCount === 1 ? "" : "s"} on` : ""}
          </p>
        </div>
      </div>

      {canManageAccess && selectedEmployees.length > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3"
        >
          <p className="text-sm font-semibold text-indigo-900" aria-live="polite">
            {selectedEmployees.length} selected
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
            >
              Clear selection
            </button>
            {inactiveSelected.length > 0 && (
              <button
                type="button"
                onClick={() => setPendingAction("ACTIVATE")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Reactivate login ({inactiveSelected.length})
              </button>
            )}
            {activeSelected.length > 0 && (
              <button
                type="button"
                onClick={() => setPendingAction("DEACTIVATE")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-50 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-600 cursor-pointer"
              >
                <UserX className="h-3.5 w-3.5" />
                Deactivate login ({activeSelected.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setPendingAction("DELETE")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-500 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete selected ({selectedEmployees.length})
            </button>
          </div>
        </div>
      )}

      <datalist id="employee-designation-options">
        {designationOptions.map((designation) => <option key={designation} value={designation} />)}
      </datalist>
      {/* Directory Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-max min-w-[1800px] table-fixed text-left text-[13px] text-slate-700">
            <colgroup>
              {canManageAccess && <col className="w-[52px]" />}
              <col className="w-[250px]" />
              <col className="w-[100px]" />
              <col className="w-[220px]" />
              <col className="w-[220px]" />
              <col className="w-[220px]" />
              <col className="w-[160px]" />
              <col className="w-[185px]" />
              <col className="w-[140px]" />
              <col className="w-[170px]" />
              <col className="w-[220px]" />
            </colgroup>
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200 font-semibold">
              <tr>
                {canManageAccess && (
                  <th className="w-10 py-3.5 pl-4 pr-0">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      disabled={selectableOnPage.length === 0}
                      aria-label="Select all employees on this page"
                      className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600"
                    />
                  </th>
                )}
                <th className="py-3.5 px-4 whitespace-nowrap">Employee</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Code</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Blood group</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Designation</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Department</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Branch</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Shift</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Salary (Annual)</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Role</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap w-[220px] min-w-[220px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <>
                  {[...Array(6)].map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-200 shrink-0" />
                          <div className="space-y-1.5">
                            <div className="h-3.5 w-28 bg-slate-200 rounded" />
                            <div className="h-2.5 w-36 bg-slate-100 rounded" />
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <div className="h-3 w-16 bg-slate-200 rounded" />
                      </td>
                      <td className="py-4 px-4">
                        <div className="h-3 w-20 bg-slate-200 rounded" />
                      </td>
                      <td className="py-4 px-4">
                        <div className="h-3 w-16 bg-slate-200 rounded" />
                      </td>
                      <td className="py-4 px-4">
                        <div className="h-3 w-20 bg-slate-200 rounded" />
                      </td>
                      <td className="py-4 px-4">
                        <div className="h-5 w-16 bg-slate-100 rounded-full" />
                      </td>
                      <td className="py-4 px-4">
                        <div className="h-5 w-14 bg-emerald-50 rounded-full" />
                      </td>
                      <td className="py-4 px-4 text-right">
                        <div className="h-4 w-12 bg-slate-200 rounded ml-auto" />
                      </td>
                    </tr>
                  ))}
                </>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={canManageAccess ? 11 : 10} className="text-center py-12 text-slate-500">
                    No employees matching search criteria.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr
                    key={emp.id}
                    className={`transition group ${selectedIds.has(emp.id) ? "bg-indigo-50/60" : "hover:bg-slate-50/80"}`}
                  >
                    {canManageAccess && (
                      <td className="w-10 py-3.5 pl-4 pr-0">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(emp.id)}
                          onChange={() => toggleOne(emp.id)}
                          disabled={!isSelectable(emp)}
                          title={isSelectable(emp) ? undefined : "You cannot deactivate your own account"}
                          aria-label={`Select ${emp.firstName} ${emp.lastName || ""}`.trim()}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                        />
                      </td>
                    )}
                    <td className="py-3.5 px-4 align-top">
                      <div
                        onClick={() => {
                          setSelectedEmployeeForProfile(emp);
                          setProfileModalOpen(true);
                        }}
                        className="flex min-w-0 cursor-pointer items-center gap-3"
                      >
                        <button
                          type="button"
                          className="shrink-0 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                          onClick={(event) => {
                            event.stopPropagation();
                            if (emp.avatarUrl) setAvatarViewerEmployee(emp);
                          }}
                          disabled={!emp.avatarUrl}
                          title={emp.avatarUrl ? "View employee avatar" : "No avatar uploaded"}
                          aria-label={emp.avatarUrl ? `View ${emp.firstName}'s avatar` : `${emp.firstName} has no avatar`}
                        >
                          <AuthenticatedImage
                            src={emp.avatarUrl}
                            alt={`${emp.firstName} ${emp.lastName || ""}`}
                            className="w-8 h-8 rounded-full object-cover shadow-xs group-hover:ring-2 group-hover:ring-indigo-400/40 transition"
                            fallback={(
                              <div className="w-8 h-8 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shadow-xs group-hover:ring-2 group-hover:ring-indigo-400/40 transition">
                                {emp.firstName?.[0] || "E"}
                              </div>
                            )}
                          />
                        </button>
                         <div className="min-w-0">
                           <p className="whitespace-nowrap font-semibold text-slate-900 group-hover:text-indigo-600 transition">
                            {emp.firstName} {emp.lastName || ""}
                          </p>
                           <p className="max-w-[190px] truncate text-xs text-slate-500" title={emp.user?.email || emp.phone || "-"}>{emp.user?.email || emp.phone || "-"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap py-3.5 px-4 font-mono text-[13px] font-medium text-indigo-700">
                      {isCompanyAdminAccount(emp) ? <span className="font-sans text-slate-400">—</span> : emp.employeeCode}
                    </td>
                    <td className="whitespace-nowrap py-3.5 px-4 text-slate-600">
                      {isCompanyAdminAccount(emp) ? <span className="text-slate-400">—</span> : canEditEmployee(emp) ? (
                        <Select
                          value={emp.bloodGroup || ""}
                          aria-label="Employee blood group"
                          onChange={(e) => void updateEmployeeFromTable(emp.id, { bloodGroup: e.target.value || null }, "Blood group updated")}
                          className="max-w-[140px] bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-800"
                        >
                          <option value="">Not provided</option>
                          {BLOOD_GROUPS.map((group) => <option key={group.value} value={group.value}>{group.label}</option>)}
                        </Select>
                      ) : emp.bloodGroup?.replace("_POSITIVE", "+").replace("_NEGATIVE", "-") || <span className="text-slate-400">Not provided</span>}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      {isCompanyAdminAccount(emp) ? <span className="text-slate-400">—</span> : canEditEmployee(emp) ? (
                        <input
                          value={emp.designation || ""}
                          list="employee-designation-options"
                          placeholder="Select or enter"
                          aria-label="Employee designation"
                          onChange={(e) => setEmployees((current) => current.map((row) => row.id === emp.id ? { ...row, designation: e.target.value } : row))}
                          onBlur={(e) => {
                            const value = e.target.value.trim();
                            void updateEmployeeFromTable(emp.id, { designation: value || null }, "Designation updated");
                          }}
                          className="w-[150px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                        />
                      ) : emp.designation || <span className="text-slate-400">Not assigned</span>}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      {isCompanyAdminAccount(emp) ? <span className="text-slate-400">—</span> : canEditEmployee(emp) ? (
                        <Select
                          value={emp.departmentId || ""}
                          aria-label="Employee department"
                          onChange={(e) => void updateEmployeeFromTable(emp.id, { departmentId: e.target.value || null }, "Department updated")}
                          className="max-w-[160px] bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-800"
                        >
                          <option value="">No department</option>
                          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                        </Select>
                      ) : emp.department?.name || "-"}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      <Select
                        value={emp.branchId || ""}
                        onChange={(e) => {
                          const next = e.target.value;
                          employeesApi
                            .update(emp.id, { branchId: next || null })
                            .then((res) => {
                              if (res?.success !== false) {
                                toast.success("Branch updated");
                                loadData();
                              } else toast.error(res?.message || "Could not set branch");
                            })
                            .catch((err) => toast.error(err.response?.data?.message || "Could not set branch"));
                        }}
                        className="max-w-[160px] bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-800"
                      >
                        <option value="">No branch</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="whitespace-nowrap py-3.5 px-4 text-slate-500">
                      {isCompanyAdminAccount(emp) ? <span className="text-slate-400">—</span> : emp.shift ? (
                        <>
                          <span>{emp.shift.name || "General Shift"}</span>
                          {emp.shift.flexiblePunching && (
                            <span className="mt-0.5 block text-[11px] font-semibold text-indigo-600">
                              {formatHoursWords(Number(emp.shift.totalWorkingMinutes) > 0 ? Number(emp.shift.totalWorkingMinutes) : (shiftLengthMinutes(emp.shift.startTime, emp.shift.endTime) || 0))}/day
                            </span>
                          )}
                        </>
                      ) : "General Shift"}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      {isCompanyAdminAccount(emp) ? <span className="text-slate-400">—</span> : emp.salaryStructure?.annualCtc ? (
                        <>
                          <span className="font-semibold tabular-nums">{formatCurrency(emp.salaryStructure.annualCtc)}</span>
                          {emp.salaryStructure.monthlyCtc && (
                            <span className="block text-[11px] text-slate-400 tabular-nums">
                              {formatCurrency(emp.salaryStructure.monthlyCtc)} / month
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-400">Not set</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                        {roleLabel(emp.user?.role || "EMPLOYEE")}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          emp.status === "ACTIVE" || emp.status === "PROBATION"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : emp.status === "NOTICE_PERIOD"
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {emp.status}
                      </span>
                      {emp.user?.isActive === false && (
                        <span className="ml-1.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border bg-rose-50 text-rose-700 border-rose-200">
                          Login off
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap w-[116px] min-w-[116px]">
                      <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEmployeeForProfile(emp);
                            setProfileModalOpen(true);
                          }}
                          className="group inline-flex items-center justify-center h-9 w-9 rounded-xl bg-indigo-50/70 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200/80 hover:border-indigo-600 shadow-2xs hover:shadow-indigo-500/20 hover:shadow-sm transition-all duration-150 active:scale-95 cursor-pointer"
                          title="View Employee Profile & Manage Documents"
                        >
                          <Eye className="w-4 h-4 text-indigo-500 group-hover:text-white transition-colors duration-150" />
                        </button>
                        {canManageAccess && (emp.user as any)?.mustChangePassword && (
                          <button
                            type="button"
                            disabled={resendingInviteId === emp.id}
                            onClick={async () => {
                              setResendingInviteId(emp.id);
                              try {
                                await employeesApi.resendInvite(emp.id);
                                toast.success(`Credentials resent to ${emp.user?.email || "the employee"}.`);
                              } catch (error: any) {
                                toast.error(error?.response?.data?.message || "Credentials could not be resent.");
                              } finally {
                                setResendingInviteId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 h-8 px-2.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-800 disabled:opacity-50 cursor-pointer active:scale-95 transition"
                            title="Resend temporary credentials"
                          >
                            {resendingInviteId === emp.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5 shrink-0" />}
                            <span>Resend</span>
                          </button>
                        )}
                        {canManageAccess && (
                          emp.userId !== user?.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedIds(new Set([emp.id]));
                                setPendingAction("DELETE");
                              }}
                              className="group inline-flex items-center justify-center h-9 w-9 rounded-xl border border-rose-200/80 bg-rose-50/50 hover:bg-rose-600 text-rose-600 hover:text-white shadow-2xs hover:shadow-rose-500/20 hover:shadow-sm transition-all duration-150 active:scale-95 cursor-pointer"
                              title={`Delete ${emp.firstName} ${emp.lastName || ""}`}
                            >
                              <Trash2 className="w-4 h-4 text-rose-500 group-hover:text-white transition-colors duration-150" />
                            </button>
                          ) : (
                            <span className="w-9 shrink-0" aria-hidden="true" />
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          totalPages={totalPages}
          total={totalEmployees}
          pageSize={pageSize}
          noun="employees"
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>

      {/* Notify all employees */}
      {broadcastOpen && (
        <Modal>
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900 mb-1">Notify all employees</h3>
            <p className="text-xs text-slate-500 mb-4">
              Sends an in-app notification to every active user in your organization.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Title *</label>
                <input
                  type="text"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  maxLength={120}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Message *</label>
                <textarea
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  maxLength={1000}
                  rows={4}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBroadcastOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingBroadcast}
                onClick={handleBroadcast}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {sendingBroadcast ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Megaphone className="w-3.5 h-3.5" />}
                Send to everyone
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Add Employee Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="mx-auto my-4 w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8">
            <h3 className="text-base font-semibold text-slate-900 mb-1">
              {inviteMode === "INVITE" ? "Invite Employee via Email" : "Add New Workforce Member"}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              {inviteMode === "INVITE"
                ? "Auto-generates temporary access credentials and emails them to the employee."
                : "Directly provisions an account with custom credentials and role assignment."}
            </p>

            {/* Mode Switcher Tabs */}
            <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200 mb-4">
              <button
                type="button"
                onClick={() => setInviteMode("INVITE")}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  inviteMode === "INVITE"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                Email Invite (Auto Credentials)
              </button>
              <button
                type="button"
                onClick={() => setInviteMode("MANUAL")}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  inviteMode === "MANUAL"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                Manual Provisioning
              </button>
            </div>

            {inviteMode === "INVITE" && (
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 mb-4 flex items-start gap-2.5">
                {/* <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" /> */}
                <p className="text-xs text-indigo-900 leading-relaxed">
                  Clocked will generate a secure temporary password and email it to the employee with their company sign-in link. They must change password upon first login.
                </p>
              </div>
            )}

            <form onSubmit={handleCreateEmployee} className="space-y-4">
              <ProfilePhotoPicker
                size="md"
                initials={form.firstName?.[0] || "E"}
                hint="Add profile photo"
                onFile={(file) => setPhotoFile(file)}
              />

              {inviteMode === "MANUAL" && (
                <div data-field="emp-password">
                  <label htmlFor="emp-password" className="block text-[13px] font-medium text-slate-700 mb-1">Login password {role === "COMPANY_ADMIN" ? <span className="font-normal text-slate-400">(optional)</span> : "*"}</label>
                  <input
                    id="emp-password"
                    type="text"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setPasswordError("");
                    }}
                    placeholder={role === "COMPANY_ADMIN" ? "Leave blank to generate one" : "At least 8 characters"}
                    aria-invalid={!!passwordError}
                    className={`w-full bg-white border rounded-xl p-2.5 text-xs font-mono text-slate-900 focus:outline-none ${passwordError ? "border-rose-400" : "border-slate-200 focus:border-indigo-500"}`}
                  />
                  {passwordError && <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600">{passwordError}</p>}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {role !== "COMPANY_ADMIN" && <div>
                  <label htmlFor="emp-code" className="block text-[13px] font-medium text-slate-700 mb-1">
                    Employee / HR ID <span className="font-normal text-slate-400">(auto if blank)</span>
                  </label>
                  <input
                    id="emp-code"
                    type="text"
                    value={employeeCode}
                    onChange={(e) => setEmployeeCode(e.target.value)}
                    placeholder="Auto: KM001"
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    {loadingNextEmployeeCode
                      ? "Finding next available ID..."
                      : nextEmployeeCode
                        ? <>Next available: <span className="font-mono font-semibold text-indigo-700">{nextEmployeeCode}</span> (leave blank to auto-use)</>
                        : "Leave blank to generate automatically"}
                  </p>
                </div>}
                <div>
                  <label htmlFor="emp-role" className="block text-[13px] font-medium text-slate-700 mb-1">System Role *</label>
                  <Select
                    id="emp-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="EMPLOYEE">Employee</option>
                    <option value="HR">HR</option>
                    <option value="MANAGER">Manager / Branch Head</option>
                    {canManageCompanyAdmins && <option value="FINANCE_PAYROLL_ADMIN">Finance / Payroll Admin</option>}
                    {canManageCompanyAdmins && <option value="DEPARTMENT_MANAGER">Department Manager</option>}
                    {canManageCompanyAdmins && <option value="TEAM_LEADER">Team Leader</option>}
                    {canManageCompanyAdmins && <option value="COMPANY_ADMIN">Company admin</option>}
                  </Select>
                </div>
              </div>

              {role === "COMPANY_ADMIN" ? (
                <div className="space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Company Admin account</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-600">Name, email and phone are required. Branch is optional. Company Admin accounts do not punch in and are excluded from attendance and payroll.</p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-[13px] font-medium text-slate-700">First name (optional)<input value={form.firstName} onChange={(e) => setField("firstName", e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs" /></label>
                    <label className="block text-[13px] font-medium text-slate-700">Last name (optional)<input value={form.lastName} onChange={(e) => setField("lastName", e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs" /></label>
                    <label className="block text-[13px] font-medium text-slate-700">Email ID *<input type="email" value={form.email} onChange={(e) => setField("email", e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs" required /></label>
                    <label className="block text-[13px] font-medium text-slate-700">Phone number *<PhoneInput id="company-admin-phone" value={form.phone} onChange={(digits) => setField("phone", digits)} countryCode={companyAdminCountryCode} onCountryCodeChange={setCompanyAdminCountryCode} error={formErrors.phone} required /></label>
                    <label className="block text-[13px] font-medium text-slate-700 sm:col-span-2">Branch <Select value={form.branchId} onChange={(e) => setField("branchId", e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs"><option value="">No branch / organization-wide</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select></label>
                  </div>
                </div>
              ) : <EmployeeProfileFields
                values={form}
                errors={formErrors}
                onChange={setField}
                branches={branches}
                departments={departments}
                shifts={shifts}
                designations={designationOptions}
                renderDepartment={() => (
                  <div>
                    <div className="mb-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setShowCreateDepartment((value) => !value)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        {showCreateDepartment ? "Choose existing" : "+ Create new"}
                      </button>
                    </div>
                    {showCreateDepartment ? (
                      <div className="flex gap-1.5">
                        <input
                          value={newDepartmentName}
                          onChange={(e) => setNewDepartmentName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleCreateDepartment();
                            }
                          }}
                          placeholder="e.g. Engineering"
                          maxLength={100}
                          className="min-w-0 flex-1 bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCreateDepartment()}
                          disabled={creatingDepartment}
                          className="px-2.5 rounded-xl bg-indigo-600 text-white disabled:opacity-50"
                          title="Create department"
                        >
                          {creatingDepartment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    ) : (
                      <Select
                        id="emp-departmentId"
                        value={form.departmentId}
                        onChange={(e) => setField("departmentId", e.target.value)}
                        aria-invalid={!!formErrors.departmentId}
                        className={`w-full bg-white border rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none ${formErrors.departmentId ? "border-rose-400" : "border-slate-200 focus:border-indigo-500"}`}
                      >
                        <option value="">Select department...</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>
                )}
              />}


              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition flex items-center gap-2"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : inviteMode === "INVITE" ? (
                    <Send className="w-3.5 h-3.5" />
                  ) : null}
                  {inviteMode === "INVITE" ? "Send Email Invitation" : role === "COMPANY_ADMIN" ? "Create Company Admin" : "Create Employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

            {/* Bulk Import Modal */}
      {importModalOpen && (
        <BulkImportModal
          isOpen={importModalOpen}
          onClose={() => setImportModalOpen(false)}
          onSuccess={() => {
            loadData();
          }}
          branches={branches}
          departments={departments}
          shifts={shifts}
        />
      )}

      {/* Employee Profile & Documents Modal */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={closeDialog}
          onKeyDown={(e) => e.key === "Escape" && closeDialog()}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="access-dialog-title"
            aria-describedby="access-dialog-desc"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                  pendingAction === "ACTIVATE"
                    ? "bg-emerald-50 text-emerald-600"
                    : pendingAction === "DELETE"
                    ? "bg-rose-100 text-rose-600"
                    : "bg-amber-50 text-amber-600"
                }`}
              >
                {pendingAction === "ACTIVATE" ? (
                  <UserCheck aria-hidden="true" className="h-5 w-5" />
                ) : pendingAction === "DELETE" ? (
                  <Trash2 aria-hidden="true" className="h-5 w-5" />
                ) : (
                  <UserX aria-hidden="true" className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0">
                <h2 id="access-dialog-title" className="text-base font-semibold text-slate-900">
                  {pendingAction === "ACTIVATE"
                    ? `Reactivate ${dialogTargets.length} login${dialogTargets.length === 1 ? "" : "s"}?`
                    : pendingAction === "DELETE"
                    ? `Delete ${dialogTargets.length} employee${dialogTargets.length === 1 ? "" : "s"}?`
                    : `Deactivate ${dialogTargets.length} login${dialogTargets.length === 1 ? "" : "s"}?`}
                </h2>
                <p id="access-dialog-desc" className="mt-1 text-sm leading-6 text-slate-600">
                  {pendingAction === "ACTIVATE"
                    ? "They will be able to sign in again, and each one uses a seat on your plan."
                    : pendingAction === "DELETE"
                    ? "This will remove the employee from the active directory and deactivate their account. Their seat will be freed up on your plan. Historical payroll, attendance, and tax records are securely preserved for audit compliance."
                    : "They will not be able to sign in, and anyone already signed in is locked out on their next action. All records are kept, and you can reactivate them at any time."}
                </p>
              </div>
            </div>
            <ul className="mt-4 max-h-36 space-y-1 overflow-y-auto rounded-2xl bg-slate-50 p-3 text-xs text-slate-700">
              {dialogTargets.map((e) => (
                <li key={e.id} className="flex justify-between gap-3">
                  <span className="truncate font-semibold">{`${e.firstName} ${e.lastName || ""}`.trim()}</span>
                  <span className="shrink-0 font-mono text-slate-500">{e.employeeCode}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end gap-2">
              <button
                ref={cancelDeleteRef}
                type="button"
                onClick={closeDialog}
                disabled={updating}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmAction}
                disabled={updating}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 ${
                  pendingAction === "ACTIVATE"
                    ? "bg-emerald-600 hover:bg-emerald-500 focus-visible:outline-emerald-600"
                    : "bg-rose-600 hover:bg-rose-500 focus-visible:outline-rose-600"
                }`}
              >
                {updating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {updating ? "Saving" : pendingAction === "ACTIVATE" ? "Reactivate" : pendingAction === "DELETE" ? `Delete ${dialogTargets.length === 1 ? "employee" : `${dialogTargets.length} employees`}` : "Deactivate"}
              </button>
            </div>
          </div>
        </div>
      )}

      {avatarViewerEmployee && (
        <Modal
          title={`${avatarViewerEmployee.firstName} ${avatarViewerEmployee.lastName || ""}`.trim()}
          description="Employee avatar"
          size="sm"
          onClose={() => setAvatarViewerEmployee(null)}
          footer={(
            <>
              <button type="button" onClick={() => setAvatarViewerEmployee(null)} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Close
              </button>
              <button type="button" onClick={() => void downloadEmployeeAvatar()} disabled={avatarDownloading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
                {avatarDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {avatarDownloading ? "Downloading…" : "Download avatar"}
              </button>
            </>
          )}
        >
          <div className="flex justify-center rounded-2xl bg-slate-50 p-5">
            <AuthenticatedImage
              src={avatarViewerEmployee.avatarUrl}
              alt={`${avatarViewerEmployee.firstName} ${avatarViewerEmployee.lastName || ""}`}
              className="max-h-[55vh] w-full rounded-xl object-contain"
              fallback={<div className="flex h-64 w-full items-center justify-center rounded-xl bg-indigo-600 text-7xl font-bold text-white">{avatarViewerEmployee.firstName?.[0] || "E"}</div>}
            />
          </div>
        </Modal>
      )}

      {selectedEmployeeForProfile && (
        <EmployeeProfileModal
          employee={selectedEmployeeForProfile}
          isOpen={profileModalOpen}
          initialTab="DOCUMENTS"
          isCurrentUserAdmin
          canAddNewDocument={canManageAccess}
          // Admin and HR can edit profile details. HR is limited to plain employee accounts (the server enforces it too).
          canEdit={canManageAccess || (viewerRole === "MANAGER" && (selectedEmployeeForProfile.user?.role || "EMPLOYEE") === "EMPLOYEE")}
          canEditRole={canManageAccess}
          canEditCompanyAdminRole={canManageCompanyAdmins}
          branches={branches}
          departments={departments}
          shifts={shifts}
          designations={designationOptions}
          onDeleteEmployee={async (empToDelete) => {
            setProfileModalOpen(false);
            setSelectedEmployeeForProfile(null);
            setSelectedIds(new Set([empToDelete.id]));
            setPendingAction("DELETE");
          }}
          onEmployeeUpdated={(updated) => {
            setSelectedEmployeeForProfile(updated);
            setEmployees((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
            // A manager may edit their own employee record from the directory.
            // Refresh the session copy so the app header and profile page show the new name.
            if (updated.id === user?.employee?.id) void refreshUser();
          }}
          onClose={() => {
            setProfileModalOpen(false);
            setSelectedEmployeeForProfile(null);
          }}
        />
      )}
    </div>
  );
}

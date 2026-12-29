"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { EmployeeExit, Employee, Branch } from "@/types";
import { offboardingApi, employeesApi, branchesApi, orgApi, OffboardingEditDetailsPayload } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

/** Readable pipeline status: who has to act next while a resignation is pending. */
const exitStatusLabel = (status: string, exitType?: string) =>
  status === "SETTLED" && exitType === "RESIGNATION" ? "RELIEVED" :
  status === "SETTLED" ? "SEPARATED" :
  status === "RESIGNED" ? "AWAITING HR" : status === "UNDER_HR_REVIEW" ? "AWAITING ADMIN" : status.replace(/_/g, " ");
const exitCompletionAction = (exitType: string) =>
  exitType === "TERMINATION" ? "Terminate" : exitType === "RESIGNATION" ? "Relieve" : "Separate";
import { formatDate } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { ArrowLeft, UserMinus, Plus, Clock, FileText, DollarSign, ShieldCheck, X, Loader2, Calculator, Printer, Award, ScrollText, MessageSquare, UserCheck, Palette, Pencil } from "lucide-react";
import { toast } from "sonner";
import Select from "@/components/ui/Select";
import Modal from "@/components/ui/Modal";
import { confirmDialog } from "@/components/ui/confirmDialog";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import OffboardingCommandCenter from "./OffboardingCommandCenter";
import RejoinedEmployees from "./RejoinedEmployees";

/** With an exitId the view is the full exit case page (/offboarding/<exitId>); without it, the exits list. */
export default function OffboardingView({ exitId: pageExitId, initialTab }: { exitId?: string; initialTab?: string } = {}) {
  const pageMode = Boolean(pageExitId);
  const { role } = useAuth();
  const isAdmin = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN" || role === "HR";
  const [exits, setExits] = useState<EmployeeExit[]>([]);
  const [loading, setLoading] = useState(true);

  // Selected Exit Detail Modal State
  const [selectedExit, setSelectedExit] = useState<EmployeeExit | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<
    "OVERVIEW" | "CLEARANCES" | "SETTLEMENT" | "INTERVIEW" | "DOCUMENTS"
  >("OVERVIEW");
  const [editDetailsOpen, setEditDetailsOpen] = useState(false);
  const [savingExitDetails, setSavingExitDetails] = useState(false);
  const [editExitForm, setEditExitForm] = useState({ resignationDate: "", preferredLastWorkingDate: "", approvedLastWorkingDate: "", noticePeriodDays: "30", reason: "", employeeComments: "", isNoticeWaived: false });

  // Initiate Exit Modal State
  const [initiateModalOpen, setInitiateModalOpen] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [initiateBranchFilter, setInitiateBranchFilter] = useState("ALL");
  const [initiateEmployeeId, setInitiateEmployeeId] = useState("");
  const [initiateExitType, setInitiateExitType] = useState<string>("RESIGNATION");
  const [initiateReason, setInitiateReason] = useState("");
  const [initiateComments, setInitiateComments] = useState("");
  const [initiateNoticeDays, setInitiateNoticeDays] = useState("30");
  const [initiateLwd, setInitiateLwd] = useState("");
  const [terminateImmediately, setTerminateImmediately] = useState(false);
  const [isSubmittingExit, setIsSubmittingExit] = useState(false);

  // Exit documents open on their own page: /offboarding/<exitId>/documents
  const router = useRouter();
  const [pageLoaded, setPageLoaded] = useState(false);
  const [rehireOpen, setRehireOpen] = useState(false);
  const [rehiring, setRehiring] = useState(false);
  const [rehireForm, setRehireForm] = useState({ email: "", designation: "", expectedJoinDate: "", proposedGrossMonthly: "" });
  const [customExitDocs, setCustomExitDocs] = useState<Array<{ id: string; name: string; title: string; subtitle?: string }>>([]);

  // HR Review Action State
  const [reviewAction, setReviewAction] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [approvedLwdInput, setApprovedLwdInput] = useState("");
  const [noticeDaysInput, setNoticeDaysInput] = useState("30");
  const [isNoticeWaivedInput, setIsNoticeWaivedInput] = useState(false);
  const [hrNotesInput, setHrNotesInput] = useState("");
  const [isReviewing, setIsReviewing] = useState(false);

  // Settlement Override Form State
  const [finalSalaryInput, setFinalSalaryInput] = useState("");
  const [overtimePayInput, setOvertimePayInput] = useState("");
  const [leaveEncashmentDaysInput, setLeaveEncashmentDaysInput] = useState("");
  const [lopDaysInput, setLopDaysInput] = useState("0");
  const [lopDeductionInput, setLopDeductionInput] = useState("");
  const [noticeShortfallDeductionInput, setNoticeShortfallDeductionInput] = useState("");
  const [assetRecoveryInput, setAssetRecoveryInput] = useState("");
  const [loanRecoveryInput, setLoanRecoveryInput] = useState("");
  const [statutoryDeductionsInput, setStatutoryDeductionsInput] = useState("");
  const [reimbursementsInput, setReimbursementsInput] = useState("");
  const [gratuityInput, setGratuityInput] = useState("0");
  const [otherEarningsInput, setOtherEarningsInput] = useState("0");
  const [otherDeductionsInput, setOtherDeductionsInput] = useState("0");
  const [isCalculatingSettlement, setIsCalculatingSettlement] = useState(false);
  // Disbursal pays the saved statement, so it waits until worksheet edits are saved.
  const [worksheetDirty, setWorksheetDirty] = useState(false);

  // Disburse & Terminate State
  const [disburseModalOpen, setDisburseModalOpen] = useState(false);
  const [paymentReferenceInput, setPaymentReferenceInput] = useState("");
  const [disburseRemarksInput, setDisburseRemarksInput] = useState("");
  const [isDisbursing, setIsDisbursing] = useState(false);

  // Exit Interview State
  const [reasonCategoryInput, setReasonCategoryInput] = useState("BETTER_OFFER");
  const [whatWeDidWellInput, setWhatWeDidWellInput] = useState("");
  const [whatCanWeImproveInput, setWhatCanWeImproveInput] = useState("");
  const [interviewNotesInput, setInterviewNotesInput] = useState("");
  const [managementScore, setManagementScore] = useState("5");
  const [cultureScore, setCultureScore] = useState("5");
  const [payScore, setPayScore] = useState("4");
  const [isSavingInterview, setIsSavingInterview] = useState(false);

  const loadExits = async () => {
    setLoading(true);
    try {
      const res = await offboardingApi.list();
      if (res?.success && res.data) {
        setExits(res.data);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to load exit pipeline");
    } finally {
      setLoading(false);
    }
  };

  const loadEmployees = async () => {
    try {
      const res = await employeesApi.list({ page: 1, limit: 500, status: "WORKING" });
      if (res?.success) {
        setEmployees((res.data || res.employees || []).filter((e: Employee) => e.status === "ACTIVE" || e.status === "PROBATION"));
      }
    } catch (err) {
      console.warn("Could not fetch active employees for dropdown:", err);
    }
  };

  const loadBranches = async () => {
    try {
      const res = await branchesApi.list();
      const data = Array.isArray(res) ? res : res?.data || res?.branches || [];
      setBranches(data);
    } catch (err) {
      console.warn("Could not fetch branches for offboarding filters:", err);
      setBranches([]);
    }
  };

  const filteredInitiateEmployees = useMemo(
    () => initiateBranchFilter === "ALL" ? employees : employees.filter((employee) => (employee.branchId || employee.branch?.id) === initiateBranchFilter),
    [employees, initiateBranchFilter],
  );

  useEffect(() => {
    loadExits();
  }, []);

  // Custom documents enabled in the template studio are listed with the standard four.
  useEffect(() => {
    orgApi.getExitDocumentTemplates()
      .then((res) => setCustomExitDocs((res?.data?.customTemplates || []).filter((item: any) => item?.enabled)))
      .catch(() => setCustomExitDocs([]));
  }, []);

  useEffect(() => {
    loadEmployees();
    loadBranches();
  }, []);

  const openExitDetails = async (exitId: string) => {
    try {
      const res = await offboardingApi.getById(exitId);
      if (res?.success && res.data) {
        const exit = res.data;
        setSelectedExit(exit);
        setApprovedLwdInput(
          exit.approvedLastWorkingDate
            ? exit.approvedLastWorkingDate.split("T")[0]
            : exit.preferredLastWorkingDate
            ? exit.preferredLastWorkingDate.split("T")[0]
            : ""
        );
        setNoticeDaysInput(String(exit.noticePeriodDays || 30));
        setIsNoticeWaivedInput(Boolean(exit.isNoticeWaived));
        setHrNotesInput(exit.hrNotes || "");
        setWorksheetDirty(false);

        // Set settlement defaults if available
        if (exit.finalSettlement) {
          setFinalSalaryInput(String(exit.finalSettlement.finalSalaryPayable ?? 0));
          setOvertimePayInput(String(exit.finalSettlement.overtimePay ?? 0));
          setLeaveEncashmentDaysInput(String(exit.finalSettlement.leaveEncashmentDays || 0));
          setLopDaysInput(String(exit.finalSettlement.lopDays || 0));
          setLopDeductionInput(String(exit.finalSettlement.lopDeduction || 0));
          setNoticeShortfallDeductionInput(String(exit.finalSettlement.noticeShortfallDeduction || 0));
          setAssetRecoveryInput(String(exit.finalSettlement.assetRecoveryAmount || 0));
          setLoanRecoveryInput(String(exit.finalSettlement.loanOrAdvanceRecovery || 0));
          setStatutoryDeductionsInput(String(exit.finalSettlement.statutoryDeductions || 0));
          setReimbursementsInput(String(exit.finalSettlement.pendingReimbursements || 0));
          setGratuityInput(String(exit.finalSettlement.gratuityOrBonus || 0));
          setOtherEarningsInput(String(exit.finalSettlement.otherEarnings || 0));
          setOtherDeductionsInput(String(exit.finalSettlement.otherDeductions || 0));
        } else {
          setFinalSalaryInput("");
          setOvertimePayInput("");
          setLeaveEncashmentDaysInput("");
          setLopDaysInput("0");
          setLopDeductionInput("");
          setNoticeShortfallDeductionInput("");
          setAssetRecoveryInput("");
          setLoanRecoveryInput("");
          setStatutoryDeductionsInput("");
          setReimbursementsInput("");
          setGratuityInput("0");
          setOtherEarningsInput("0");
          setOtherDeductionsInput("0");
        }

        // Set interview defaults
        if (exit.interview) {
          setReasonCategoryInput(exit.interview.reasonCategory || "BETTER_OFFER");
          setWhatWeDidWellInput(exit.interview.whatWeDidWell || "");
          setWhatCanWeImproveInput(exit.interview.whatCanWeImprove || "");
          setInterviewNotesInput(exit.interview.notes || "");
          if (exit.interview.feedbackRatings) {
            setManagementScore(String(exit.interview.feedbackRatings.managementRating || 5));
            setCultureScore(String(exit.interview.feedbackRatings.cultureRating || 5));
            setPayScore(String(exit.interview.feedbackRatings.payRating || 4));
          }
        }
      }
    } catch (err: any) {
      toast.error("Failed to load exit details");
    }
  };

  const handleInitiateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!initiateEmployeeId || !initiateReason) {
      toast.error("Please select an employee and state the reason");
      return;
    }

    if (initiateExitType === "TERMINATION" && terminateImmediately
      && !(await confirmDialog({ title: "Terminate immediately?", message: "This ends the employment without a notice period and starts the exit now.", confirmLabel: "Terminate" }))) return;

    setIsSubmittingExit(true);
    try {
      const res = await offboardingApi.initiate({
        employeeId: initiateEmployeeId,
        exitType: initiateExitType,
        reason: initiateReason,
        employeeComments: initiateComments,
        noticePeriodDays: Number(initiateNoticeDays) || 30,
        preferredLastWorkingDate: initiateLwd || undefined,
        terminateImmediately: initiateExitType === "TERMINATION" && terminateImmediately,
      });

      if (res?.success) {
        toast.success("Exit process initiated with department clearances");
        setInitiateModalOpen(false);
        setInitiateEmployeeId("");
        setInitiateReason("");
        setInitiateComments("");
        setTerminateImmediately(false);
        loadExits();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to initiate exit");
    } finally {
      setIsSubmittingExit(false);
    }
  };

  const handleReviewSubmit = async () => {
    if (!selectedExit) return;
    setIsReviewing(true);
    try {
      // HR forwards to an admin; only an admin approves or rejects.
      const action = isAdmin ? reviewAction : "FORWARD";
      const res = await offboardingApi.review(selectedExit.id, {
        action,
        approvedLastWorkingDate: approvedLwdInput || undefined,
        noticePeriodDays: Number(noticeDaysInput) || 30,
        isNoticeWaived: isNoticeWaivedInput,
        hrNotes: hrNotesInput,
      });

      if (res?.success) {
        toast.success(
          action === "FORWARD"
            ? "Forwarded to admin for approval"
            : action === "APPROVE"
              ? "Resignation approved & notice active"
              : "Resignation rejected",
        );
        setHrNotesInput("");
        if (res.data?.id) setSelectedExit((current) => current ? { ...current, ...res.data } : res.data);
        void loadExits();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to record HR review");
    } finally {
      setIsReviewing(false);
    }
  };

  const handleClearanceChange = async (clearanceId: string, status: any, recoveryAmount: number, remarks: string) => {
    if (!selectedExit) return;
    try {
      const res = await offboardingApi.updateClearance(selectedExit.id, clearanceId, {
        status,
        recoveryAmount,
        remarks,
      });
      if (res?.success) {
        toast.success("Clearance updated");
        // Refresh the case only; reloading the forms would discard unsaved notes and worksheet figures.
        const fresh = await offboardingApi.getById(selectedExit.id);
        if (fresh?.success && fresh.data) setSelectedExit(fresh.data);
        loadExits();
      }
    } catch (err: any) {
      toast.error("Failed to update clearance");
    }
  };

  const handleCalculateSettlement = async () => {
    if (!selectedExit) return;
    setIsCalculatingSettlement(true);
    try {
      const res = await offboardingApi.calculateSettlement(selectedExit.id, {
        finalSalaryPayable: finalSalaryInput !== "" ? Number(finalSalaryInput) : undefined,
        overtimePay: overtimePayInput !== "" ? Number(overtimePayInput) : undefined,
        leaveEncashmentDays: leaveEncashmentDaysInput ? Number(leaveEncashmentDaysInput) : undefined,
        lopDays: lopDaysInput ? Number(lopDaysInput) : undefined,
        lopDeduction: lopDeductionInput ? Number(lopDeductionInput) : undefined,
        noticeShortfallDeduction: noticeShortfallDeductionInput ? Number(noticeShortfallDeductionInput) : undefined,
        assetRecoveryAmount: assetRecoveryInput ? Number(assetRecoveryInput) : undefined,
        loanOrAdvanceRecovery: loanRecoveryInput ? Number(loanRecoveryInput) : undefined,
        statutoryDeductions: statutoryDeductionsInput ? Number(statutoryDeductionsInput) : undefined,
        pendingReimbursements: reimbursementsInput ? Number(reimbursementsInput) : undefined,
        gratuityOrBonus: gratuityInput ? Number(gratuityInput) : undefined,
        otherEarnings: otherEarningsInput ? Number(otherEarningsInput) : undefined,
        otherDeductions: otherDeductionsInput ? Number(otherDeductionsInput) : undefined,
      });

      if (res?.success) {
        toast.success("Full & Final settlement updated");
        openExitDetails(selectedExit.id);
        loadExits();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Settlement calculation error");
    } finally {
      setIsCalculatingSettlement(false);
    }
  };

  const handleCompleteExit = async () => {
    if (!selectedExit) return;
    setIsDisbursing(true);
    try {
      const res = await offboardingApi.completeExit(selectedExit.id, {
        ...(selectedExit.finalSettlement
          ? { paymentReference: paymentReferenceInput.trim(), expectedNetPayable: Number(selectedExit.finalSettlement.netPayable) }
          : { skipSettlement: true }),
        remarks: disburseRemarksInput,
      });

      if (res?.success) {
        toast.success(selectedExit.finalSettlement
          ? selectedExit.exitType === "TERMINATION" ? "Settlement disbursed and employee terminated" : selectedExit.exitType === "RESIGNATION" ? "Settlement disbursed and employee relieved" : "Settlement disbursed and separation completed"
          : selectedExit.exitType === "TERMINATION" ? "Employee terminated without final settlement" : selectedExit.exitType === "RESIGNATION" ? "Employee relieved without final settlement" : "Employee separation completed without final settlement");
        setDisburseModalOpen(false);
        openExitDetails(selectedExit.id);
        loadExits();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Exit completion failed");
    } finally {
      setIsDisbursing(false);
    }
  };

  const handleSaveInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExit) return;
    setIsSavingInterview(true);
    try {
      const res = await offboardingApi.saveInterview(selectedExit.id, {
        reasonCategory: reasonCategoryInput,
        feedbackRatings: {
          managementRating: Number(managementScore),
          cultureRating: Number(cultureScore),
          payRating: Number(payScore),
        },
        whatWeDidWell: whatWeDidWellInput,
        whatCanWeImprove: whatCanWeImproveInput,
        notes: interviewNotesInput,
      });

      if (res?.success) {
        toast.success("Exit interview saved");
        openExitDetails(selectedExit.id);
      }
    } catch (err: any) {
      toast.error("Failed to save exit interview");
    } finally {
      setIsSavingInterview(false);
    }
  };

  // Exit case page: load the case and open the requested tab.
  useEffect(() => {
    if (!pageExitId) return;
    void openExitDetails(pageExitId).then(() => {
      if (initialTab === "DOCUMENTS" || initialTab === "SETTLEMENT" || initialTab === "CLEARANCES" || initialTab === "INTERVIEW") setActiveDetailTab(initialTab);
    }).finally(() => setPageLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageExitId]);

  const openRehire = () => {
    if (!selectedExit) return;
    const old = selectedExit.employee as any;
    const oldEmail = String(old?.user?.email || "");
    setRehireForm({
      email: oldEmail.endsWith("@deleted.workpulse.local") ? "" : oldEmail,
      designation: old?.designation || "",
      expectedJoinDate: "",
      proposedGrossMonthly: old?.salaryStructure?.monthlyCtc ? String(Math.round(Number(old.salaryStructure.monthlyCtc))) : "",
    });
    setRehireOpen(true);
  };

  const submitRehire = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedExit) return;
    const salary = Number(rehireForm.proposedGrossMonthly);
    if (!rehireForm.expectedJoinDate) return void toast.error("Choose the new joining date.");
    if (!Number.isFinite(salary) || salary <= 0) return void toast.error("Enter a gross monthly salary greater than zero.");
    setRehiring(true);
    try {
      const res = await offboardingApi.rehire(selectedExit.id, { email: rehireForm.email.trim() || undefined, designation: rehireForm.designation.trim() || undefined, expectedJoinDate: rehireForm.expectedJoinDate, proposedGrossMonthly: salary });
      toast.success(res?.message || "Rehire invitation created.");
      setRehireOpen(false);
      router.push("/onboarding");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not start the rehire.");
    } finally {
      setRehiring(false);
    }
  };

  const closeExit = () => {
    if (pageMode) router.push("/offboarding");
    else setSelectedExit(null);
  };

  const openDocumentsModal = (type: string) => {
    if (!selectedExit) return;
    router.push(`/offboarding/${selectedExit.id}/documents?type=${encodeURIComponent(type)}`);
  };

  const openEditExitDetails = () => {
    if (!selectedExit) return;
    setEditExitForm({
      resignationDate: selectedExit.resignationDate?.split("T")[0] || "",
      preferredLastWorkingDate: selectedExit.preferredLastWorkingDate?.split("T")[0] || "",
      approvedLastWorkingDate: (selectedExit.approvedLastWorkingDate || selectedExit.preferredLastWorkingDate)?.split("T")[0] || "",
      noticePeriodDays: String(selectedExit.noticePeriodDays ?? 30),
      reason: selectedExit.reason || "",
      employeeComments: selectedExit.employeeComments || "",
      isNoticeWaived: Boolean(selectedExit.isNoticeWaived),
    });
    setEditDetailsOpen(true);
  };

  const handleEditExitSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedExit) return;
    const isPendingReview = ["RESIGNED", "UNDER_HR_REVIEW"].includes(selectedExit.status);
    setSavingExitDetails(true);
    try {
      const payload: OffboardingEditDetailsPayload = {
        reason: editExitForm.reason,
        employeeComments: editExitForm.employeeComments,
        noticePeriodDays: Number(editExitForm.noticePeriodDays),
      };
      if (isPendingReview) {
        payload.resignationDate = editExitForm.resignationDate;
        payload.preferredLastWorkingDate = editExitForm.preferredLastWorkingDate || null;
      } else {
        payload.approvedLastWorkingDate = editExitForm.approvedLastWorkingDate;
        payload.isNoticeWaived = editExitForm.isNoticeWaived;
      }
      const res = await offboardingApi.updateDetails(selectedExit.id, payload);
      if (!res?.success || !res.data) throw new Error("Could not update this exit case");
      setSelectedExit(res.data);
      setEditDetailsOpen(false);
      toast.success("Exit case details updated");
      void loadExits();
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to update exit details");
    } finally {
      setSavingExitDetails(false);
    }
  };

  return (
    <div className="space-y-6">
      {!pageMode && (
        <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 px-5 py-6 text-white shadow-[0_22px_60px_-28px_rgba(15,23,42,.55)] sm:px-8 sm:py-7">
          <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-indigo-500/30 blur-3xl" />
          <div className="pointer-events-none absolute bottom-[-8rem] left-1/3 h-56 w-56 rounded-full bg-violet-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[.2em] text-indigo-300">People operations · employee exits</p>
              <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-[-.04em] sm:text-4xl"><UserMinus className="h-8 w-8 text-indigo-300" />Offboarding</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">Manage every exit from the first request to the final settlement, with the next step always clear.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/offboarding/feedback" className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/15"><MessageSquare className="h-4 w-4" />Exit feedback</Link>
              {isAdmin && <Link href="/offboarding/templates" className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/15"><Palette className="h-4 w-4" />Document templates</Link>}
              <button type="button" onClick={() => setInitiateModalOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-950/30 transition hover:bg-indigo-400"><Plus className="h-4 w-4" />Start exit case</button>
            </div>
          </div>
          <div className="relative mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Awaiting review", value: exits.filter((exit) => ["RESIGNED", "UNDER_HR_REVIEW"].includes(exit.status)).length, text: "New requests" },
              { label: "Notice & clearances", value: exits.filter((exit) => ["NOTICE_PERIOD", "CLEARANCE_IN_PROGRESS"].includes(exit.status)).length, text: "In progress" },
              { label: "Settlement due", value: exits.filter((exit) => exit.status === "SETTLEMENT_CALCULATED").length, text: "Ready to pay" },
              { label: "Completed", value: exits.filter((exit) => ["SETTLED", "TERMINATED"].includes(exit.status)).length, text: "Closed exits" },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[.07] px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{item.label}</p>
                <div className="mt-1.5 flex items-end justify-between gap-2"><span className="text-2xl font-semibold leading-none tabular-nums text-white">{item.value}</span><span className="text-[10px] font-medium text-slate-400">{item.text}</span></div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!pageMode && <OffboardingCommandCenter
        exits={exits}
        branches={branches}
        loading={loading}
        onRefresh={() => { void loadExits(); }}
        onInitiate={() => setInitiateModalOpen(true)}
        onOpenExit={(exitId, tab) => router.push(`/offboarding/${exitId}${tab ? `?tab=${tab}` : ""}`)}
      />}
      {!pageMode && isAdmin && <RejoinedEmployees />}
      {pageMode && !selectedExit && (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {pageLoaded ? "This exit case could not be found." : "Loading exit case…"}
          {pageLoaded && <div className="mt-3"><Link href="/offboarding" className="font-semibold text-indigo-600 hover:underline">Back to offboarding</Link></div>}
        </div>
      )}
      {initiateModalOpen && (
        <Modal>
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-200">
                  <UserMinus className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Initiate Employee Separation</h3>
                  <p className="text-xs text-slate-500">Launch offboarding, notice period & clearances</p>
                </div>
              </div>

              <button
                onClick={() => setInitiateModalOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-600 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleInitiateSubmit} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Select Employee *</label>
                <Select
                  aria-label="Filter employees by branch"
                  value={initiateBranchFilter}
                  onChange={(e) => {
                    setInitiateBranchFilter(e.target.value);
                    if (e.target.value !== "ALL" && !employees.some((employee) => employee.id === initiateEmployeeId && (employee.branchId || employee.branch?.id) === e.target.value)) {
                      setInitiateEmployeeId("");
                    }
                  }}
                  className="mb-2 w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-rose-500"
                >
                  <option value="ALL">All branches</option>
                  {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </Select>
                <Select
                  value={initiateEmployeeId}
                  onChange={(e) => setInitiateEmployeeId(e.target.value)}
                  required
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-rose-500"
                >
                  <option value="">-- Choose active workforce member --</option>
                  {filteredInitiateEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstName} {emp.lastName || ""} ({emp.employeeCode}) • {emp.department?.name || "General"}
                    </option>
                  ))}
                </Select>
                {filteredInitiateEmployees.length === 0 && <p className="mt-1 text-[11px] text-rose-600">No active employees found in this branch.</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Exit Type</label>
                  <Select
                    value={initiateExitType}
                    onChange={(e) => setInitiateExitType(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
                  >
                    <option value="RESIGNATION">Voluntary Resignation</option>
                    <option value="TERMINATION">Involuntary Termination</option>
                    <option value="MUTUAL_SEPARATION">Mutual Separation</option>
                    <option value="RETIREMENT">Retirement</option>
                  </Select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Notice Days</label>
                  <input
                    type="number"
                    value={initiateNoticeDays}
                    onChange={(e) => setInitiateNoticeDays(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              {initiateExitType === "TERMINATION" && (
                <label className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={terminateImmediately}
                    onChange={(e) => setTerminateImmediately(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-rose-600"
                  />
                  <span>
                    <span className="block font-semibold text-rose-900">Terminate immediately (without notice period)</span>
                    <span className="block mt-0.5 text-rose-700">Effective today. The employee account is deactivated immediately; payroll and Full & Final settlement remain available for processing.</span>
                  </span>
                </label>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">Preferred Last Working Day (Optional)</label>
                <input
                  type="date"
                  value={initiateLwd}
                  onChange={(e) => setInitiateLwd(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Reason for Separation *</label>
                <textarea
                  value={initiateReason}
                  onChange={(e) => setInitiateReason(e.target.value)}
                  rows={2}
                  required
                  placeholder={initiateExitType === "TERMINATION" ? "Required: policy reason, misconduct, redundancy, etc." : "e.g. Better opportunity / Relocation / Education"}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Additional Notes (Optional)</label>
                <textarea
                  value={initiateComments}
                  onChange={(e) => setInitiateComments(e.target.value)}
                  rows={2}
                  placeholder="Handovers, successor details, or special agreements"
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setInitiateModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-semibold text-slate-700 hover:bg-slate-200 border border-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingExit}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm shadow-sm flex items-center gap-2 cursor-pointer"
                >
                  {isSubmittingExit && <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />}
                  {terminateImmediately && initiateExitType === "TERMINATION" ? "Terminate employee" : "Submit Separation Request"}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* ─── EXIT DETAIL DRAWER / MODAL ───────────────────────────────────────── */}
      {selectedExit && (
        <div className={pageMode ? "" : "fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6 overflow-y-auto"}>
          <div className={pageMode ? "w-full bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm flex flex-col" : "w-full max-w-5xl bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-2xl flex flex-col my-auto max-h-[94vh]"}>
            {/* Drawer Header */}
            <div className="shrink-0 p-6 bg-slate-50 border-b border-slate-200 relative">
              {pageMode ? (
                <Link href="/offboarding" className="mb-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
                  <ArrowLeft className="h-3.5 w-3.5" /> All exit cases
                </Link>
              ) : (
                <button
                  onClick={closeExit}
                  className="absolute top-5 right-5 p-2 rounded-xl bg-white hover:bg-rose-50 hover:text-rose-600 text-slate-500 border border-slate-200 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${pageMode ? "" : "pr-10"}`}>
                <div className="flex items-center gap-4">
                  <AuthenticatedImage
                    key={selectedExit.id}
                    src={selectedExit.employee?.avatarUrl}
                    alt={`${selectedExit.employee?.firstName || "Employee"} ${selectedExit.employee?.lastName || ""}`.trim()}
                    className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-md"
                    fallback={(
                      <div className="w-14 h-14 shrink-0 rounded-2xl bg-gradient-to-tr from-rose-600 to-amber-500 text-white font-bold text-2xl flex items-center justify-center shadow-md">
                        {selectedExit.employee?.firstName?.[0] || "E"}
                      </div>
                    )}
                  />
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-xl font-semibold text-slate-900">
                        {selectedExit.employee?.firstName} {selectedExit.employee?.lastName || ""}
                      </h2>
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                        {selectedExit.employee?.employeeCode}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                        {exitStatusLabel(selectedExit.status, selectedExit.exitType)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {selectedExit.employee?.department?.name || "General"} • Resigned: {formatDate(selectedExit.resignationDate)} • Reason: {selectedExit.reason}
                    </p>
                  </div>
                </div>

                {/* Quick document actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {isAdmin && ["RESIGNED", "UNDER_HR_REVIEW", "NOTICE_PERIOD", "CLEARANCE_IN_PROGRESS"].includes(selectedExit.status) && (
                    <button type="button" onClick={openEditExitDetails} className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700">
                      <Pencil className="h-3.5 w-3.5" />Edit case
                    </button>
                  )}
                  {isAdmin && ["SETTLED", "TERMINATED"].includes(selectedExit.status) && (
                    <button type="button" onClick={openRehire} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500">
                      <UserCheck className="h-3.5 w-3.5" />Rehire employee
                    </button>
                  )}
                  <button
                    onClick={() => openDocumentsModal("RELIEVING_LETTER")}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold border border-indigo-200 shadow-xs transition"
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    Relieving Letter
                  </button>
                  <button
                    onClick={() => openDocumentsModal("FF_STATEMENT")}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 shadow-xs transition"
                  >
                    <Printer className="w-3.5 h-3.5 text-indigo-600" />
                    Print Official Letters
                  </button>
                </div>
                {isAdmin && (
                  <Link
                    href="/offboarding/templates"
                    className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-100"
                  >
                    <Palette className="h-3.5 w-3.5" />
                    Customize Templates
                  </Link>
                )}
              </div>

              {/* Navigation Tabs */}
              <div className="flex items-center gap-2 mt-6 border-t border-slate-200 pt-4 overflow-x-auto shrink-0">
                {(
                  [
                    { key: "OVERVIEW", label: "Overview & HR Review", icon: Clock },
                    { key: "CLEARANCES", label: `Department Clearances (${selectedExit.metrics?.clearedCount || 0}/${selectedExit.metrics?.totalClearances || 0})`, icon: ShieldCheck },
                    { key: "SETTLEMENT", label: "Full & Final Settlement", icon: Calculator },
                    { key: "INTERVIEW", label: "Exit Interview", icon: MessageSquare },
                    { key: "DOCUMENTS", label: "Generated Letters", icon: FileText },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.key}
                      onClick={() => setActiveDetailTab(tab.key)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                        activeDetailTab === tab.key
                          ? "bg-rose-600 text-white shadow-sm"
                          : "bg-white text-slate-600 hover:text-slate-900 border border-slate-200 shadow-xs"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Drawer Body Content */}
            <div className="p-6 overflow-y-auto min-h-0 flex-1 space-y-6">
              {/* ─── TAB 1: OVERVIEW & HR REVIEW ───────────────────────────────── */}
              {activeDetailTab === "OVERVIEW" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Left: Case Summary */}
                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
                    <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-rose-600" />
                      Separation Case Details
                    </h3>
                    <div className="space-y-2.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Exit Type:</span>
                        <span className="font-semibold text-slate-800">{selectedExit.exitType}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Resignation Date:</span>
                        <span className="text-slate-800">{formatDate(selectedExit.resignationDate)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Notice Period:</span>
                        <span className="text-slate-800">{selectedExit.noticePeriodDays} Days</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Proposed LWD:</span>
                        <span className="text-slate-800 font-medium">
                          {selectedExit.preferredLastWorkingDate
                            ? formatDate(selectedExit.preferredLastWorkingDate)
                            : "Not specified"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Approved LWD:</span>
                        <span className="text-indigo-700 font-bold">
                          {selectedExit.approvedLastWorkingDate
                            ? formatDate(selectedExit.approvedLastWorkingDate)
                            : "Pending HR Approval"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Notice Waiver:</span>
                        <span className="text-slate-800">{selectedExit.isNoticeWaived ? "Waived by HR" : "Mandatory"}</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100">
                      <p className="text-xs font-bold text-slate-500 mb-1">Reason Statement:</p>
                      <p className="text-xs text-slate-700 italic bg-slate-50 p-3 rounded-xl border border-slate-200">
                        "{selectedExit.reason}"
                      </p>
                    </div>

                    {selectedExit.employeeComments && (
                      <div>
                        <p className="text-xs font-bold text-slate-500 mb-1">Employee Comments:</p>
                        <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                          {selectedExit.employeeComments}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Right: HR Action / Decision Box */}
                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
                    <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-indigo-600" />
                      {isAdmin ? "Admin Decision & Last Working Day" : "HR Review"}
                    </h3>

                    {!["RESIGNED", "UNDER_HR_REVIEW"].includes(selectedExit.status) ? (
                      <div className="text-xs text-slate-600 space-y-2">
                        <p>
                          Decision recorded: <span className="font-semibold text-slate-900">{exitStatusLabel(selectedExit.status, selectedExit.exitType)}</span>
                        </p>
                        {selectedExit.hrNotes && (
                          <p className="whitespace-pre-line bg-slate-50 p-3 rounded-xl border border-slate-200">{selectedExit.hrNotes}</p>
                        )}
                      </div>
                    ) : !isAdmin && selectedExit.status === "UNDER_HR_REVIEW" ? (
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                        HR has forwarded this resignation. It is waiting for an admin to approve or reject it.
                      </p>
                    ) : (
                    <div className="space-y-3 text-xs">
                      {isAdmin && selectedExit.hrNotes && (
                        <div>
                          <p className="text-slate-700 font-medium mb-1">HR notes</p>
                          <p className="whitespace-pre-line bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-700">
                            {selectedExit.hrNotes}
                          </p>
                        </div>
                      )}
                      {!isAdmin && (
                        <p className="text-slate-500">
                          Review the request and forward it with your notes. An admin gives the final approval.
                        </p>
                      )}
                      {isAdmin && (
                      <div>
                        <label className="block text-slate-700 font-medium mb-1">Review Decision</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setReviewAction("APPROVE")}
                            className={`py-2 rounded-xl font-semibold transition border cursor-pointer ${
                              reviewAction === "APPROVE"
                                ? "bg-emerald-600 text-white border-emerald-500 shadow-sm"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewAction("REJECT")}
                            className={`py-2 rounded-xl font-semibold transition border cursor-pointer ${
                              reviewAction === "REJECT"
                                ? "bg-rose-600 text-white border-rose-500 shadow-sm"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                      )}

                      {isAdmin && reviewAction === "APPROVE" && (
                        <>
                          <div>
                            <label className="block text-slate-700 font-medium mb-1">Approved Last Working Date (LWD)</label>
                            <input
                              type="date"
                              value={approvedLwdInput}
                              onChange={(e) => setApprovedLwdInput(e.target.value)}
                              className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                            <div>
                              <p className="font-bold text-slate-800">Waive Remaining Notice Period?</p>
                              <p className="text-xs text-slate-500">Relieve employee earlier without notice shortfall penalty</p>
                            </div>
                            <input
                              type="checkbox"
                              checked={isNoticeWaivedInput}
                              onChange={(e) => setIsNoticeWaivedInput(e.target.checked)}
                              className="w-4 h-4 rounded text-indigo-600 focus:ring-0 cursor-pointer"
                            />
                          </div>
                        </>
                      )}

                      <div>
                        <label className="block text-slate-700 font-medium mb-1">
                          {isAdmin ? "Decision notes" : "HR notes for the admin"}
                        </label>
                        <textarea
                          value={hrNotesInput}
                          onChange={(e) => setHrNotesInput(e.target.value)}
                          rows={3}
                          placeholder="Document handover instructions, supervisor notes, or retention discussion outcome"
                          className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleReviewSubmit}
                        disabled={isReviewing}
                        className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm shadow-sm flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        {isReviewing && <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />}
                        {isReviewing
                          ? "Saving decision..."
                          : isAdmin
                            ? reviewAction === "APPROVE" ? "Approve Resignation" : "Reject Resignation"
                            : "Forward to Admin for Approval"}
                      </button>
                    </div>
                    )}
                  </div>
                </div>
              )}

              {/* ─── TAB 2: DEPARTMENT CLEARANCES ──────────────────────────────── */}
              {activeDetailTab === "CLEARANCES" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Departmental Handover & Clearance Sign-offs</h3>
                      <p className="text-xs text-slate-500">
                        IT assets, manager KT, finance advances, and HR facilities must be cleared before settlement.
                      </p>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                      {selectedExit.metrics?.clearedCount} of {selectedExit.metrics?.totalClearances} Complete
                    </span>
                  </div>

                  <div className="space-y-3">
                    {selectedExit.clearances?.map((clearance) => (
                      <div
                        key={clearance.id}
                        className={`rounded-2xl p-4 border transition ${
                          clearance.status === "CLEARED" || clearance.status === "WAIVED"
                            ? "border-emerald-200 bg-emerald-50/60"
                            : clearance.status === "RECOVERABLE_DUE"
                            ? "border-rose-200 bg-rose-50/60"
                            : "border-slate-200 bg-white shadow-xs"
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 uppercase">
                                {clearance.department.replace(/_/g, " ")}
                              </span>
                              <h4 className="text-xs font-bold text-slate-900">{clearance.itemName}</h4>
                            </div>
                            <p className="text-xs text-slate-500 mt-1">{clearance.itemDescription}</p>
                            {clearance.clearedBy && (
                              <p className="text-xs text-emerald-700 font-semibold mt-1">
                                Endorsed by {clearance.clearedBy} on {formatDate(clearance.clearedAt!)}
                              </p>
                            )}
                          </div>

                          {/* Status and Recovery Controls */}
                          <div className="flex items-center gap-2">
                            <Select
                              value={clearance.status}
                              onChange={(e) =>
                                handleClearanceChange(
                                  clearance.id,
                                  e.target.value,
                                  clearance.recoveryAmount,
                                  clearance.remarks || ""
                                )
                              }
                              className="bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none"
                            >
                              <option value="PENDING">Pending Handover</option>
                              <option value="CLEARED">Cleared & Verified</option>
                              <option value="RECOVERABLE_DUE">Dues / Recovery Charge</option>
                              <option value="WAIVED">Waived</option>
                            </Select>

                            {clearance.status === "RECOVERABLE_DUE" && (
                              <input
                                type="number"
                                placeholder="Fee ₹"
                                defaultValue={clearance.recoveryAmount}
                                onBlur={(e) =>
                                  handleClearanceChange(
                                    clearance.id,
                                    clearance.status,
                                    Number(e.target.value) || 0,
                                    clearance.remarks || ""
                                  )
                                }
                                className="w-24 bg-white border border-rose-300 rounded-xl px-2 py-1 text-xs text-rose-700 font-mono"
                                title="Recovery amount to deduct in F&F"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ─── TAB 3: FULL & FINAL SETTLEMENT ─────────────────────────────── */}
              {activeDetailTab === "SETTLEMENT" && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Full & Final Mathematical Statement Engine</h3>
                      <p className="text-xs text-slate-500">
                        Formula: Final Salary + Overtime + Leave Encashment + Reimbursements - LOP - Notice Shortfall - Recoveries
                      </p>
                      <p className="mt-1 text-[11px] text-indigo-600">Edit any line item, then save the updated statement.</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleCalculateSettlement}
                        disabled={isCalculatingSettlement}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow transition"
                      >
                        {isCalculatingSettlement ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Calculator className="w-3.5 h-3.5" />}
                        Save / Recalculate Statement
                      </button>

                      {selectedExit.finalSettlement?.status !== "DISBURSED" && !["SETTLED", "TERMINATED", "WITHDRAWN", "REJECTED"].includes(selectedExit.status) && (
                        <button
                          onClick={() => setDisburseModalOpen(true)}
                          disabled={Boolean(selectedExit.finalSettlement) && worksheetDirty}
                          title={selectedExit.finalSettlement && worksheetDirty ? "Save / Recalculate the statement first" : undefined}
                          className="disabled:cursor-not-allowed disabled:opacity-50 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/25 transition"
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                          {selectedExit.finalSettlement ? `Disburse & ${exitCompletionAction(selectedExit.exitType)}` : "Complete Exit Without Settlement"}
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedExit.finalSettlement && worksheetDirty && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">You have unsaved changes. Save / Recalculate the statement before disbursing.</p>}

                  {/* Settlement Worksheet Grid */}
                  <div onChange={() => setWorksheetDirty(true)} className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Column 1: Earnings */}
                    <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3 text-xs">
                      <h4 className="font-bold text-emerald-700 border-b border-slate-100 pb-2">
                        Gross Entitlements (+)
                      </h4>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Final Month Salary:</span>
                        <input type="number" min="0" step="0.01" value={finalSalaryInput} onChange={(e) => setFinalSalaryInput(e.target.value)} placeholder="Auto" aria-label="Final month salary" className="w-32 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-right font-mono text-slate-800 outline-none focus:border-indigo-400" />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Overtime Pay:</span>
                        <input type="number" min="0" step="0.01" value={overtimePayInput} onChange={(e) => setOvertimePayInput(e.target.value)} placeholder="Auto" aria-label="Overtime pay" className="w-32 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-right font-mono text-slate-800 outline-none focus:border-indigo-400" />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Leave Encashment (Days):</span>
                        <input
                          type="number"
                          value={leaveEncashmentDaysInput}
                          onChange={(e) => setLeaveEncashmentDaysInput(e.target.value)}
                          placeholder="Days"
                          className="w-20 bg-white border border-slate-200 rounded-lg p-1 text-right font-mono text-slate-800 focus:outline-none"
                        />
                      </div>
                      <div className="text-right text-xs text-emerald-700 font-mono font-semibold">
                        Amt: ₹{selectedExit.finalSettlement?.leaveEncashmentAmount.toLocaleString("en-IN") || 0}
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Pending Expense Reimbursements:</span>
                        <input
                          type="number"
                          value={reimbursementsInput}
                          onChange={(e) => setReimbursementsInput(e.target.value)}
                          placeholder="₹"
                          className="w-28 bg-white border border-slate-200 rounded-lg p-1 text-right font-mono text-slate-800 focus:outline-none"
                        />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Gratuity / Ex-Gratia Bonus:</span>
                        <input
                          type="number"
                          value={gratuityInput}
                          onChange={(e) => setGratuityInput(e.target.value)}
                          placeholder="₹"
                          className="w-28 bg-white border border-slate-200 rounded-lg p-1 text-right font-mono text-slate-800 focus:outline-none"
                        />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Other Earnings:</span>
                        <input type="number" min="0" step="0.01" value={otherEarningsInput} onChange={(e) => setOtherEarningsInput(e.target.value)} aria-label="Other earnings" className="w-28 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-right font-mono text-slate-800 outline-none focus:border-indigo-400" />
                      </div>
                      <div className="pt-2 border-t border-slate-100 flex justify-between font-bold text-emerald-700">
                        <span>Total Earnings (A):</span>
                        <span className="font-mono text-sm">
                          ₹{selectedExit.finalSettlement?.grossEarnings.toLocaleString("en-IN") || 0}
                        </span>
                      </div>
                    </div>

                    {/* Column 2: Deductions */}
                    <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3 text-xs">
                      <h4 className="font-bold text-rose-700 border-b border-slate-100 pb-2">
                        Deductions & Recoveries (-)
                      </h4>
                      <p className="-mt-1 text-[11px] leading-4 text-slate-500">Enter an amount to override the calculation, or leave it blank to use the automatic value.</p>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Loss of Pay (LOP Days):</span>
                        <input
                          type="number"
                          value={lopDaysInput}
                          onChange={(e) => setLopDaysInput(e.target.value)}
                          className="w-20 bg-white border border-slate-200 rounded-lg p-1 text-right font-mono text-slate-800 focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 pl-1">
                        <span className="text-slate-500">LOP deduction amount (INR):</span>
                        <input type="number" min="0" step="0.01" placeholder="Auto" value={lopDeductionInput} onChange={(e) => setLopDeductionInput(e.target.value)} aria-label="Loss of pay deduction amount" className="w-32 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 text-right font-mono text-rose-700 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Notice shortfall penalty (INR):</span>
                        <input type="number" min="0" step="0.01" placeholder="Auto" value={noticeShortfallDeductionInput} onChange={(e) => setNoticeShortfallDeductionInput(e.target.value)} aria-label="Notice shortfall penalty amount" className="w-32 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 text-right font-mono text-rose-700 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Unreturned assets recovery (INR):</span>
                        <input type="number" min="0" step="0.01" placeholder="Auto" value={assetRecoveryInput} onChange={(e) => setAssetRecoveryInput(e.target.value)} aria-label="Unreturned assets recovery amount" className="w-32 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 text-right font-mono text-rose-700 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Loan / advance recovery (INR):</span>
                        <input type="number" min="0" step="0.01" placeholder="Auto" value={loanRecoveryInput} onChange={(e) => setLoanRecoveryInput(e.target.value)} aria-label="Loan or advance recovery amount" className="w-32 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 text-right font-mono text-rose-700 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Statutory deductions (INR):</span>
                        <input type="number" min="0" step="0.01" placeholder="Auto" value={statutoryDeductionsInput} onChange={(e) => setStatutoryDeductionsInput(e.target.value)} aria-label="Statutory deductions amount" className="w-32 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 text-right font-mono text-rose-700 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Other deductions (INR):</span>
                        <input type="number" min="0" step="0.01" value={otherDeductionsInput} onChange={(e) => setOtherDeductionsInput(e.target.value)} aria-label="Other deductions amount" className="w-32 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 text-right font-mono text-rose-700 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex justify-between font-bold text-rose-700">
                        <span>Total Deductions (B):</span>
                        <span className="font-mono text-sm">
                          ₹{selectedExit.finalSettlement?.totalDeductions.toLocaleString("en-IN") || 0}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Net Banner */}
                  <div className="rounded-2xl p-5 sm:p-6 border-2 border-indigo-200 bg-indigo-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">Net Final Settlement (A - B)</p>
                      <p className="text-xs text-slate-600 mt-1">
                        Disbursement Status:{" "}
                        <strong
                          className={
                            selectedExit.finalSettlement?.status === "DISBURSED"
                              ? "text-emerald-700"
                              : "text-amber-700"
                          }
                        >
                          {selectedExit.finalSettlement?.status || "DRAFT"}
                        </strong>
                        {selectedExit.finalSettlement?.paymentReference
                          ? ` (Ref: ${selectedExit.finalSettlement.paymentReference})`
                          : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl sm:text-3xl font-bold text-indigo-700 font-mono">
                        ₹{(selectedExit.finalSettlement?.netPayable || 0).toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ─── TAB 4: EXIT INTERVIEW ─────────────────────────────────────── */}
              {activeDetailTab === "INTERVIEW" && (
                <form onSubmit={handleSaveInterview} className="space-y-4 max-w-2xl text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Primary Exit Factor</label>
                    <Select
                      value={reasonCategoryInput}
                      onChange={(e) => setReasonCategoryInput(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    >
                      <option value="BETTER_OFFER">External Better Compensation / Offer</option>
                      <option value="CAREER_GROWTH">Career Growth & Learning Opportunities</option>
                      <option value="HIGHER_EDUCATION">Higher Education / Academic Pursuits</option>
                      <option value="PERSONAL">Personal or Family Reasons</option>
                      <option value="RELOCATION">Geographical Relocation</option>
                      <option value="WORK_CULTURE">Workplace Culture & Dynamics</option>
                    </Select>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Management Rating (1-5)</label>
                      <input
                        type="number"
                        min="1"
                        max="5"
                        value={managementScore}
                        onChange={(e) => setManagementScore(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Culture Rating (1-5)</label>
                      <input
                        type="number"
                        min="1"
                        max="5"
                        value={cultureScore}
                        onChange={(e) => setCultureScore(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Pay & Benefits (1-5)</label>
                      <input
                        type="number"
                        min="1"
                        max="5"
                        value={payScore}
                        onChange={(e) => setPayScore(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs text-slate-800"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">What did the company do well?</label>
                    <textarea
                      value={whatWeDidWellInput}
                      onChange={(e) => setWhatWeDidWellInput(e.target.value)}
                      rows={2}
                      placeholder="Positive highlights..."
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">What can the company improve?</label>
                    <textarea
                      value={whatCanWeImproveInput}
                      onChange={(e) => setWhatCanWeImproveInput(e.target.value)}
                      rows={2}
                      placeholder="Constructive feedback..."
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingInterview}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm shadow-lg shadow-indigo-600/25 flex items-center gap-2"
                  >
                    {isSavingInterview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Save Exit Interview Record
                  </button>
                </form>
              )}

              {/* ─── TAB 5: GENERATED DOCUMENTS ────────────────────────────────── */}
              {activeDetailTab === "DOCUMENTS" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                    <div>
                      <span className="p-2 rounded-xl bg-indigo-50 text-indigo-700 inline-block mb-3 border border-indigo-200">
                        <FileText className="w-6 h-6" />
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">Full & Final Settlement Statement</h4>
                      <p className="text-xs text-slate-500 mt-1">
                        Detailed earnings, deductions, leave encashment, and net separation invoice.
                      </p>
                    </div>
                    <button
                      onClick={() => openDocumentsModal("FF_STATEMENT")}
                      className="mt-4 w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <Printer className="w-3.5 h-3.5 text-white" />
                      View & Print Statement
                    </button>
                  </div>

                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                    <div>
                      <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700 inline-block mb-3 border border-emerald-200">
                        <ShieldCheck className="w-6 h-6" />
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">No-Dues Clearance Certificate</h4>
                      <p className="text-xs text-slate-500 mt-1">
                        Verified multi-department sign-off certifying company asset and financial handover.
                      </p>
                    </div>
                    <button
                      onClick={() => openDocumentsModal("CLEARANCE_CERTIFICATE")}
                      className="mt-4 w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition flex items-center justify-center gap-1.5 border border-slate-200"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      View & Print Certificate
                    </button>
                  </div>

                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                    <div>
                      <span className="p-2 rounded-xl bg-amber-50 text-amber-700 inline-block mb-3 border border-amber-200">
                        <ScrollText className="w-6 h-6" />
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">Relieving Letter</h4>
                      <p className="text-xs text-slate-500 mt-1">
                        Formal relieving order certifying departure from organizational duties.
                      </p>
                    </div>
                    <button
                      onClick={() => openDocumentsModal("RELIEVING_LETTER")}
                      className="mt-4 w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition flex items-center justify-center gap-1.5 border border-slate-200"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      View & Print Letter
                    </button>
                  </div>

                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                    <div>
                      <span className="p-2 rounded-xl bg-sky-50 text-sky-700 inline-block mb-3 border border-sky-200">
                        <Award className="w-6 h-6" />
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">Experience Certificate</h4>
                      <p className="text-xs text-slate-500 mt-1">
                        Official tenure certificate with designation, conduct, and length of service.
                      </p>
                    </div>
                    <button
                      onClick={() => openDocumentsModal("EXPERIENCE_LETTER")}
                      className="mt-4 w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition flex items-center justify-center gap-1.5 border border-slate-200"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      View & Print Certificate
                    </button>
                  </div>

                  {customExitDocs.map((doc) => (
                    <div key={doc.id} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                      <div>
                        <span className="p-2 rounded-xl bg-violet-50 text-violet-700 inline-block mb-3 border border-violet-200">
                          <FileText className="w-6 h-6" />
                        </span>
                        <h4 className="text-sm font-bold text-slate-900">{doc.name || doc.title}</h4>
                        <p className="text-xs text-slate-500 mt-1">{doc.subtitle || "Custom document from your template studio."}</p>
                      </div>
                      <button
                        onClick={() => openDocumentsModal(doc.id)}
                        className="mt-4 w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition flex items-center justify-center gap-1.5 border border-slate-200"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        View & Print
                      </button>
                    </div>
                  ))}

                  {isAdmin && (
                    <Link href="/offboarding/templates" className="rounded-2xl border border-dashed border-slate-300 p-5 flex flex-col items-center justify-center gap-1.5 text-center text-slate-500 transition hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700">
                      <Palette className="h-5 w-5" />
                      <span className="text-xs font-semibold">Customize wording, letterhead and signature</span>
                      <span className="text-[11px]">Add documents such as an NOC or experience letter</span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── DISBURSE SETTLEMENT & TERMINATE MODAL ────────────────────────────── */}
      {rehireOpen && selectedExit && (
        <Modal
          title="Rehire employee"
          description="Starts a new onboarding invitation for this person. Their old employee record, exit case and feedback stay as history."
          onClose={() => setRehireOpen(false)}
          onSubmit={submitRehire}
          busy={rehiring}
          size="lg"
          footer={(
            <>
              <button type="button" onClick={() => setRehireOpen(false)} disabled={rehiring} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={rehiring} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-50">{rehiring && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Send rehire invitation</button>
            </>
          )}
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 px-3.5 py-3 text-xs leading-5 text-emerald-900">
              <p className="font-semibold">{selectedExit.employee?.firstName} {selectedExit.employee?.lastName} · {selectedExit.employee?.employeeCode}</p>
              <p>{[selectedExit.employee?.department?.name, selectedExit.employee?.branch?.name].filter(Boolean).join(" · ") || "Previous team not recorded"}. Department, branch and shift carry over.</p>
            </div>
            {selectedExit.exitType === "TERMINATION" && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-5 text-amber-900">This employee was terminated. Check the exit notes before rehiring.</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 sm:col-span-2"><span className="text-xs font-semibold text-slate-700">Sign-in email</span><input type="email" required value={rehireForm.email} onChange={(e) => setRehireForm({ ...rehireForm, email: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-indigo-500" /></label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-slate-700">Designation</span><input value={rehireForm.designation} onChange={(e) => setRehireForm({ ...rehireForm, designation: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-indigo-500" /></label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-slate-700">New joining date</span><input type="date" required value={rehireForm.expectedJoinDate} onChange={(e) => setRehireForm({ ...rehireForm, expectedJoinDate: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-indigo-500" /></label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-slate-700">Gross monthly salary (₹)</span><input type="number" min="1" required value={rehireForm.proposedGrossMonthly} onChange={(e) => setRehireForm({ ...rehireForm, proposedGrossMonthly: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-indigo-500" /></label>
            </div>
            <p className="text-[11px] leading-5 text-slate-500">They get an onboarding link by email and go through profile, documents and approval again. On joining they receive a new employee code and a new login.</p>
          </div>
        </Modal>
      )}

      {editDetailsOpen && selectedExit && (
        <Modal
          title="Edit exit case"
          description="Correct the case details while keeping its current review stage. Changes are recorded in the audit log."
          onClose={() => setEditDetailsOpen(false)}
          onSubmit={handleEditExitSubmit}
          busy={savingExitDetails}
          size="lg"
          footer={(
            <>
              <button type="button" onClick={() => setEditDetailsOpen(false)} disabled={savingExitDetails} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={savingExitDetails} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50">{savingExitDetails && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Save changes</button>
            </>
          )}
        >
          <div className="space-y-5">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-3 text-xs leading-5 text-indigo-900">
              <p className="font-semibold">Current stage: {exitStatusLabel(selectedExit.status, selectedExit.exitType)}</p>
              <p className="text-indigo-700">{["RESIGNED", "UNDER_HR_REVIEW"].includes(selectedExit.status) ? "Update the resignation and proposed last working day before approval." : "Update the approved last working day during the active notice and clearance stages."}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {["RESIGNED", "UNDER_HR_REVIEW"].includes(selectedExit.status) ? (
                <>
                  <label className="space-y-1.5 text-xs font-semibold text-slate-700">Resignation date<input required type="date" value={editExitForm.resignationDate} onChange={(event) => setEditExitForm((form) => ({ ...form, resignationDate: event.target.value }))} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-normal outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
                  <label className="space-y-1.5 text-xs font-semibold text-slate-700">Proposed last working day<input type="date" value={editExitForm.preferredLastWorkingDate} onChange={(event) => setEditExitForm((form) => ({ ...form, preferredLastWorkingDate: event.target.value }))} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-normal outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
                </>
              ) : (
                <label className="space-y-1.5 text-xs font-semibold text-slate-700">Approved last working day<input required type="date" value={editExitForm.approvedLastWorkingDate} onChange={(event) => setEditExitForm((form) => ({ ...form, approvedLastWorkingDate: event.target.value }))} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-normal outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
              )}
              <label className="space-y-1.5 text-xs font-semibold text-slate-700">Notice period (days)<input required type="number" min="0" max="365" step="1" value={editExitForm.noticePeriodDays} onChange={(event) => setEditExitForm((form) => ({ ...form, noticePeriodDays: event.target.value }))} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-normal outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
              {!(["RESIGNED", "UNDER_HR_REVIEW"].includes(selectedExit.status)) && <label className="flex min-h-10 items-center gap-2 self-end rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700"><input type="checkbox" checked={editExitForm.isNoticeWaived} onChange={(event) => setEditExitForm((form) => ({ ...form, isNoticeWaived: event.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />Waive remaining notice period</label>}
            </div>
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700">Reason<textarea required maxLength={1000} rows={3} value={editExitForm.reason} onChange={(event) => setEditExitForm((form) => ({ ...form, reason: event.target.value }))} className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-normal outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700">Employee comments<textarea maxLength={2000} rows={3} value={editExitForm.employeeComments} onChange={(event) => setEditExitForm((form) => ({ ...form, employeeComments: event.target.value }))} className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-normal outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label>
          </div>
        </Modal>
      )}

      {disburseModalOpen && selectedExit && (
        <Modal>
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
              <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200">
                <DollarSign className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-semibold text-slate-900">{selectedExit.finalSettlement ? `Disburse Settlement & ${exitCompletionAction(selectedExit.exitType)}` : "Complete Exit Without Settlement"}</h3>
                <p className="text-xs text-slate-500">Final operational separation step</p>
              </div>
            </div>

            <div className={`p-4 rounded-xl border text-xs ${selectedExit.finalSettlement ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
              {selectedExit.finalSettlement ? <>
              <p className="text-slate-600">Net Amount to Credit:</p>
              <p className="text-2xl font-bold text-emerald-600 font-mono mt-0.5">
                ₹{(selectedExit.finalSettlement?.netPayable || 0).toLocaleString("en-IN")}
              </p>
              <p className="text-xs text-slate-500 mt-2">
                ⚠️ Confirming will close the exit, mark F&amp;F as disbursed, and deactivate the employee's login. The final status is determined by the recorded exit type.
              </p>
              </> : <p className="text-amber-900">This will complete the employee exit and deactivate their login without calculating or disbursing a final settlement. You can process settlement separately if needed.</p>}
            </div>

            <div className="space-y-3 text-xs">
              {selectedExit.finalSettlement && <div>
                <label className="block text-slate-700 font-medium mb-1">Bank Payment Reference (NEFT / UTR)</label>
                <input
                  type="text"
                  value={paymentReferenceInput}
                  onChange={(e) => setPaymentReferenceInput(e.target.value)}
                  placeholder="e.g. NEFT-HDFC-99182371"
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>}

              <div>
                <label className="block text-slate-700 font-medium mb-1">{selectedExit.finalSettlement ? "Disbursement Remarks" : "Exit Remarks"}</label>
                <textarea
                  rows={2}
                  value={disburseRemarksInput}
                  onChange={(e) => setDisburseRemarksInput(e.target.value)}
                  placeholder={selectedExit.finalSettlement ? "e.g. Account settled in full" : "Optional note about completing the exit"}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-emerald-500 resize-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDisburseModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-semibold text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCompleteExit}
                disabled={isDisbursing}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-md shadow-emerald-600/20 flex items-center gap-1.5"
              >
                {isDisbursing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {selectedExit.finalSettlement ? `Confirm Disbursement & ${exitCompletionAction(selectedExit.exitType)}` : "Complete Exit Without Settlement"}
              </button>
            </div>
          </div>
        </Modal>
      )}

    </div>
  );
}

"use client";

import React, { useState, useEffect } from "react";
import { OnboardingCandidate } from "@/types";
import { onboardingApi, branchesApi, departmentsApi, offerTemplatesApi } from "@/lib/api";
import type { OfferTemplateItem } from "@/lib/offerLetter";
import { unwrapList } from "@/lib/utils";
import {
  UserPlus,
  Star,
  Plus,
  Loader2,
  FileText,
  ArrowRight,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { confetti } from "@/lib/confetti";
import Link from "next/link";
import PhoneInput, { toE164, validatePhone, type CountryCode } from "@/components/ui/PhoneInput";
import Select from "@/components/ui/Select";
import Modal from "@/components/ui/Modal";
import CandidateDocumentsModal from "./CandidateDocumentsModal";
import PipelineWorkflow from "./PipelineWorkflow";
import JoiningActionModal, { type JoiningAction, type JoiningActionTarget } from "./JoiningActionModal";
import { useAuth } from "@/context/AuthContext";

const SEND_OFFER_STATUSES = [
  "HR_VERIFIED",
  "ADMIN_APPROVED",
  "OFFER_GENERATED",
];
const VERIFY_STATUSES = ["PROFILE_SUBMITTED", "UNDER_HR_REVIEW"];

export default function OnboardingView() {
  const { role } = useAuth();
  const isAdmin = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN";
  const canApproveOffer = isAdmin || role === "HR";
  // Same people the server allows to confirm a joining, move the date or record a no-show.
  const canManageJoining = isAdmin || role === "HR" || role === "MANAGER";
  const [candidates, setCandidates] = useState<OnboardingCandidate[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Invite Modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [docsFor, setDocsFor] = useState<{ id: string; name: string } | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneCountryCode, setPhoneCountryCode] = useState<CountryCode>("+91");
  const [designation, setDesignation] = useState("");
  const [grossMonthlySalary, setGrossMonthlySalary] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendingInviteId, setResendingInviteId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [joiningAction, setJoiningAction] = useState<{ action: JoiningAction; target: JoiningActionTarget } | null>(null);
  const openJoiningAction = (action: JoiningAction, cand: OnboardingCandidate) =>
    setJoiningAction({
      action,
      target: {
        id: cand.id,
        name: `${cand.firstName} ${cand.lastName || ""}`.trim(),
        joiningDate: (cand as any).expectedJoinDate || (cand as any).joiningDate || null,
      },
    });

  const loadPipeline = async () => {
    setLoading(true);
    try {
      const [candRes, brRes, deptRes] = await Promise.allSettled([
        onboardingApi.listCandidates(),
        branchesApi.list(),
        departmentsApi.list(),
      ]);

      if (candRes.status === "fulfilled") setCandidates(unwrapList<OnboardingCandidate>(candRes.value));
      if (brRes.status === "fulfilled") setBranches(unwrapList(brRes.value));
      if (deptRes.status === "fulfilled") setDepartments(unwrapList(deptRes.value));
    } catch (err) {
      console.error("Failed to load onboarding pipeline:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPipeline();
  }, []);

  const handleCreateJoiner = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneError = validatePhone(phone, phoneCountryCode);
    if (phoneError) {
      toast.error(phoneError);
      return;
    }
    setIsSubmitting(true);
    try {
      const payload = new FormData();
      const fields: Record<string, string | undefined> = {
        firstName,
        lastName,
        email,
        phone: toE164(phoneCountryCode, phone),
        designation,
        proposedGrossMonthly: grossMonthlySalary,
        departmentId: departmentId || undefined,
        branchId: branchId || undefined,
        joiningDate: joiningDate || undefined,
        expectedJoinDate: joiningDate || undefined,
      };
      Object.entries(fields).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") payload.append(key, value);
      });
      if (avatarFile) payload.append("avatar", avatarFile);
      const res = await onboardingApi.createJoiner(payload);

      if (res?.success) {
        const inviteDelivery = res.data?.inviteDelivery;
        if (inviteDelivery?.success) {
          toast.success("Candidate created; Resend accepted the invitation for delivery.");
        } else {
          const portalUrl = res.data?.onboardingUrl;
          toast.error("Candidate created, but the invitation email failed.", {
            description: "Retry from the Invited stage or copy the portal link to share it manually.",
            ...(portalUrl ? {
              action: {
                label: "Copy portal link",
                onClick: () => void navigator.clipboard.writeText(portalUrl),
              },
            } : {}),
          });
        }
        confetti({ particleCount: 50, spread: 60 });
        setModalOpen(false);
        // Reset
        setFirstName("");
        setLastName("");
        setAvatarFile(null);
        setEmail("");
        setPhone("");
        setPhoneCountryCode("+91");
        setDesignation("");
        setGrossMonthlySalary("");
        loadPipeline();
      } else {
        toast.error(res?.message || "Failed to create candidate");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to create candidate");
    } finally {
      setIsSubmitting(false);
    }
  };

  // With more than one offer letter template, HR picks which one this offer is made from.
  const [offerPick, setOfferPick] = useState<{ candidateId: string; status?: string; name: string; templates: OfferTemplateItem[]; templateId: string } | null>(null);
  const requestSendOffer = async (candidate: OnboardingCandidate, status?: string) => {
    try {
      const res = await offerTemplatesApi.list();
      const templates = (res?.data?.items || []) as OfferTemplateItem[];
      if (templates.length > 1) {
        const stored = (candidate as any).offerLetterData?.templateId;
        const initial = templates.find((item) => item.id === stored)?.id || res.data.defaultId || templates[0].id;
        setOfferPick({ candidateId: candidate.id, status, name: `${candidate.firstName} ${candidate.lastName || ""}`.trim(), templates, templateId: initial });
        return;
      }
    } catch {
      // Templates could not be listed. The company default is used.
    }
    await handleSendOffer(candidate.id, status);
  };

  const handleSendOffer = async (candidateId: string, status?: string, templateId?: string) => {
    toast.loading("Generating offer letter & dispatching alerts...", { id: "send-offer" });
    try {
      if (status === "HR_VERIFIED") {
        const approval = await onboardingApi.adminApproveOffer(candidateId, templateId ? { templateId } : undefined);
        if (!approval?.success) throw new Error(approval?.message || "Offer approval failed. The offer was not sent.");
      }
      const sendRes = await onboardingApi.hrSendOffer(candidateId, { deliveryChannel: "EMAIL", ...(templateId ? { templateId } : {}) });
      toast.dismiss("send-offer");
      if (sendRes?.success) {
        toast.success("Offer letter PDF sent by email!");
        loadPipeline();
        return true;
      } else {
        toast.error(sendRes?.message || "Failed to dispatch offer");
      }
    } catch (err: any) {
      toast.dismiss("send-offer");
      toast.error(err.response?.data?.message || err.message || "Failed to send offer");
    }
    return false;
  };

  const handleResendOfferEmail = async (candidateId: string) => {
    toast.loading("Resending the saved offer by email...", { id: "resend-offer" });
    try {
      const response = await onboardingApi.hrSendOffer(candidateId, {
        resend: true,
        deliveryChannel: "EMAIL",
        idempotencyKey: crypto.randomUUID(),
      });
      toast.dismiss("resend-offer");
      if (response?.success) toast.success("Offer email sent again");
      else toast.error(response?.message || "Could not resend offer email");
    } catch (err: any) {
      toast.dismiss("resend-offer");
      toast.error(err.response?.data?.message || err.message || "Could not resend offer email");
    }
  };

  const handleResendJoinerInvite = async (candidateId: string) => {
    setResendingInviteId(candidateId);
    toast.loading("Sending the onboarding invitation again...", { id: "resend-onboarding-invite" });
    try {
      await onboardingApi.resendInvite(candidateId);
      toast.success("Resend accepted the invitation for delivery.", { id: "resend-onboarding-invite" });
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "The onboarding invitation could not be sent.", { id: "resend-onboarding-invite" });
    } finally {
      setResendingInviteId(null);
    }
  };

  const handleHrVerify = async (candidateId: string) => {
    try {
      const res = await onboardingApi.hrVerify(candidateId, { action: "APPROVE" });
      if (res?.success) {
        toast.success("Candidate verified");
        loadPipeline();
      } else toast.error(res?.message || "Verify failed");
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Verify failed");
    }
  };

  const visibleCandidates = candidates.filter((candidate) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return [candidate.firstName, candidate.lastName, candidate.email, candidate.designation, (candidate as any).employeeCode].filter(Boolean).join(" ").toLowerCase().includes(term);
  });

  return (
    <div className="space-y-6 pb-10">
      <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 px-5 py-6 text-white shadow-[0_22px_60px_-28px_rgba(15,23,42,.55)] sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-indigo-500/30 blur-3xl" />
        <div className="pointer-events-none absolute bottom-[-8rem] left-1/3 h-56 w-56 rounded-full bg-violet-500/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[.2em] text-indigo-300">People operations · hiring workspace</p>
            <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-[-.04em] sm:text-4xl"><UserPlus className="h-8 w-8 text-indigo-300" />Onboarding pipeline</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">A single place for HR to invite, verify, send offers, and activate new employees without losing the next step.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canApproveOffer && <Link href="/onboarding/offer-template" className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/15"><FileText className="h-4 w-4" />Offer template</Link>}
            <button type="button" onClick={() => setModalOpen(true)} className="flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-950/30 transition hover:bg-indigo-400"><Plus className="h-4 w-4" />Invite new joiner</button>
          </div>
        </div>
        <div className="relative mt-7 grid gap-2 sm:grid-cols-3">
          {[{ label: "1. Invite", text: "Create a secure candidate portal" }, { label: "2. Review", text: "Verify documents and offer details" }, { label: "3. Activate", text: "Create the employee account" }].map((step, index) => (
            <div key={step.label} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[.07] px-4 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-xs font-bold text-indigo-200">{index + 1}</span>
              <div><p className="text-xs font-bold text-white">{step.label}</p><p className="mt-0.5 text-[11px] text-slate-400">{step.text}</p></div>
              {index < 2 && <ArrowRight className="ml-auto hidden h-4 w-4 text-slate-600 sm:block" />}
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Total candidates", candidates.length, "All active records"],
          ["Needs review", candidates.filter((c) => VERIFY_STATUSES.includes(c.status)).length, "HR action required"],
          ["Offers in motion", candidates.filter((c) => SEND_OFFER_STATUSES.includes(c.status) || c.status === "OFFER_SENT").length, "Ready to progress"],
          ["Activated", candidates.filter((c) => c.status === "ACTIVATED" || c.status === "ONBOARDED").length, "Ready for day one"],
        ].map(([label, value, detail]) => (
          <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
            <div className="mt-2 flex items-end justify-between gap-2"><span className="text-2xl font-semibold tracking-tight text-slate-950">{value}</span><span className="text-right text-[10px] font-medium text-slate-400">{detail}</span></div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl bg-slate-50 px-3 ring-1 ring-slate-200 focus-within:ring-indigo-300">
          <Search className="h-4 w-4 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search candidate, email or role" className="h-10 min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400" />
        </div>
        <p className="text-xs font-medium text-slate-500">{visibleCandidates.length} of {candidates.length} candidates</p>
      </div>

      <PipelineWorkflow
        candidates={visibleCandidates}
        loading={loading}
        searching={Boolean(search.trim())}
        canApproveOffer={canApproveOffer}
        canManageJoining={canManageJoining}
        resendingInviteId={resendingInviteId}
        onInvite={() => setModalOpen(true)}
        handlers={{
          openDocs: (cand) => setDocsFor({ id: cand.id, name: `${cand.firstName} ${cand.lastName || ""}`.trim() }),
          verify: (id) => handleHrVerify(id),
          sendOffer: (cand, status) => requestSendOffer(cand, status),
          resendOffer: (id) => handleResendOfferEmail(id),
          resendInvite: (id) => void handleResendJoinerInvite(id),
          joining: (action, cand) => openJoiningAction(action, cand),
        }}
      />

      {offerPick && (
        <Modal
          title="Choose the offer letter"
          description={`Pick the template for ${offerPick.name}. The offer is created from it and emailed as a PDF.`}
          onClose={() => setOfferPick(null)}
          size="lg"
          footer={(
            <>
              <button type="button" onClick={() => setOfferPick(null)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={() => { const pick = offerPick; setOfferPick(null); void handleSendOffer(pick.candidateId, pick.status, pick.templateId); }} className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-sky-500">Send offer</button>
            </>
          )}
        >
          <div className="space-y-2.5" role="radiogroup" aria-label="Offer letter template">
            {offerPick.templates.map((item) => {
              const active = offerPick.templateId === item.id;
              const kind = item.template.pdf ? "Fills your designed PDF form" : item.template.layout === "CUSTOM" ? "Custom written letter" : "Standard layout with offer details and terms";
              return (
                <button key={item.id} type="button" role="radio" aria-checked={active} onClick={() => setOfferPick({ ...offerPick, templateId: item.id })} className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${active ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/15" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${active ? "border-indigo-600 bg-indigo-600" : "border-slate-300"}`}>{active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">{item.name}{item.isDefault && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200"><Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />Default</span>}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">{kind}</span>
                  </span>
                </button>
              );
            })}
            <p className="pt-1 text-[11px] text-slate-500">Need another? <Link href="/onboarding/offer-template" className="font-semibold text-indigo-600 hover:underline">Manage offer letter templates</Link></p>
          </div>
        </Modal>
      )}

      {/* Invite Joiner Modal */}
      {modalOpen && (
        <Modal>
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900 mb-1">Invite New Joiner to Pipeline</h3>
            <p className="text-xs text-slate-500 mb-4">
              Send onboarding invite with candidate portal link for document collection
            </p>

            <form onSubmit={handleCreateJoiner} className="space-y-4">
              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Profile photo (optional)</label>
                <div className="flex items-center gap-3">
                  {avatarFile && <span className="max-w-40 truncate text-xs text-slate-600">{avatarFile.name}</span>}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(event) => setAvatarFile(event.target.files?.[0] || null)}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2 text-xs text-slate-700"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">JPG, PNG, WebP or GIF · up to 2 MB</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">First Name *</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Last Name</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Email *</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Phone</label>
                  <PhoneInput value={phone} onChange={setPhone} countryCode={phoneCountryCode} onCountryCodeChange={setPhoneCountryCode} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Designation *</label>
                  <input
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Senior Frontend Engineer"
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Gross monthly salary (INR) *</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={grossMonthlySalary}
                    onChange={(e) => setGrossMonthlySalary(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                    required
                  />
                  <p className="mt-1 text-[11px] text-slate-500">Annual CTC is calculated automatically as gross monthly salary × 12. No salary split is needed.</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Branch</label>
                  <Select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Select Branch...</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Department</label>
                  <Select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Select Department...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Proposed Joining Date *</label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>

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
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Generate Invitation
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {docsFor && <CandidateDocumentsModal candidateId={docsFor.id} candidateName={docsFor.name} onClose={() => setDocsFor(null)} />}
      {joiningAction && <JoiningActionModal action={joiningAction.action} target={joiningAction.target} onClose={() => setJoiningAction(null)} onDone={() => { setJoiningAction(null); loadPipeline(); }} />}
    </div>
  );
}

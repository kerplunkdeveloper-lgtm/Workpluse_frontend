"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppLayout from "@/components/layout/AppLayout";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { assetsApi } from "@/lib/api";
import { toast } from "sonner";
import { ArrowLeft, ClipboardList, RefreshCw } from "lucide-react";

type Approval = {
  id: string;
  stage: string;
  createdAt: string;
  asset: {
    id: string;
    name: string;
    category: string;
    ownershipType: string;
    serialNumber?: string | null;
    notes?: string | null;
    submittedBy?: {
      firstName: string;
      lastName?: string;
      employeeCode?: string | null;
      department?: { name: string } | null;
    } | null;
  };
};

export default function AssetApprovalsPage() {
  const [rows, setRows] = useState<Approval[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await assetsApi.getApprovals();
      setRows(response.data || []);
    } catch {
      toast.error("Could not load asset approvals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function decide(row: Approval, action: "APPROVE" | "REJECT" | "CORRECTION") {
    let comment = "";
    if (action !== "APPROVE") {
      comment = window.prompt(action === "REJECT" ? "Reason for rejection" : "What should the employee correct?") || "";
      if (!comment.trim()) return;
    }
    setBusy(row.id);
    try {
      await assetsApi.decideApproval(row.id, { action, comment });
      toast.success(action === "APPROVE" ? "Approval recorded" : "Employee notified");
      await load();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Could not update approval");
    } finally {
      setBusy(null);
    }
  }

  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"]}>
      <AppLayout>
        <main className="mx-auto max-w-5xl space-y-5 px-4 pb-12 pt-6 sm:px-6">
          <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
              <Link href="/assets" className="inline-flex min-h-10 w-fit shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
                <ArrowLeft className="h-4 w-4" /> Back to assets
              </Link>
              <div className="flex min-w-0 items-center gap-4">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><ClipboardList /></div>
                <div className="min-w-0">
                  <h1 className="text-2xl font-bold text-slate-900">Asset approvals</h1>
                  <p className="mt-1 text-sm text-slate-500">Review employee registrations and record a decision.</p>
                </div>
              </div>
            </div>
            <button onClick={() => void load()} disabled={loading} className="rounded-xl border border-slate-200 p-2.5 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50" aria-label="Refresh approvals">
              <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
            </button>
          </header>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {loading ? (
              <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading asset approvals">{[1, 2, 3].map((item) => <div key={item} className="skeleton-shimmer h-24 rounded-xl" />)}</div>
            ) : rows.length ? (
              <div className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const submitter = row.asset.submittedBy;
                  const submitterName = submitter ? `${submitter.firstName} ${submitter.lastName || ""}`.trim() : "Employee";
                  return (
                    <article key={row.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-semibold text-slate-900">{row.asset.name}</h2>
                          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700">{row.stage} review</span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-slate-700">
                          Submitted by {submitterName}
                          {submitter?.employeeCode ? ` · ${submitter.employeeCode}` : ""}
                          {submitter?.department?.name ? ` · ${submitter.department.name}` : ""}
                        </p>
                        <p className="mt-1 text-sm text-slate-600">
                          {row.asset.category} · {row.asset.ownershipType.replaceAll("_", " ")}
                          {row.asset.serialNumber ? ` · Serial ${row.asset.serialNumber}` : ""}
                        </p>
                        {row.asset.notes && <p className="mt-1 max-w-2xl text-sm text-slate-500">{row.asset.notes}</p>}
                        <p className="mt-2 text-xs text-slate-400">Submitted {new Date(row.createdAt).toLocaleDateString()}</p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <button disabled={busy === row.id} onClick={() => void decide(row, "CORRECTION")} className="rounded-xl border border-amber-200 px-3 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50">Request correction</button>
                        <button disabled={busy === row.id} onClick={() => void decide(row, "REJECT")} className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50">Reject</button>
                        <button disabled={busy === row.id} onClick={() => void decide(row, "APPROVE")} className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve</button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="px-6 py-14 text-center">
                <ClipboardList className="mx-auto text-slate-300" />
                <p className="mt-3 font-semibold text-slate-700">No pending asset approvals</p>
                <p className="mt-1 text-sm text-slate-500">Eligible requests assigned to you will appear here. Your own submissions are excluded; ask another HR/admin or assigned manager to review them.</p>
              </div>
            )}
          </section>
        </main>
      </AppLayout>
    </ProtectedRoute>
  );
}

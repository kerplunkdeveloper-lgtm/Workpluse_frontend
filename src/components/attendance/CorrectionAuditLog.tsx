"use client";

import React, { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { correctionsApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import Pagination from "@/components/ui/Pagination";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";

const VIEWER_ROLES = ["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"];
const DELETER_ROLES = ["SUPER_ADMIN", "COMPANY_ADMIN"];
const EVENTS: Record<string, { label: string; tone: string }> = {
  ADMIN_CORRECTION: { label: "Manual correction", tone: "bg-indigo-50 text-indigo-700" },
  CORRECTION_APPROVED: { label: "Request approved", tone: "bg-emerald-50 text-emerald-700" },
  CORRECTION_REJECTED: { label: "Request rejected", tone: "bg-rose-50 text-rose-700" },
  CORRECTION_LOG_DELETED: { label: "Log deleted", tone: "bg-slate-100 text-slate-600" },
};

interface LogRow {
  id: string;
  createdAt: string;
  eventType: string;
  changedBy: string;
  changedByRole: string | null;
  employeeName: string | null;
  employeeCode: string | null;
  employeeAvatarUrl: string | null;
  changedByAvatarUrl: string | null;
  details: string;
  deletable: boolean;
}

function Person({ caption, name, meta, src }: { caption: string; name: string; meta?: string; src: string | null }) {
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <AuthenticatedImage
        src={src}
        alt=""
        className="h-9 w-9 shrink-0 rounded-full object-cover"
        fallback={<span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-700">{initials}</span>}
      />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{caption}</p>
        <p className="truncate text-xs font-semibold text-slate-900">{name}</p>
        {meta && <p className="truncate text-[11px] text-slate-500">{meta}</p>}
      </div>
    </div>
  );
}

const CHANGE_PATTERN = / ?Status (\S+) → (\S+) · In (.+?) → (.+?) · Out (.+?) → (.+?)\./;

/** Pulls the old → new values out of the entry text so they can be shown side by side. */
const splitDetails = (details: string) => {
  const match = details.match(CHANGE_PATTERN);
  if (!match) return { text: details, changes: [] };
  const [found, oldStatus, newStatus, oldIn, newIn, oldOut, newOut] = match;
  const status = (value: string) => value.replace(/_/g, " ");
  return {
    text: details.replace(found, ""),
    changes: [
      { label: "Punch in", before: oldIn, after: newIn },
      { label: "Punch out", before: oldOut, after: newOut },
      { label: "Status", before: status(oldStatus), after: status(newStatus) },
    ],
  };
};

/** What the record held before the correction, and what it holds after. */
function ChangeTable({ changes }: { changes: { label: string; before: string; after: string }[] }) {
  const shown = (value: string) => (value === "—" ? "Not set" : value);
  return (
    <div className="mt-2.5 max-w-xl overflow-x-auto rounded-lg ring-1 ring-slate-200">
      <table className="w-full text-left text-xs tabular-nums">
        <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <td className="px-3 py-1.5" />
            {changes.map((change) => <th key={change.label} scope="col" className="px-3 py-1.5 font-semibold">{change.label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          <tr>
            <th scope="row" className="px-3 py-1.5 font-semibold text-slate-500">Before</th>
            {changes.map((change) => <td key={change.label} className="whitespace-nowrap px-3 py-1.5 text-slate-600">{shown(change.before)}</td>)}
          </tr>
          <tr>
            <th scope="row" className="px-3 py-1.5 font-semibold text-slate-900">After</th>
            {changes.map((change) => <td key={change.label} className={`whitespace-nowrap px-3 py-1.5 font-semibold text-slate-900 ${change.before === change.after ? "" : "bg-amber-50"}`}>{shown(change.after)}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Who corrected whose attendance. Company admins can delete entries. */
export default function CorrectionAuditLog({ reloadKey }: { reloadKey: number }) {
  const role = String(useAuth().role);
  const canView = VIEWER_ROLES.includes(role);
  const canDelete = DELETER_ROLES.includes(role);
  const [rows, setRows] = useState<LogRow[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [version, setVersion] = useState(0);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    correctionsApi
      .getAuditLog(page, pageSize)
      .then((res) => {
        if (!active) return;
        setRows(res.records || []);
        setTotal(res.total || 0);
        setTotalPages(res.totalPages || 1);
        if (page > (res.totalPages || 1)) setPage(res.totalPages || 1);
        setState("ready");
      })
      .catch(() => active && setState("failed"));
    return () => {
      active = false;
    };
  }, [canView, page, pageSize, reloadKey, version]);

  if (!canView) return null;

  const remove = async (row: LogRow) => {
    if (!window.confirm("Delete this log entry? The deletion is still recorded with your name in Audit Logs. The attendance record is not changed.")) return;
    setDeleting(row.id);
    try {
      await correctionsApi.deleteAuditLog(row.id);
      toast.success("Log entry deleted");
      setVersion((value) => value + 1);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Could not delete the log entry");
    } finally {
      setDeleting(null);
    }
  };

  return (
    <section className="space-y-3" aria-labelledby="correction-audit-title">
      <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.06]">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 id="correction-audit-title" className="text-sm font-semibold text-slate-950">Correction audit log</h3>
          <p className="mt-0.5 text-xs text-slate-500">Who changed whose attendance, when and why.</p>
        </div>
        {state === "loading" ? (
          <div className="space-y-2 p-5" aria-busy="true">{[0, 1, 2].map((item) => <div key={item} className="skeleton-shimmer h-12 rounded-xl" />)}</div>
        ) : state === "failed" ? (
          <p className="px-5 py-8 text-center text-xs text-rose-600">Could not load the audit log. Use Refresh to try again.</p>
        ) : rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-xs text-slate-500">No corrections recorded yet.</p>
        ) : (
          <ul className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto overscroll-contain" tabIndex={0} aria-label="Correction audit log entries">
            {rows.map((row) => {
              const event = EVENTS[row.eventType] || EVENTS.ADMIN_CORRECTION;
              // A deletion record quotes the removed text, so it is shown as written.
              const { text, changes } = row.eventType === "CORRECTION_LOG_DELETED" ? { text: row.details, changes: [] } : splitDetails(row.details);
              return (
                <li key={row.id} className="flex items-start gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-8 gap-y-2">
                        <Person caption="Employee" name={row.employeeName || "Employee"} meta={row.employeeCode || undefined} src={row.employeeAvatarUrl} />
                        <Person caption="Corrected by" name={row.changedBy} meta={row.changedByRole?.replace(/_/g, " ")} src={row.changedByAvatarUrl} />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${event.tone}`}>{event.label}</span>
                        <span className="text-[11px] text-slate-500">{new Date(row.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                      </div>
                    </div>
                    {changes.length > 0 && <ChangeTable changes={changes} />}
                    <p className="mt-2 break-words text-xs leading-5 text-slate-600">{text}</p>
                  </div>
                  {canDelete && row.deletable && (
                    <button type="button" onClick={() => void remove(row)} disabled={deleting === row.id} aria-label="Delete log entry" title="Delete log entry" className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {total > 0 && (
        <Pagination page={page} totalPages={totalPages} total={total} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} noun="entries" />
      )}
    </section>
  );
}

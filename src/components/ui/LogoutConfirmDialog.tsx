"use client";

import { LogOut, X } from "lucide-react";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";

export default function LogoutConfirmDialog({
  open,
  userName,
  avatarUrl,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  userName?: string;
  avatarUrl?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-4" role="presentation" onClick={onCancel}>
      <div className="w-full max-w-[480px] rounded-[28px] border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:p-7" role="dialog" aria-modal="true" aria-labelledby="logout-dialog-title" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-rose-50 text-rose-600 sm:h-[50px] sm:w-[50px]">
              {avatarUrl ? (
                <AuthenticatedImage src={avatarUrl} alt={userName ? `${userName} avatar` : "Account avatar"} className="h-full w-full object-cover" fallback={<LogOut className="h-5 w-5" />} />
              ) : <LogOut className="h-5 w-5" />}
            </span>
            <div className="min-w-0 pt-0.5">
              <h2 id="logout-dialog-title" className="text-base font-bold text-slate-900 sm:text-lg">Sign out of Clocked?</h2>
              <p className="mt-1.5 text-sm leading-[1.6] text-slate-500">{userName ? `You are signed in as ${userName}. ` : ""}Your current session will end on this device. Unsaved form entries will be lost.</p>
            </div>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close sign out dialog" className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 sm:w-auto sm:py-2.5">Stay signed in</button>
          <button type="button" onClick={onConfirm} className="w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-rose-700 sm:w-auto sm:py-2.5">Sign out</button>
        </div>
      </div>
    </div>
  );
}

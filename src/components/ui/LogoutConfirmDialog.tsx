"use client";

import { LogOut, X } from "lucide-react";

export default function LogoutConfirmDialog({
  open,
  userName,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  userName?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="presentation" onClick={onCancel}>
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="logout-dialog-title" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600"><LogOut className="h-5 w-5" /></span>
            <div>
              <h2 id="logout-dialog-title" className="text-base font-bold text-slate-900">Sign out of Clocked?</h2>
              <p className="mt-1 text-sm leading-5 text-slate-500">{userName ? `You are signed in as ${userName}. ` : ""}Your current session will end on this device. Unsaved form entries will be lost.</p>
            </div>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close sign out dialog" className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Stay signed in</button>
          <button type="button" onClick={onConfirm} className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700">Sign out</button>
        </div>
      </div>
    </div>
  );
}

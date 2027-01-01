"use client";

import React, { useEffect, useState } from "react";
import { AlarmClock } from "lucide-react";
import { useAttendance } from "@/context/AttendanceContext";
import { policyApi } from "@/lib/api";
import { playAlarmSound, unlockNotificationSound } from "@/lib/notificationSound";

/** Blocks the screen and rings while the signed-in person's break or lunch is past its allowance. */
export default function PauseOverdueAlarm() {
  const { todayStatus, endBreak, endLunch, isActionLoading, refreshStatus } = useAttendance();
  const [settings, setSettings] = useState({ enabled: true, snoozeMinutes: 5 });
  const [now, setNow] = useState(() => Date.now());
  const [snooze, setSnooze] = useState<{ pause: string; until: number } | null>(null);

  const onPause = Boolean(todayStatus?.isOnBreak && todayStatus?.activePauseStartedAt && !todayStatus?.flexiblePunching && todayStatus?.activePauseType !== "PAUSE");
  const isLunch = todayStatus?.activePauseType === "LUNCH";
  const shift = todayStatus?.shift;
  const included = isLunch ? shift?.lunchIncluded !== false : shift?.breakIncluded !== false;
  const allowance = Number((isLunch ? shift?.lunchMinutes : shift?.breakMinutes) || 0);
  const used = Number((isLunch ? todayStatus?.totalLunchMinutes : todayStatus?.totalBreakMinutes) || 0);
  const startedAt = onPause ? new Date(todayStatus!.activePauseStartedAt as string).getTime() : 0;
  const overdueMs = onPause && included && allowance > 0 ? now - startedAt - Math.max(0, allowance - used) * 60_000 : -1;
  const pauseKey = String(todayStatus?.activePauseStartedAt || "");
  const snoozed = snooze?.pause === pauseKey && now < snooze.until;
  const ringing = settings.enabled && overdueMs >= 0 && !snoozed;
  const label = isLunch ? "Lunch" : "Break";

  useEffect(() => {
    if (!onPause) return;
    policyApi.get().then((res: any) => {
      const policy = res?.data ?? res?.policy ?? res;
      setSettings({
        enabled: policy?.pauseOverdueAlertEnabled !== false,
        snoozeMinutes: Number(policy?.pauseOverdueRepeatMinutes) || 5,
      });
    }).catch(() => {});
    const timer = setInterval(() => setNow(Date.now()), 1000);
    window.addEventListener("pointerdown", unlockNotificationSound);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", unlockNotificationSound);
    };
  }, [onPause]);

  useEffect(() => {
    if (!ringing) return;
    const ring = () => {
      playAlarmSound();
      navigator.vibrate?.([400, 200, 400]);
    };
    ring();
    const timer = setInterval(() => {
      ring();
      // The pause may have been ended from another device.
      void refreshStatus(true);
    }, Math.max(1, settings.snoozeMinutes) * 60_000);
    return () => clearInterval(timer);
  }, [ringing, refreshStatus, settings.snoozeMinutes]);

  if (!ringing) return null;
  const overdueMinutes = Math.floor(overdueMs / 60_000);

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="pause-alarm-title" className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 animate-pulse items-center justify-center rounded-full bg-rose-100 text-rose-600">
          <AlarmClock className="h-7 w-7" />
        </div>
        <h2 id="pause-alarm-title" className="mt-4 text-xl font-bold text-slate-950">{label} time is over</h2>
        <p className="mt-2 text-sm text-slate-600">
          {overdueMinutes > 0 ? `You are ${overdueMinutes} minute${overdueMinutes === 1 ? "" : "s"} over your ${label.toLowerCase()}.` : `Your ${label.toLowerCase()} allowance has just ended.`}
        </p>
        <button type="button" disabled={isActionLoading} onClick={() => void (isLunch ? endLunch() : endBreak())} className="mt-5 w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
          End {label.toLowerCase()} now
        </button>
        <button type="button" onClick={() => setSnooze({ pause: pauseKey, until: Date.now() + settings.snoozeMinutes * 60_000 })} className="mt-2 w-full rounded-xl px-4 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100">
          Remind me in {settings.snoozeMinutes} minutes
        </button>
        <button type="button" onClick={playAlarmSound} className="mt-2 text-xs font-medium text-indigo-600 underline decoration-indigo-200 underline-offset-2 hover:text-indigo-800">
          No sound? Tap here to enable and test it
        </button>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { Home, Loader2, MapPin, Play, ShieldCheck, Square, Timer } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useAttendance } from "@/context/AttendanceContext";
import { permissionsApi } from "@/lib/api";
import { INDIA_TIME_ZONE, todayLocalKey } from "@/lib/utils";
import Modal from "@/components/ui/Modal";

const clockMinutes = (value?: string | null) => {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
};

const nowInIndia = (now: number) => {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: INDIA_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now));
  return Number(parts.find((p) => p.type === "hour")?.value || 0) * 60 + Number(parts.find((p) => p.type === "minute")?.value || 0);
};

const duration = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;

/**
 * One button for today's approved permission, in place of the old full-width banner. It shows nothing when there is
 * no permission to act on. The popup holds the details and, at the office, the Start / End timer.
 */
export default function PermissionQuickButton({ variant = "dark", className = "" }: { variant?: "dark" | "light"; className?: string }) {
  const { user } = useAuth();
  const ctx = useAttendance();
  const [requests, setRequests] = useState<any[]>([]);
  const [awaySession, setAwaySession] = useState<{ mode: string; label: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const isEmployee = user?.role === "EMPLOYEE";

  const load = useCallback(async () => {
    if (!isEmployee) return;
    try {
      const res = await permissionsApi.my();
      setRequests(res?.data?.requests || []);
      setAwaySession(res?.data?.awaySession || null);
    } catch {
      // The punch panel stays usable when the permissions endpoint is unavailable.
    }
  }, [isEmployee]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      setNow(Date.now());
      void load();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!isEmployee) return null;

  const today = todayLocalKey();
  const permission = requests.find((r) => r.date?.slice(0, 10) === today && r.status === "APPROVED" && !r.endedAt);
  if (!permission) return null;

  const running = Boolean(permission.startedAt);
  const start = clockMinutes(permission.startTime);
  const end = clockMinutes(permission.endTime);
  const minutesNow = nowInIndia(now);
  const hasWindow = start !== null && end !== null;
  if (!running && hasWindow && minutesNow >= end) return null;

  const beforeWindow = !running && hasWindow && minutesNow < start;
  const creditedAutomatically = Boolean(awaySession) && !running;
  const canUseLocation = Boolean(awaySession) || (Boolean(ctx.currentLocation) && ctx.isWithinGeofence);
  const elapsed = running ? Math.max(0, Math.floor((now - new Date(permission.startedAt).getTime()) / 60000)) : 0;
  const range = `${permission.startTime || "Today"}${permission.endTime ? `–${permission.endTime}` : ""}`;

  const act = async () => {
    if (!awaySession && !ctx.currentLocation) {
      await ctx.retryLocation();
      return;
    }
    setBusy(true);
    try {
      const payload = { ...(ctx.currentLocation || {}), locationLabel: ctx.currentPlace || undefined };
      const res = running ? await permissionsApi.end(permission.id, payload) : await permissionsApi.start(permission.id, payload);
      if (res?.success) {
        toast.success(running ? "Permission timer stopped" : "Permission timer started");
        await load();
        setOpen(false);
      } else toast.error(res?.message || "Permission update failed");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || "Permission update failed");
    } finally {
      setBusy(false);
    }
  };

  const buttonClass = variant === "dark"
    ? "border border-white/10 bg-white/10 text-slate-100 hover:bg-white/15"
    : "border border-indigo-200 bg-white text-indigo-800 shadow-sm hover:bg-indigo-50";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-2xl px-3 py-3 text-sm font-semibold transition ${buttonClass} ${className}`}
      >
        {running ? <Timer className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" /> : <ShieldCheck className={`h-4 w-4 shrink-0 ${variant === "dark" ? "text-indigo-300" : "text-indigo-600"}`} aria-hidden="true" />}
        <span className="truncate">{running ? `Permission running · ${duration(elapsed)}` : `Permission · ${range}`}</span>
      </button>

      {open && (
        <Modal
          onClose={() => setOpen(false)}
          title="Approved permission"
          description={`${range} IST${permission.reason ? ` · ${permission.reason}` : ""}`}
          icon={<ShieldCheck className="h-5 w-5" />}
          size="md"
          busy={busy}
          footer={
            creditedAutomatically ? (
              <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Close</button>
            ) : (
              <>
                <button type="button" onClick={() => setOpen(false)} disabled={busy} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">Close</button>
                <button
                  type="button"
                  onClick={() => void act()}
                  disabled={busy || beforeWindow || !canUseLocation}
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-md transition disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none ${running ? "bg-gradient-to-r from-rose-600 to-pink-600" : "bg-gradient-to-r from-indigo-600 to-violet-600"}`}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : running ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                  {running ? "End permission" : beforeWindow ? `Starts at ${permission.startTime}` : "Start permission"}
                </button>
              </>
            )
          }
        >
          <div className="space-y-3 text-sm">
            {creditedAutomatically ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <p className="inline-flex items-center gap-2 font-bold text-emerald-700"><Home className="h-4 w-4" /> {awaySession?.label} · credited automatically</p>
                <p className="mt-1 text-xs leading-relaxed text-emerald-700/80">These hours are already approved and count as permission time. You do not need to start or end anything while you work away from the office.</p>
              </div>
            ) : (
              <>
                {running && <p className="rounded-2xl bg-emerald-50 px-4 py-3 font-semibold text-emerald-700">Permission time captured: {duration(elapsed)}</p>}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-500">
                  {awaySession ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700"><Home className="h-3.5 w-3.5" /> {awaySession.label} · office location not needed</span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-indigo-600" /> Office geofence required</span>
                      {ctx.distanceToBranch !== null && <span>{Math.round(ctx.distanceToBranch)}m from office</span>}
                    </>
                  )}
                </div>
                {!awaySession && !canUseLocation && !beforeWindow && (
                  <button type="button" onClick={() => void ctx.retryLocation()} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900">
                    <MapPin className="h-3.5 w-3.5" /> {ctx.locationStatus === "locating" ? "Finding office location…" : ctx.currentLocation ? "Move inside office range" : "Allow GPS to continue"}
                  </button>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

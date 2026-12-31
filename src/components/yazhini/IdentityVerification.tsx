"use client";

import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { KeyRound, PhoneCall, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { aiApi } from "@/lib/api";

type PendingCall = {
  callId: string;
  purpose: string;
  status: string;
  createdAt: string;
  verified: boolean;
};

function countdownLabel(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function errorMessage(error: unknown, fallback: string) {
  return isAxiosError<{ message?: string }>(error) && error.response?.data?.message
    ? error.response.data.message
    : fallback;
}

/** OTP check for the signed-in person's own active calls. `hideWhenEmpty` keeps it off the HR desk until a call needs it. */
export default function IdentityVerification({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const [calls, setCalls] = useState<PendingCall[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [otpSecondsLeft, setOtpSecondsLeft] = useState<Record<string, number>>({});
  const [verifiedUntil, setVerifiedUntil] = useState<Record<string, number>>({});
  const [clock, setClock] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      setCalls(await aiApi.yazhiniIdentityPending());
    } catch (error: unknown) {
      setLoadError(errorMessage(error, "Could not load active Clocked calls."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!Object.values(otpSecondsLeft).some((seconds) => seconds > 0) && !Object.keys(verifiedUntil).length) return;
    const timer = window.setInterval(() => {
      setClock(Date.now());
      setOtpSecondsLeft((current) => Object.fromEntries(
        Object.entries(current).map(([callId, seconds]) => [callId, Math.max(0, seconds - 1)]),
      ));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpSecondsLeft, verifiedUntil]);

  const requestCode = async (callId: string) => {
    setBusy(callId);
    try {
      const result = await aiApi.yazhiniRequestOtp(callId);
      const ttl = Number(result?.expiresInSeconds);
      const expiresIn = Number.isFinite(ttl) && ttl > 0 ? Math.min(ttl, 3600) : 300;
      setSent((current) => ({ ...current, [callId]: true }));
      setOtpSecondsLeft((current) => ({ ...current, [callId]: Math.ceil(expiresIn) }));
      setVerifiedUntil((current) => { const next = { ...current }; delete next[callId]; return next; });
      setCodes((current) => ({ ...current, [callId]: "" }));
      toast.success("A verification code was sent to your registered mobile number.");
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Could not send a verification code."));
    } finally {
      setBusy(null);
    }
  };

  const verifyCode = async (callId: string) => {
    const otp = codes[callId] || "";
    if (!/^\d{6}$/.test(otp)) {
      toast.error("Enter the six digit code from your SMS.");
      return;
    }
    setBusy(callId);
    try {
      const result = await aiApi.yazhiniVerifyOtp(callId, otp);
      const expiry = result?.expiresAt ? Date.parse(result.expiresAt) : NaN;
      if (Number.isFinite(expiry)) setVerifiedUntil((current) => ({ ...current, [callId]: expiry }));
      setSent((current) => ({ ...current, [callId]: false }));
      setOtpSecondsLeft((current) => { const next = { ...current }; delete next[callId]; return next; });
      setCodes((current) => ({ ...current, [callId]: "" }));
      toast.success("Identity verified for this Clocked call.");
      await load();
    } catch (error: unknown) {
      setCodes((current) => ({ ...current, [callId]: "" }));
      if (isAxiosError(error) && error.response?.status === 410) {
        setSent((current) => ({ ...current, [callId]: false }));
        setOtpSecondsLeft((current) => { const next = { ...current }; delete next[callId]; return next; });
      }
      toast.error(errorMessage(error, "Code verification failed. Request a new code if needed."));
    } finally {
      setBusy(null);
    }
  };

  if (hideWhenEmpty && calls.length === 0 && !loadError) return null;

  return (
    <section id="verify" aria-label="Active calls requiring identity verification" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-950">Verify my call</h2>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Refresh</button>
      </div>
      <p className="text-sm text-slate-600">Request a code to your registered mobile and enter it here. Never say the code aloud on the call.</p>
      {loadError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{loadError}</p>}
      {loading ? <div className="h-36 animate-pulse rounded-2xl bg-slate-100" />
        : calls.length === 0 ? <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center text-sm text-slate-600">There are no active Clocked calls waiting for identity verification.</p>
        : calls.map((call) => <article key={call.callId} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-700"><PhoneCall className="h-5 w-5" /></span><div><h3 className="font-semibold text-slate-950">HR support call</h3><p className="text-xs text-slate-500">{call.purpose.replaceAll("_", " ").toLowerCase()} · {new Date(call.createdAt).toLocaleString()}</p></div></div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${(verifiedUntil[call.callId] ? verifiedUntil[call.callId] > clock : call.verified) ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{(verifiedUntil[call.callId] ? verifiedUntil[call.callId] > clock : call.verified) ? "Verified" : "Verification needed"}</span>
          </div>
          {(() => {
            const secondsLeft = otpSecondsLeft[call.callId] || 0;
            const expiry = verifiedUntil[call.callId];
            const isVerified = expiry ? expiry > clock : call.verified;
            return <>
          {isVerified && expiry && <p className="mt-3 text-xs text-emerald-700">Verification remains active until {new Date(expiry).toLocaleTimeString()}.</p>}
          {!isVerified && <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
            {!sent[call.callId] ? <button type="button" disabled={busy === call.callId} onClick={() => void requestCode(call.callId)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"><KeyRound className="h-4 w-4" />{busy === call.callId ? "Sending…" : "Send code to registered mobile"}</button>
              : <><p aria-live="polite" className={`text-xs ${secondsLeft ? "text-slate-500" : "font-medium text-rose-700"}`}>{secondsLeft ? `Code expires in ${countdownLabel(secondsLeft)}.` : "Code expired. Request a new one."}</p><form onSubmit={(event) => { event.preventDefault(); void verifyCode(call.callId); }} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="block flex-1 text-sm font-medium text-slate-700">Six digit SMS code<input type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={codes[call.callId] || ""} onChange={(event) => setCodes((current) => ({ ...current, [call.callId]: event.target.value.replace(/\D/g, "").slice(0, 6) }))} className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 tracking-[0.2em] outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" aria-label="Six digit SMS code" /></label>
                <div className="flex gap-2"><button type="submit" disabled={busy === call.callId || !secondsLeft || (codes[call.callId] || "").length !== 6} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">{busy === call.callId ? "Checking…" : "Verify in Clocked"}</button><button type="button" disabled={busy === call.callId} onClick={() => void requestCode(call.callId)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">Resend</button></div>
              </form></>}
          </div>}
            </>;
          })()}
        </article>)}
    </section>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import { useAuth, WorkspaceChoice } from "@/context/AuthContext";
import Link from "next/link";
import { Lock, Mail, Phone, ArrowRight, Loader2, Eye, EyeOff, Building2 } from "lucide-react";
import AuthShell, {
  AuthDivider,
  authIcon,
  authInput,
  authInputWrap,
  authLabel,
  authPrimaryButton,
  authSecondaryButton,
} from "@/components/ui/AuthShell";
import { authApi } from "@/lib/api";
import { toast } from "sonner";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (res: { credential: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

export default function LoginPage() {
  const { login, loginWithGoogle } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [ssoLoading, setSsoLoading] = useState(false);
  const [workspaceOptions, setWorkspaceOptions] = useState<WorkspaceChoice[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
  const loginWithGoogleRef = useRef(loginWithGoogle);

  useEffect(() => {
    loginWithGoogleRef.current = loginWithGoogle;
  }, [loginWithGoogle]);

  useEffect(() => {
    if (!googleClientId) return;
    const existing = document.getElementById("google-gis");
    const mount = () => {
      const el = document.getElementById("google-signin");
      if (!el || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (res) => {
          if (res?.credential) await loginWithGoogleRef.current(res.credential);
        },
      });
      el.innerHTML = "";
      window.google.accounts.id.renderButton(el, {
        theme: "outline",
        size: "large",
        width: 360,
        text: "continue_with",
      });
    };
    if (existing && window.google?.accounts?.id) {
      mount();
      return;
    }
    const script = document.createElement("script");
    script.id = "google-gis";
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = mount;
    document.body.appendChild(script);
  }, [googleClientId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const result = await login(email, password, undefined, selectedWorkspaceId || undefined);
    if (result.workspaces?.length) {
      setWorkspaceOptions(result.workspaces);
      setSelectedWorkspaceId("");
      toast.info("Select the workspace you want to open, then sign in again.");
    }
    setSubmitting(false);
  };

  const handleSso = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast.error("Enter your work email first to continue with company SSO.");
      return;
    }
    setSsoLoading(true);
    try {
      const result = await authApi.discoverSso(cleanEmail);
      if (!result?.enabled || !result.startUrl) {
        toast.error("Company SSO is not enabled for this account.");
        return;
      }
      window.location.assign(result.startUrl);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Company SSO is temporarily unavailable.");
    } finally {
      setSsoLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Sign in to Clocked"
      description="Use your work email, personal email, or employee code to continue to your workspace."
      asideTitle="Everything your workplace needs, in rhythm."
      asideDescription="Check attendance, approve leave, and keep payroll-ready records moving from one beautifully simple workspace."
      points={[
        "Attendance with GPS and offline punch sync",
        "Leave, people, and shifts in one workspace",
        "Payroll-ready records with a clear audit trail",
      ]}
      footer={
        <>
          New organization?{" "}
          <Link href="/register" className="font-semibold text-indigo-600 hover:text-indigo-700">
            Start a free trial
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="login-email" className={authLabel}>Work email, phone number, or employee code</label>
          <div className={authInputWrap()}>
            {/^[+\d\s()-]*$/.test(email) && email.length > 0 ? <Phone className={authIcon} /> : <Mail className={authIcon} />}
            <input
              type="text"
              inputMode="text"
              id="login-email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setWorkspaceOptions([]);
                setSelectedWorkspaceId("");
              }}
              placeholder="you@company.com or +91 9876543210"
              className={authInput}
              required
            />
          </div>
        </div>

        {workspaceOptions.length > 0 ? (
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
            <label htmlFor="login-workspace" className="mb-1.5 block text-[13px] font-semibold text-slate-700">Choose workspace</label>
            <select
              id="login-workspace"
              value={selectedWorkspaceId}
              onChange={(e) => setSelectedWorkspaceId(e.target.value)}
              className="h-11 w-full rounded-xl border border-indigo-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              required
            >
              <option value="">Select your workspace</option>
              {workspaceOptions.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
            </select>
            <p className="mt-2 text-xs leading-5 text-indigo-900/70">This login is connected to more than one workspace. Choose the correct one to continue.</p>
          </div>
        ) : null}

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="text-[13px] font-semibold text-slate-700">Password</label>
            <Link href="/forgot-password" className="text-[13px] font-semibold text-indigo-600 hover:text-indigo-700">
              Forgot password?
            </Link>
          </div>
          <div className={authInputWrap()}>
            <Lock className={authIcon} />
            <input
              type={showPassword ? "text" : "password"}
              id="login-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              className={authInput}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={submitting} data-busy={submitting} className={`${authPrimaryButton} wp-login-btn`}>
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              {workspaceOptions.length > 0 ? "Continue to workspace" : "Sign in"}
              <ArrowRight className="h-4 w-4 transition-transform group-hover/btn:translate-x-0.5" />
            </>
          )}
        </button>
      </form>

      <AuthDivider>or continue with</AuthDivider>

      <div className="space-y-3">
        {googleClientId ? <div id="google-signin" className="flex min-h-[44px] justify-center" /> : null}
        <button type="button" onClick={handleSso} disabled={ssoLoading} className={authSecondaryButton}>
          {ssoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-[18px] w-[18px] text-slate-500" />}
          Company SSO
        </button>
      </div>
    </AuthShell>
  );
}

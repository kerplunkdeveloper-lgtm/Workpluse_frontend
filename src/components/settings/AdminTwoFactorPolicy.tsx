"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { orgApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { ShieldCheck } from "lucide-react";
import { SettingsCard, Switch } from "@/components/settings/SettingsUI";

type ApiError = { response?: { data?: { message?: string } } };

/** Workspace switch that makes two-step verification mandatory for company admins. */
export default function AdminTwoFactorPolicy() {
  const { user, refreshUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const required = Boolean(user?.organization?.requireAdminTwoFactor);
  const ownTwoFactor = Boolean(user?.twoFactorEnabled);

  const toggle = async () => {
    setSaving(true);
    try {
      await orgApi.update({ requireAdminTwoFactor: !required });
      await refreshUser();
      toast.success(!required ? "Admins now need two-step verification." : "Two-step verification is now optional for admins.");
    } catch (error) {
      toast.error((error as ApiError)?.response?.data?.message || "Could not update the security policy");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard
      icon={<ShieldCheck className="h-5 w-5" />}
      title="Admin two-step verification"
      description="When on, every company admin must use an authenticator app to sign in. Admins without it are asked to set it up before they can continue."
    >
      <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">Require for all admins</p>
          <p className="text-xs text-slate-500">Currently {required ? "required" : "optional"}</p>
        </div>
        <Switch label="Require two-step verification for all admins" checked={required} onChange={() => void toggle()} disabled={saving || (!required && !ownTwoFactor)} />
      </div>
      {!required && !ownTwoFactor && (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
          Turn on two-step verification for your own account first, on the{" "}
          <Link href="/security" className="font-semibold underline">security page</Link>, so you are not locked out.
        </p>
      )}
    </SettingsCard>
  );
}

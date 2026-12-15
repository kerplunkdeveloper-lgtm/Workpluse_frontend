"use client";

import React, { useState, useEffect, type ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { authApi, billingApi, orgApi, employeesApi } from "@/lib/api";
import {
  Building2,
  Check,
  CreditCard,
  Download,
  FileText,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Plug,
  Save,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import PhoneInput, { getCountryCodeFromPhone, sanitizePhone, toE164, validatePhone, type CountryCode } from "@/components/ui/PhoneInput";
import { unwrapList } from "@/lib/utils";
import { trialDaysLabel, trialDaysRemaining } from "@/components/billing/WorkspaceBilling";
import type { SubscriptionPlanOption } from "@/types";
import WebhooksSettings from "@/components/settings/WebhooksSettings";
import AdminTwoFactorPolicy from "@/components/settings/AdminTwoFactorPolicy";
import { confirmDialog } from "@/components/ui/confirmDialog";
import CompanyLogoSetting from "@/components/settings/CompanyLogoSetting";
import Select from "@/components/ui/Select";
import CompanyLogo from "@/components/ui/CompanyLogo";
import { Field, SettingsCard, Switch, inputClass, primaryButtonClass } from "@/components/settings/SettingsUI";
import BiometricSettings from "@/components/settings/BiometricSettings";
import EmployeeDocumentRequirementsSetting from "@/components/settings/EmployeeDocumentRequirementsSetting";

const COMMON_TIMEZONES: [string, string][] = [
  ["Asia/Kolkata", "India (IST, UTC+5:30)"],
  ["Asia/Dubai", "UAE (GST, UTC+4)"],
  ["Asia/Singapore", "Singapore (UTC+8)"],
  ["Europe/London", "UK (GMT/BST)"],
  ["America/New_York", "US Eastern"],
  ["America/Chicago", "US Central"],
  ["America/Los_Angeles", "US Pacific"],
  ["Australia/Sydney", "Sydney"],
  ["UTC", "UTC"],
];

type TabId = "general" | "people" | "security" | "integrations" | "billing";

// Older links point at individual sections; each one opens the tab that now holds it.
const TAB_FOR_HASH: Record<string, TabId> = {
  general: "general", company: "general", timezone: "general",
  people: "people", documents: "people",
  security: "security", sso: "security",
  integrations: "integrations", biometric: "integrations", webhooks: "integrations",
  billing: "billing", plans: "billing", overview: "billing",
};

export default function SubscriptionSettingsView({ setupChecklist, onUnlock }: { setupChecklist?: ReactNode; onUnlock?: () => void }) {
  const { user, refreshUser } = useAuth();
  const isLocked = Boolean(user?.planLocked || user?.organization?.planLocked);
  // A workspace that cannot be used until it is paid for opens straight on billing.
  const [tab, setTab] = useState<TabId>(isLocked || user?.entitlement?.allowApp === false ? "billing" : "general");

  useEffect(() => {
    const fromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const target = params.has("checkout") || params.has("billing") ? "billing" : TAB_FOR_HASH[window.location.hash.slice(1)];
      if (target) setTab(target);
    };
    queueMicrotask(fromUrl);
    window.addEventListener("hashchange", fromUrl);
    return () => window.removeEventListener("hashchange", fromUrl);
  }, []);

  // On phones the tab bar scrolls sideways; keep the open tab visible.
  useEffect(() => {
    const active = document.getElementById(`settings-tab-${tab}`);
    const bar = active?.parentElement;
    if (active && bar) bar.scrollTo({ left: active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2 });
  }, [tab]);

  const openTab = (next: TabId) => {
    setTab(next);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}#${next}`);
  };
  const [plans, setPlans] = useState<SubscriptionPlanOption[]>([]);
  const [billingCycle, setBillingCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [couponCode, setCouponCode] = useState("");
  const [upgradingPlan, setUpgradingPlan] = useState<string | null>(null);
  const [offerQuotes, setOfferQuotes] = useState<{ plan: string; ok: boolean; text: string }[] | null>(null);
  const [checkingOffer, setCheckingOffer] = useState(false);

  // Shows what the typed offer code does on each paid plan before anyone pays.
  const checkOffer = async () => {
    const code = couponCode.trim();
    if (!code) return;
    setCheckingOffer(true);
    try {
      const results = await Promise.all(
        ["STARTER", "PROFESSIONAL", "ENTERPRISE"].map(async (plan) => {
          const name = plans.find((p: any) => p.id === plan)?.name || plan;
          try {
            const res = await billingApi.quote({ plan, billingCycle, couponCode: code });
            const d = res?.data;
            const text = d?.free
              ? `${name}: free (you save ₹${Number(d.discountAmountInr).toLocaleString("en-IN")})`
              : `${name}: pay ₹${Number(d?.amountInr).toLocaleString("en-IN")} (save ₹${Number(d?.discountAmountInr).toLocaleString("en-IN")})`;
            return { plan, ok: true, text };
          } catch (err: any) {
            return { plan, ok: false, text: `${name}: ${err?.response?.data?.message?.replace(/Offer \S+ /, "Offer ") || "not available"}` };
          }
        }),
      );
      setOfferQuotes(results);
    } finally {
      setCheckingOffer(false);
    }
  };
  const [orgForm, setOrgForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    taxId: "",
    timezone: "Asia/Kolkata",
  });
  const [orgPhoneCountryCode, setOrgPhoneCountryCode] = useState<CountryCode>("+91");
  const [isSavingOrg, setIsSavingOrg] = useState(false);
  const [orders, setOrders] = useState<any[]>([]);
  const [activeEmployeesCount, setActiveEmployeesCount] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [ssoForm, setSsoForm] = useState({ enabled: false, issuer: "", clientId: "", clientSecret: "", emailDomain: "" });
  const [ssoCallbackUrl, setSsoCallbackUrl] = useState("");
  const [isSavingSso, setIsSavingSso] = useState(false);

  useEffect(() => {
    if (user?.organization) {
      setOrgForm({
        name: user.organization.name || "",
        email: user.organization.email || user.email || "",
        phone: sanitizePhone(user.organization.phone || "", getCountryCodeFromPhone(user.organization.phone || "")),
        address: user.organization.address || "",
        taxId: user.organization.taxId || "",
        timezone: user.organization.timezone || "Asia/Kolkata",
      });
      setOrgPhoneCountryCode(getCountryCodeFromPhone(user.organization.phone || ""));
    }
  }, [user]);

  useEffect(() => {
    orgApi.get().then((res) => {
      const sso = res?.data?.sso;
      if (sso) {
        setSsoCallbackUrl(sso.callbackUrl || "");
        setSsoForm((current) => ({ ...current, enabled: Boolean(sso.enabled), issuer: sso.issuer || "", clientId: sso.clientId || "", emailDomain: sso.emailDomain || "" }));
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    async function loadPlans() {
      try {
        const res = await authApi.getPlans();
        if (res?.success && Array.isArray(res.plans) && res.plans.length > 0) {
          setPlans(res.plans);
        }
      } catch (err) {
        console.error("Failed to load plans from backend:", err);
        toast.error("Subscription plans are temporarily unavailable.");
      }
    }
    loadPlans();
    billingApi.orders().then((res) => setOrders(unwrapList(res).length ? unwrapList(res) : res?.data || [])).catch(() => {});
    employeesApi
      .list({ page: 1, limit: 1, status: "ACTIVE" })
      .then((res) => setActiveEmployeesCount(res?.total ?? unwrapList(res).length))
      .catch(() => {});
  }, []);

  const handleUpgrade = async (planId: string) => {
    if (planId === "FREE_TRIAL") return;
    setUpgradingPlan(planId);
    try {
      const idempotencyKey = typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const checkout = await billingApi.checkout({ plan: planId, billingCycle, couponCode: couponCode.trim() || undefined, idempotencyKey });
      // A 100%-off offer leaves nothing to pay: the server has already activated
      // the plan, so there is no Razorpay window to open.
      if (checkout?.success && checkout.data?.activated) {
        const planName = plans.find((plan: any) => plan.id === planId)?.name || planId;
        toast.success(`Offer applied. Your ${planName} plan is now active.`);
        setCouponCode("");
        await refreshUser();
        billingApi.orders().then((res) => setOrders(unwrapList(res).length ? unwrapList(res) : res?.data || [])).catch(() => {});
        return;
      }
      if (checkout?.success && (checkout.data?.razorpayOrderId || checkout.data?.razorpaySubscriptionId)) {
        if (Number(checkout.data.discountAmountInr || 0) > 0) {
          toast.success(`Offer applied. You save ₹${Number(checkout.data.discountAmountInr).toLocaleString("en-IN")}.`);
        }
        let paymentConfirmed = false;
        let reconcileTimer: ReturnType<typeof setTimeout> | undefined;
        const reconcileDeadline = Date.now() + 2 * 60 * 1000;
        const stopReconciliation = () => {
          paymentConfirmed = true;
          if (reconcileTimer) clearTimeout(reconcileTimer);
        };
        const reconcilePayment = async () => {
          if (paymentConfirmed || Date.now() >= reconcileDeadline) return;
          try {
            const res = await billingApi.orders();
            const latestOrders = unwrapList(res).length ? unwrapList(res) : res?.data || [];
            setOrders(latestOrders);
            const currentOrder = latestOrders.find((order: any) => order.id === checkout.data.orderId);
            if (currentOrder?.status === "PAID") {
              stopReconciliation();
              razorpayCheckout?.close();
              toast.success("Payment received. Plan activated.");
              await refreshUser();
              return;
            }
            if (currentOrder?.status === "FAILED") {
              stopReconciliation();
              toast.error("Payment was not completed. If your account was charged, contact support before trying again.");
              return;
            }
          } catch {
            // The signed Razorpay callback or the next poll can still confirm payment.
          }
          reconcileTimer = setTimeout(() => void reconcilePayment(), 3000);
        };
        const options: any = {
          key: checkout.data.keyId,
          currency: "INR",
          name: "Clocked",
          description: `${checkout.data.plan} ${checkout.data.billingCycle === "ANNUAL" ? "annual" : "monthly"} subscription`,
          prefill: {
            name: user?.organization?.name || user?.email || "",
            email: user?.organization?.email || user?.email || "",
            contact: String(user?.organization?.phone || "").replace(/\D/g, "").slice(-10),
          },
          notes: {
            organizationId: user?.organizationId || "",
            plan: checkout.data.plan,
            billingCycle: checkout.data.billingCycle,
            couponCode: couponCode.trim().toUpperCase(),
          },
          handler: async (response: any) => {
            const verify = await billingApi.verify(response);
            if (verify?.success) {
              stopReconciliation();
              toast.success("Payment received. Plan activated.");
              await refreshUser();
            } else toast.error(verify?.message || "Verify failed");
          },
        };
        if (checkout.data.razorpaySubscriptionId) options.subscription_id = checkout.data.razorpaySubscriptionId;
        else { options.amount = Math.round(Number(checkout.data.amountInr) * 100); options.order_id = checkout.data.razorpayOrderId; }
        const existing = document.getElementById("razorpay-checkout");
        if (!existing) {
          await new Promise<void>((resolve, reject) => {
            const s = document.createElement("script");
            s.id = "razorpay-checkout";
            s.src = "https://checkout.razorpay.com/v1/checkout.js";
            s.onload = () => resolve();
            s.onerror = () => reject(new Error("Could not load Razorpay"));
            document.body.appendChild(s);
          });
        }
        // @ts-expect-error Razorpay global
        const razorpayCheckout: any = new window.Razorpay(options);
        razorpayCheckout.open();
        // QR and UPI payments may confirm through the webhook after Checkout.js
        // has returned. Reconcile the order so the open Settings page updates too.
        reconcileTimer = setTimeout(() => void reconcilePayment(), 3000);
        return;
      }
      toast.error(checkout?.message || "Checkout could not be started. Payment is required to activate a paid plan.");
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Failed to upgrade";
      if (String(msg).includes("Razorpay is not configured")) {
        toast.error("Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or use an unlock code.");
      } else toast.error(msg);
    } finally {
      setUpgradingPlan(null);
    }
  };

  useEffect(() => {
    const plan = new URLSearchParams(window.location.search).get("checkout");
    if (plan && plan !== "FREE_TRIAL") {
      void handleUpgrade(plan);
    }
    // Signup checkout should fire once after mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCancel = async () => {
    if (!(await confirmDialog({ title: "Cancel at period end?", message: "The workspace stays usable until the current billing period expires.", confirmLabel: "Cancel subscription" }))) return;
    setCancelling(true);
    try {
      const res = await billingApi.cancel();
      if (res?.success) {
        toast.success(res.data?.message || "Subscription canceled at period end.");
        await refreshUser();
      } else toast.error(res?.message || "Could not cancel");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not cancel subscription");
    } finally {
      setCancelling(false);
    }
  };

  const handleOrgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingOrg(true);
    try {
      const phoneError = validatePhone(orgForm.phone, orgPhoneCountryCode, false);
      if (phoneError) {
        toast.error(phoneError);
        return;
      }
      const res = await orgApi.update({ ...orgForm, phone: toE164(orgPhoneCountryCode, orgForm.phone) });
      if (res?.success) {
        toast.success("Organization profile saved successfully!");
        await refreshUser();
      } else toast.error(res?.message || "Save failed");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to save organization profile");
    } finally {
      setIsSavingOrg(false);
    }
  };

  const currentPlan = user?.organization?.subscriptionPlan || "FREE_TRIAL";
  const maxEmployees = user?.features?.maxEmployees || user?.organization?.maxEmployees || 10;
  const usagePercentage = Math.min(Math.round((activeEmployeesCount / maxEmployees) * 100), 100);
  const entitlement = user?.entitlement;
  const statusLabel = entitlement?.allowApp === false
    ? "Inactive"
    : entitlement?.state === "TRIAL" || entitlement?.state === "TRIALING"
      ? "Trial"
      : entitlement?.state === "CANCELED_ACTIVE"
        ? "Canceled"
        : entitlement?.state === "PAST_DUE"
          ? "Payment due"
        : entitlement?.state === "GRACE"
          ? "Grace period"
          : "Active";

  const invoices = orders.map((o) => {
    const amount = Number(o.amountInr || 0);
    const discount = Number(o.discountAmountInr || 0);
    return {
      orderId: o.id as string,
      id: o.razorpayOrderId || o.id,
      number: `INV-${String(o.id).slice(0, 8).toUpperCase()}`,
      date: o.paidAt || o.createdAt,
      amount: amount === 0 && o.status === "PAID" ? "Free" : `₹${amount.toLocaleString("en-IN")}`,
      saved: discount > 0 ? `₹${discount.toLocaleString("en-IN")} saved` : "",
      status: String(o.status || ""),
      plan: String(o.plan || ""),
      cycle: String(o.billingCycle || "").toLowerCase(),
    };
  });
  const planLabel = (plan: string) => plan.charAt(0) + plan.slice(1).toLowerCase().replace("_", " ");
  const formatReceiptDate = (value?: string) =>
    value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
  const statusBadge = (status: string) =>
    status === "PAID"
      ? { label: "Paid", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" }
      : status === "FAILED"
        ? { label: "Failed", cls: "bg-rose-50 text-rose-700 ring-rose-600/20" }
        : { label: "Pending", cls: "bg-amber-50 text-amber-700 ring-amber-600/20" };

  const downloadInvoice = async (orderId: string, invoiceId: string) => {
    try {
      const response = await billingApi.downloadInvoice(orderId);
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${invoiceId}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Invoice could not be downloaded.");
    }
  };

  const handleSsoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSso(true);
    try {
      const res = await orgApi.updateSso(ssoForm);
      if (res?.success) toast.success(ssoForm.enabled ? "Company SSO enabled." : "Company SSO disabled.");
      else toast.error(res?.message || "Could not save SSO settings.");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not save SSO settings.");
    } finally {
      setIsSavingSso(false);
    }
  };

  const hasApiAccess = Boolean(user?.features?.hasApiAccess);
  const isAdmin = user?.role === "COMPANY_ADMIN" || user?.role === "SUPER_ADMIN";
  const tabs: { id: TabId; label: string; icon: typeof Building2 }[] = [
    { id: "general", label: "General", icon: Building2 },
    { id: "people", label: "People", icon: Users },
    { id: "security", label: "Security", icon: ShieldCheck },
    ...(hasApiAccess ? [{ id: "integrations" as TabId, label: "Integrations", icon: Plug }] : []),
    { id: "billing", label: "Plan & billing", icon: CreditCard },
  ];
  const panel = (id: TabId) => ({ role: "tabpanel", id: `settings-panel-${id}`, "aria-labelledby": `settings-tab-${id}`, hidden: tab !== id });

  const statusTone =
    entitlement?.allowApp === false
      ? "bg-rose-400"
      : ["Trial", "Grace period", "Canceled", "Payment due"].includes(statusLabel)
        ? "bg-amber-300"
        : "bg-emerald-400";
  const seatsFree = Math.max(0, maxEmployees - activeEmployeesCount);
  const orgName = user?.organization?.name || "Your company";

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Workspace header */}
      <header className="hero-timekeeper relative overflow-hidden rounded-3xl p-6 shadow-lg sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <CompanyLogo name={orgName} logoUrl={user?.organization?.logoUrl} size="lg" className="ring-2 ring-white/20" />
            <div className="min-w-0">
              <p className="keep-white text-[11px] font-semibold uppercase tracking-[0.2em] opacity-70">Workspace settings</p>
              <h1 className="keep-white mt-1 truncate text-2xl font-bold tracking-tight">{orgName}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="keep-white inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {planLabel(currentPlan)}
                </span>
                <span className="keep-white inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1">
                  <span className={`h-1.5 w-1.5 rounded-full ${statusTone}`} aria-hidden="true" />
                  {statusLabel}
                </span>
                {isLocked && onUnlock && (
                  <button type="button" onClick={onUnlock} className="keep-white inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-400/20 px-3 py-1">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Unlock workspace
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="w-full rounded-2xl border border-white/15 bg-white/10 p-4 lg:w-80">
            <div className="keep-white flex items-baseline justify-between">
              <span className="text-xs font-medium opacity-80">Employee seats</span>
              <span className="text-lg font-bold tabular-nums">
                {activeEmployeesCount}
                <span className="text-sm font-medium opacity-60"> / {maxEmployees}</span>
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-label="Seats used" aria-valuenow={usagePercentage} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-emerald-300 transition-all duration-500" style={{ width: `${usagePercentage}%` }} />
            </div>
            <p className="keep-white mt-2 text-xs opacity-70">{seatsFree} {seatsFree === 1 ? "seat" : "seats"} available</p>
          </div>
        </div>
      </header>

      {/* Section tabs */}
      <div role="tablist" aria-label="Settings sections" className="relative flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100 p-1">
        {tabs.map(({ id, label, icon: Icon }) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              id={`settings-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`settings-panel-${id}`}
              onClick={() => openTab(id)}
              className={`inline-flex min-h-11 flex-auto shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${selected ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {/* General */}
      <div {...panel("general")} className="space-y-6">
        {setupChecklist}
        <form onSubmit={handleOrgSubmit}>
          <SettingsCard
            id="company"
            icon={<Building2 className="h-5 w-5" />}
            title="Company profile"
            description="Your official company name, logo, billing contact and address. These appear across the app and on payslips."
            footer={
              <button type="submit" disabled={isSavingOrg} className={primaryButtonClass}>
                {isSavingOrg ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isSavingOrg ? "Saving..." : "Save company profile"}
              </button>
            }
          >
            <CompanyLogoSetting />
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Organization name" htmlFor="org-name">
                <input id="org-name" type="text" required value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} className={inputClass} placeholder="Clocked Global Technologies" />
              </Field>
              <Field label="Billing email" htmlFor="org-email">
                <input id="org-email" type="email" value={orgForm.email} onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })} className={inputClass} placeholder="billing@company.com" />
              </Field>
              <Field label="Phone number">
                <PhoneInput value={orgForm.phone} onChange={(digits) => setOrgForm({ ...orgForm, phone: digits })} countryCode={orgPhoneCountryCode} onCountryCodeChange={setOrgPhoneCountryCode} />
              </Field>
              <Field label="Tax ID / VAT number" htmlFor="org-tax">
                <input id="org-tax" type="text" value={orgForm.taxId} onChange={(e) => setOrgForm({ ...orgForm, taxId: e.target.value })} className={inputClass} placeholder="US-123456789" />
              </Field>
              <Field label="Office address" htmlFor="org-address" className="md:col-span-2">
                <input id="org-address" type="text" value={orgForm.address} onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })} className={inputClass} placeholder="100 Innovation Drive, Suite 400, San Francisco, CA 94103" />
              </Field>
            </div>
          </SettingsCard>
        </form>

        <form onSubmit={handleOrgSubmit}>
          <SettingsCard
            id="timezone"
            icon={<Globe className="h-5 w-5" />}
            title="Timezone & region"
            description="Sets the clock your attendance, late marks and dashboard charts run on."
            footer={
              <button type="submit" disabled={isSavingOrg} className={primaryButtonClass}>
                {isSavingOrg ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isSavingOrg ? "Saving..." : "Save timezone"}
              </button>
            }
          >
            <Field label="Company timezone" htmlFor="org-timezone" className="max-w-md" hint="Attendance days, punch-in times, late marks and the dashboard punch-in chart all use this timezone. Changes can take a few minutes to apply. Past attendance keeps the date it was recorded with.">
              <Select id="org-timezone" value={orgForm.timezone} onChange={(e) => setOrgForm({ ...orgForm, timezone: e.target.value })} className={inputClass}>
                {COMMON_TIMEZONES.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
                {!COMMON_TIMEZONES.some(([value]) => value === orgForm.timezone) && <option value={orgForm.timezone}>{orgForm.timezone}</option>}
              </Select>
            </Field>
          </SettingsCard>
        </form>
      </div>

      {/* People */}
      <div {...panel("people")} className="space-y-6">
        <EmployeeDocumentRequirementsSetting />
      </div>

      {/* Security */}
      <div {...panel("security")} className="space-y-6">
        {user?.role === "COMPANY_ADMIN" && (
          <div id="security" className="scroll-mt-24">
            <AdminTwoFactorPolicy />
          </div>
        )}
        {isAdmin && (
          <form onSubmit={handleSsoSubmit}>
            <SettingsCard
              id="sso"
              icon={<KeyRound className="h-5 w-5" />}
              title="Enterprise single sign-on"
              description="Connect any OpenID Connect provider. Client secrets are encrypted on the server."
              footer={
                <button type="submit" disabled={isSavingSso} className={primaryButtonClass}>
                  {isSavingSso ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save SSO settings
                </button>
              }
            >
              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Company SSO</p>
                  <p className="text-xs text-slate-500">Let people sign in with your identity provider.</p>
                </div>
                <Switch label="Enable company SSO for this workspace" checked={ssoForm.enabled} onChange={(enabled) => setSsoForm({ ...ssoForm, enabled })} />
              </div>
              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Issuer URL" htmlFor="sso-issuer" hint="Use your identity provider URL, not your company website.">
                  <input id="sso-issuer" type="url" required={ssoForm.enabled} value={ssoForm.issuer} onChange={(e) => setSsoForm({ ...ssoForm, issuer: e.target.value })} placeholder="https://idp.example.com" className={inputClass} />
                </Field>
                <Field label="OIDC client ID" htmlFor="sso-client">
                  <input id="sso-client" required={ssoForm.enabled} value={ssoForm.clientId} onChange={(e) => setSsoForm({ ...ssoForm, clientId: e.target.value })} placeholder="OIDC client ID" className={inputClass} />
                </Field>
                <Field label="OIDC client secret" htmlFor="sso-secret">
                  <input id="sso-secret" type="password" value={ssoForm.clientSecret} onChange={(e) => setSsoForm({ ...ssoForm, clientSecret: e.target.value })} placeholder="Leave blank to keep the saved secret" className={inputClass} autoComplete="new-password" />
                </Field>
                <Field label="Allowed email domain" htmlFor="sso-domain" hint="Example: company.com (without @).">
                  <input id="sso-domain" required={ssoForm.enabled} value={ssoForm.emailDomain} onChange={(e) => setSsoForm({ ...ssoForm, emailDomain: e.target.value })} placeholder="company.com" className={inputClass} />
                </Field>
              </div>
              <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
                <p className="text-xs font-semibold text-indigo-900">Add this callback URL to your provider&apos;s allowed redirect URLs</p>
                <code className="mt-2 block break-all rounded-lg border border-indigo-100 bg-white px-3 py-2 font-mono text-xs text-slate-800">{ssoCallbackUrl || "Configure BACKEND_PUBLIC_URL on the API"}</code>
              </div>
            </SettingsCard>
          </form>
        )}
      </div>

      {/* Integrations */}
      {hasApiAccess && (
        <div {...panel("integrations")} className="space-y-6">
          <BiometricSettings />
          <div id="webhooks" className="scroll-mt-24">
            <WebhooksSettings />
          </div>
        </div>
      )}

      {/* Plan & billing */}
      <div {...panel("billing")} className="space-y-6">
        <section id="overview" aria-label="Current plan" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Current plan</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{planLabel(currentPlan)}</p>
            <p className="mt-1 max-w-xl text-[13px] leading-6 text-slate-500">
              {entitlement?.message ||
                (statusLabel === "Trial"
                  ? `${trialDaysLabel(trialDaysRemaining(entitlement, user?.organization))}. Paid plans unlock after checkout.`
                  : "GPS attendance, payroll, and people operations for this workspace.")}
            </p>
          </div>
          {["STARTER", "PROFESSIONAL", "ENTERPRISE"].includes(currentPlan) && statusLabel !== "Canceled" && entitlement?.allowApp !== false && (
            <button type="button" onClick={handleCancel} disabled={cancelling} className="rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50">
              {cancelling ? "Canceling…" : "Cancel subscription at period end"}
            </button>
          )}
        </section>

        <div id="plans" className="flex scroll-mt-24 flex-col items-center space-y-4 pt-4 text-center">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Choose your plan</h2>
            <p className="mt-1 text-[13px] text-slate-500">Scale as your team grows. Save 20% with annual billing.</p>
          </div>
          <div className="inline-flex gap-1 rounded-full border border-slate-200 bg-slate-100 p-1" role="group" aria-label="Billing cycle">
            {(["MONTHLY", "ANNUAL"] as const).map((cycle) => (
              <button
                key={cycle}
                type="button"
                aria-pressed={billingCycle === cycle}
                onClick={() => setBillingCycle(cycle)}
                className={`rounded-full px-5 py-2 text-xs font-semibold transition ${billingCycle === cycle ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"}`}
              >
                {cycle === "MONTHLY" ? "Monthly" : "Annual · save 20%"}
              </button>
            ))}
          </div>
          <div className="flex w-full max-w-sm items-center gap-2">
            <input
              value={couponCode}
              onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setOfferQuotes(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") void checkOffer(); }}
              placeholder="Offer code (optional)"
              maxLength={40}
              className={`${inputClass} min-w-0 flex-1 uppercase`}
              aria-label="Offer code"
            />
            <button type="button" onClick={() => void checkOffer()} disabled={!couponCode.trim() || checkingOffer} className={primaryButtonClass}>
              {checkingOffer ? "Checking…" : "Apply"}
            </button>
          </div>
          <p className="text-xs text-slate-500">Try WELCOME20 or ANNUAL20</p>
          {offerQuotes && (
            <ul className="space-y-1 text-xs" aria-live="polite">
              {offerQuotes.map((q) => (
                <li key={q.plan} className={q.ok ? "text-emerald-700" : "text-slate-500"}>{q.ok ? "✓ " : "✗ "}{q.text}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 pt-2 sm:grid-cols-2 xl:grid-cols-4">
          {plans.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 sm:col-span-2 xl:col-span-4">
              Subscription plans are currently unavailable. Please try again later.
            </div>
          )}
          {plans.map((p) => {
            const isSelected = currentPlan === p.id;
            const price = billingCycle === "MONTHLY" ? p.priceMonthly : p.priceAnnual;
            return (
              <article
                key={p.id}
                className={`relative flex flex-col rounded-2xl border bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-lg ${p.popular ? "border-indigo-500 shadow-lg ring-1 ring-indigo-500/40" : isSelected ? "border-emerald-500 shadow-sm ring-1 ring-emerald-500/30" : "border-slate-200 shadow-sm"}`}
              >
                {p.popular && <span className="keep-white absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-indigo-600 px-3 py-1 text-[10px] font-bold uppercase tracking-wider shadow">Most popular</span>}
                {isSelected && <span className="keep-white absolute -top-3 right-4 rounded-full bg-emerald-700 px-3 py-1 text-[10px] font-bold uppercase tracking-wider shadow">Active</span>}

                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-600">{p.badge}</p>
                <h3 className="mt-1 text-lg font-bold text-slate-900">{p.name}</h3>
                <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">{p.description}</p>
                <p className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-900">₹{Number(price || 0).toLocaleString("en-IN")}</span>
                  <span className="text-xs text-slate-500">{billingCycle === "ANNUAL" ? "/ year" : "/ month"}</span>
                </p>

                <ul className="mt-5 flex-1 space-y-2.5 border-t border-slate-100 pt-5">
                  {p.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs leading-5 text-slate-600">
                      <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600"><Check className="h-3 w-3" aria-hidden="true" /></span>
                      {f}
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  disabled={isSelected || upgradingPlan !== null}
                  onClick={() => handleUpgrade(p.id)}
                  className={isSelected
                    ? "mt-6 flex min-h-11 w-full cursor-default items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-700"
                    : p.popular
                      ? `${primaryButtonClass} mt-6 w-full`
                      : "mt-6 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 text-sm font-semibold text-slate-800 transition hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"}
                >
                  {upgradingPlan === p.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isSelected ? "✓ Current plan" : upgradingPlan === p.id ? "Upgrading..." : `Upgrade to ${p.name}`}
                </button>
              </article>
            );
          })}
        </div>

        <section id="billing" aria-label="Billing history" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-indigo-100 bg-indigo-50 text-indigo-600"><FileText className="h-5 w-5" /></span>
            <div>
              <h3 className="text-base font-semibold text-slate-900">Billing history & invoices</h3>
              <p className="text-[13px] text-slate-500">Download past invoices and review payment receipts.</p>
            </div>
          </div>

        {invoices.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center">
            <FileText className="mx-auto h-6 w-6 text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-600">No invoices yet</p>
            <p className="text-xs text-slate-400">Receipts appear here after your first paid or activated plan.</p>
          </div>
        ) : (
          <>
            {/* Tablet and desktop: aligned table */}
            <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200">
              <table className="w-full table-fixed text-left text-[13px]">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="w-[22%] px-4 py-3">Invoice</th>
                    <th className="w-[15%] px-4 py-3">Date</th>
                    <th className="w-[20%] px-4 py-3">Plan</th>
                    <th className="w-[15%] px-4 py-3 text-right">Amount</th>
                    <th className="w-[12%] px-4 py-3">Status</th>
                    <th className="w-[16%] px-4 py-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white text-slate-700">
                  {invoices.map((inv) => {
                    const badge = statusBadge(inv.status);
                    return (
                      <tr key={inv.orderId} className="transition hover:bg-slate-50/60">
                        <td className="px-4 py-3.5 align-middle font-semibold text-slate-900 truncate">{inv.number}</td>
                        <td className="px-4 py-3.5 align-middle text-slate-500 whitespace-nowrap">{formatReceiptDate(inv.date)}</td>
                        <td className="px-4 py-3.5 align-middle">
                          <span className="font-medium text-slate-800">{planLabel(inv.plan)}</span>
                          {inv.cycle && <span className="ml-1.5 text-xs capitalize text-slate-400">{inv.cycle}</span>}
                        </td>
                        <td className="px-4 py-3.5 align-middle text-right tabular-nums">
                          <span className="font-semibold text-slate-900">{inv.amount}</span>
                          {inv.saved && <span className="block text-[11px] font-normal text-emerald-600">{inv.saved}</span>}
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${badge.cls}`}>{badge.label}</span>
                        </td>
                        <td className="px-4 py-3.5 align-middle text-right">
                          {inv.status === "PAID" ? (
                            <button
                    type="button"
                    onClick={() => void downloadInvoice(inv.orderId, inv.number)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download PDF
                  </button>
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Phones: one card per invoice, nothing scrolls sideways */}
            <ul className="space-y-3 md:hidden">
              {invoices.map((inv) => {
                const badge = statusBadge(inv.status);
                return (
                  <li key={inv.orderId} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{inv.number}</p>
                        <p className="text-xs text-slate-500">{formatReceiptDate(inv.date)}</p>
                      </div>
                      <span className={`shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${badge.cls}`}>{badge.label}</span>
                    </div>
                    <div className="mt-3 flex items-end justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-700">
                          {planLabel(inv.plan)}
                          {inv.cycle && <span className="ml-1.5 text-xs capitalize text-slate-400">{inv.cycle}</span>}
                        </p>
                        <p className="text-base font-bold tabular-nums text-slate-900">{inv.amount}</p>
                        {inv.saved && <p className="text-[11px] text-emerald-600">{inv.saved}</p>}
                      </div>
                      {inv.status === "PAID" && (
                        <button
                    type="button"
                    onClick={() => void downloadInvoice(inv.orderId, inv.number)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 active:bg-indigo-100"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download PDF
                  </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        </section>
      </div>
    </div>
  );
}

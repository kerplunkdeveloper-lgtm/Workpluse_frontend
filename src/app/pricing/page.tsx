import type { Metadata } from "next";
import { PricingClient } from "@/components/landing/PricingClient";
import { SiteFooter } from "@/components/landing/LandingSections";
import { SiteHeader } from "@/components/landing/SiteHeader";
import type { SubscriptionPlanOption } from "@/types";
import { absoluteUrl, marketingMetadata, SEO_SITE_URL } from "@/lib/seo";

export const revalidate = 300;
export const metadata: Metadata = marketingMetadata("Clocked Pricing | HRMS Plans", "Compare Clocked HRMS, attendance and payroll plans for growing businesses and multi-branch teams.", "/pricing");

async function getPlans(): Promise<{ plans: SubscriptionPlanOption[]; unavailable: boolean }> {
  const useLocalApi = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_USE_REMOTE_API !== "true";
  const apiUrl = (useLocalApi ? process.env.NEXT_PUBLIC_LOCAL_API_URL : process.env.NEXT_PUBLIC_API_URL || "")?.replace(/\/+$/, "") || "";
  if (!apiUrl) return { plans: [], unavailable: true };
  try {
    const response = await fetch(`${apiUrl}/auth/plans`, { next: { revalidate: 300 } });
    if (!response.ok) return { plans: [], unavailable: true };
    const data = await response.json();
    return { plans: Array.isArray(data?.plans) ? data.plans : [], unavailable: false };
  } catch {
    return { plans: [], unavailable: true };
  }
}

export default async function PricingPage() {
  const { plans, unavailable } = await getPlans();
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Clocked Pricing",
    url: absoluteUrl("/pricing"),
    isPartOf: { "@type": "WebSite", url: SEO_SITE_URL },
    mainEntity: plans.length ? {
      "@type": "ItemList",
      itemListElement: plans.map((plan, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Offer",
          name: plan.name,
          price: plan.priceMonthly,
          priceCurrency: plan.currency || "INR",
          url: absoluteUrl(`/register?plan=${plan.id}`),
        },
      })),
    } : undefined,
  }).replace(/</g, "\\u003c");

  return (
    <div className="min-h-screen bg-[#fafbfc] font-landing text-slate-900 antialiased">
      <SiteHeader />
      <main>
        <section className="relative isolate overflow-hidden border-b border-slate-200/80 bg-[#fafbfc] px-4 pb-16 pt-20 text-center sm:px-6 sm:pb-20 lg:px-8 lg:pt-28">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_70%_70%_at_20%_0%,rgba(99,102,241,0.15),transparent_65%),radial-gradient(ellipse_55%_55%_at_90%_20%,rgba(6,182,212,0.11),transparent_70%)]" />
          <div aria-hidden="true" className="lp-liquid-glow pointer-events-none absolute -right-28 -top-28 -z-10 h-80 w-80 rounded-full bg-gradient-to-br from-indigo-400/20 to-cyan-300/15 blur-[90px]" />
          <div aria-hidden="true" className="lp-grid pointer-events-none absolute inset-x-0 top-0 -z-10 h-full opacity-30" />
          <div className="lp-glass-surface mx-auto max-w-4xl rounded-[2rem] px-5 py-9 sm:px-10 sm:py-12">
            <p className="inline-flex rounded-full border border-indigo-200/70 bg-white/75 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-indigo-700 shadow-sm backdrop-blur-xl">Simple, transparent pricing</p>
            <h1 className="mx-auto mt-6 max-w-4xl text-balance text-4xl font-extrabold tracking-[-0.045em] text-slate-950 sm:text-6xl">Choose the Clocked plan that fits your workforce</h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">Start with the 14-day full-feature trial, then scale from a small team to multi-branch operations with live plan limits and product pricing.</p>
          </div>
        </section>
        <PricingClient initialPlans={plans} initialUnavailable={unavailable} />
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
    </div>
  );
}

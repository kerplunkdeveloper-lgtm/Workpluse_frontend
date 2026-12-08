import Link from "next/link";
import { ArrowRight, ArrowUpRight, CheckCircle2, CircleCheck, Clock3, ShieldCheck, Sparkles } from "lucide-react";
import { SiteFooter } from "./LandingSections";
import { SiteHeader } from "./SiteHeader";
import { WorkflowVideoSection } from "./WorkflowVideoSection";

export type MarketingPage = {
  eyebrow: string;
  title: string;
  intro: string;
  proof: string;
  benefits: string[];
  workflows: { title: string; body: string }[];
  related: { href: string; label: string }[];
  preview: {
    eyebrow: string;
    title: string;
    status: string;
    steps: { label: string; detail: string; state: "done" | "current" | "next" }[];
  };
};

const stateStyle = {
  done: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  current: "bg-indigo-50 text-indigo-700 ring-indigo-600/15",
  next: "bg-slate-50 text-slate-500 ring-slate-900/[0.06]",
} as const;

const stateLabel = { done: "Ready", current: "In progress", next: "Next" } as const;

export function MarketingSolutionPage({ page }: { page: MarketingPage }) {
  return (
    <div className="lp-grain min-h-screen overflow-x-clip bg-[#fafbfc] font-landing text-slate-900 antialiased selection:bg-indigo-100 selection:text-indigo-900">
      <SiteHeader />
      <main>
        <section className="relative isolate overflow-hidden border-b border-slate-200/80 bg-[#fafbfc] px-4 pb-16 pt-16 sm:px-6 sm:pb-20 sm:pt-20 lg:px-8 lg:pb-28 lg:pt-24">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[640px] bg-[radial-gradient(ellipse_75%_65%_at_25%_0%,rgba(99,102,241,0.16),transparent_65%),radial-gradient(ellipse_60%_60%_at_90%_15%,rgba(6,182,212,0.12),transparent_70%)]" />
          <div aria-hidden="true" className="lp-liquid-glow pointer-events-none absolute -right-36 top-4 -z-10 h-[28rem] w-[28rem] rounded-full bg-gradient-to-br from-indigo-400/25 via-violet-400/15 to-cyan-300/15 blur-[90px]" />
          <div aria-hidden="true" className="lp-grid pointer-events-none absolute inset-x-0 top-0 -z-10 h-[600px] opacity-35" />

          <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.04fr_0.96fr] lg:gap-14">
            <div className="text-center lg:text-left">
              <p className="inline-flex items-center gap-2 rounded-full border border-indigo-200/70 bg-white/75 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.15em] text-indigo-700 shadow-sm backdrop-blur-xl">
                <Sparkles className="h-3.5 w-3.5" />{page.eyebrow}
              </p>
              <h1 className="mx-auto mt-6 max-w-2xl text-balance text-4xl font-extrabold leading-[1.04] tracking-[-0.045em] text-slate-950 sm:text-5xl lg:mx-0 lg:text-[3.8rem]">{page.title}</h1>
              <p className="mx-auto mt-6 max-w-2xl text-pretty text-base leading-7 text-slate-600 sm:text-lg sm:leading-8 lg:mx-0">{page.intro}</p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
                <Link href="/register" className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-slate-950 px-7 text-sm font-bold text-white shadow-[0_12px_30px_-12px_rgba(15,23,42,.45)] transition hover:-translate-y-0.5 hover:bg-slate-800">
                  Start a free trial<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link href="/register?intent=demo" className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-slate-200 bg-white/75 px-7 text-sm font-bold text-slate-700 shadow-sm backdrop-blur-xl transition hover:border-indigo-200 hover:bg-white hover:text-indigo-700">
                  Book a demo<ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-semibold text-slate-600 lg:justify-start">
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-600" />14-day trial</span>
                <span className="hidden h-1 w-1 rounded-full bg-slate-300 sm:block" />
                <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-indigo-600" />Role-aware workflows</span>
              </div>
            </div>

            <aside aria-label="Illustrative product preview" className="relative mx-auto w-full max-w-[560px]">
              <div aria-hidden="true" className="absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-indigo-400/20 via-violet-400/15 to-cyan-300/20 blur-2xl" />
              <div className="lp-glass-surface relative rounded-[1.8rem] p-2 shadow-[0_28px_80px_-34px_rgba(30,27,75,.42)] sm:rounded-[2rem] sm:p-3">
                <div className="overflow-hidden rounded-[1.35rem] border border-slate-200/80 bg-white/95 shadow-sm sm:rounded-[1.5rem]">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-white/80 px-4 py-3 sm:px-5">
                    <div className="flex items-center gap-2" aria-hidden="true"><span className="h-2.5 w-2.5 rounded-full bg-rose-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /></div>
                    <span className="rounded-full bg-slate-50 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500 ring-1 ring-slate-200 sm:text-[10px]">Illustrative product preview</span>
                  </div>
                  <div className="p-4 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-indigo-600">{page.preview.eyebrow}</p>
                        <h2 className="mt-1.5 text-lg font-bold tracking-tight text-slate-950 sm:text-xl">{page.preview.title}</h2>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-600/15"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{page.preview.status}</span>
                    </div>
                    <ol className="mt-5 space-y-2.5">
                      {page.preview.steps.map((step, index) => (
                        <li key={step.label} className={`flex items-center gap-3 rounded-2xl p-3 ring-1 ${stateStyle[step.state]}`}>
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${step.state === "done" ? "bg-emerald-600 text-white" : step.state === "current" ? "bg-indigo-600 text-white" : "bg-white text-slate-500 ring-1 ring-slate-200"}`}>
                            {step.state === "done" ? <CheckCircle2 className="h-4 w-4" /> : step.state === "current" ? <Clock3 className="h-4 w-4" /> : <span className="text-xs font-bold">0{index + 1}</span>}
                          </span>
                          <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{step.label}</span><span className="mt-0.5 block truncate text-[10px] opacity-75">{step.detail}</span></span>
                          <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide">{stateLabel[step.state]}</span>
                        </li>
                      ))}
                    </ol>
                    <div className="mt-4 flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2.5 text-[10px] leading-4 text-indigo-950 sm:text-xs">
                      <CircleCheck className="h-4 w-4 shrink-0 text-indigo-600" />One workflow, with each approval and record visible to the right team.
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 py-14 sm:grid-cols-3 sm:px-6 lg:px-8 lg:py-20" aria-label="Product benefits">
          {page.benefits.map((benefit, index) => (
            <article key={benefit} className="group rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_18px_45px_-34px_rgba(15,23,42,.32)] transition duration-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-[0_22px_52px_-32px_rgba(79,70,229,.26)]">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/10"><CheckCircle2 className="h-5 w-5" /></span>
              <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.14em] text-indigo-600">Benefit 0{index + 1}</p>
              <h2 className="mt-2 text-base font-bold leading-6 text-slate-950 sm:text-lg">{benefit}</h2>
            </article>
          ))}
        </section>

        <section className="relative isolate overflow-hidden bg-slate-950 px-4 py-16 text-white sm:px-6 lg:px-8 lg:py-24">
          <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-48 -z-10 h-[32rem] w-[32rem] rounded-full bg-indigo-500/15 blur-[100px]" />
          <div className="mx-auto max-w-6xl">
            <div className="max-w-2xl"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-300">How Clocked helps</p><h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">A workflow your whole team can follow</h2><p className="mt-3 text-sm leading-6 text-slate-300">Keep each step clear, from the first setup choice to the final review.</p></div>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {page.workflows.map((workflow, index) => (
                <li key={workflow.title} className="rounded-3xl border border-white/10 bg-white/[0.055] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,.08)] backdrop-blur-sm">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-400/15 text-xs font-black text-indigo-200 ring-1 ring-indigo-300/20">0{index + 1}</span>
                  <h3 className="mt-5 text-lg font-bold">{workflow.title}</h3>
                  <p className="mt-3 text-sm leading-7 text-slate-300">{workflow.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="relative isolate overflow-hidden rounded-[2rem] border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-cyan-50 p-6 sm:p-10 lg:p-12">
            <div aria-hidden="true" className="lp-liquid-glow pointer-events-none absolute -right-24 -top-32 -z-10 h-72 w-72 rounded-full bg-gradient-to-br from-indigo-400/20 to-cyan-300/20 blur-3xl" />
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-600">Keep exploring</p><h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">Explore the rest of Clocked</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">See how the rest of the HRMS fits together, or compare plans for your workforce.</p></div>
              <Link href="/pricing" className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-slate-950 px-5 text-sm font-bold text-white transition hover:bg-slate-800">View pricing<ArrowRight className="h-4 w-4" /></Link>
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              {page.related.map((item) => <Link key={item.href} href={item.href} className="rounded-full border border-white/90 bg-white/80 px-4 py-2 text-sm font-bold text-indigo-700 shadow-sm backdrop-blur transition hover:border-indigo-300 hover:bg-indigo-600 hover:text-white">{item.label}</Link>)}
            </div>
          </div>
        </section>
        <WorkflowVideoSection />
      </main>
      <SiteFooter />
    </div>
  );
}

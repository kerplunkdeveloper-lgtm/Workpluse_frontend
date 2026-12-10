"use client";

import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import {
  ArrowRight,
  Banknote,
  BarChart3,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  LifeBuoy,
  ListChecks,
  Settings2,
  Users,
} from "lucide-react";

const stages = [
  {
    number: "01",
    title: "Create and secure the workspace",
    description: "Confirm the company profile, plan, billing contact, and workspace access before bringing the team in.",
    icon: Building2,
    links: [
      { label: "Company profile & billing", href: "/settings" },
      { label: "Branch locations", href: "/branches" },
    ],
  },
  {
    number: "02",
    title: "Set workplace policies",
    description: "Define shifts, attendance rules, leave, holidays, payroll dates, and OT eligibility for each shift.",
    icon: Settings2,
    links: [
      { label: "Attendance & OT policy", href: "/policy" },
      { label: "Shifts and rosters", href: "/shifts" },
      { label: "Holidays", href: "/holidays" },
    ],
  },
  {
    number: "03",
    title: "Set up people and teams",
    description: "Create departments, invite employees, collect onboarding details, and assign each person a manager, branch, and shift.",
    icon: Users,
    links: [
      { label: "Employee directory", href: "/employees" },
      { label: "Departments", href: "/departments" },
      { label: "Onboarding", href: "/onboarding" },
    ],
  },
  {
    number: "04",
    title: "Run attendance and requests",
    description: "Review daily punches and exceptions, then handle leave, corrections, planned OT, expenses, and other approvals.",
    icon: CalendarCheck2,
    links: [
      { label: "Attendance", href: "/attendance" },
      { label: "Approvals inbox", href: "/approvals" },
      { label: "Overtime workflow", href: "/overtime" },
      { label: "Leave requests", href: "/leaves" },
      { label: "Expense claims", href: "/expenses" },
      { label: "Equipment & purchase requests", href: "/support?tab=requests" },
      { label: "Announcements and messages", href: "/chat" },
    ],
  },
  {
    number: "05",
    title: "Prepare and close payroll",
    description: "Set salary structures, review payroll inputs and exceptions, then generate, approve, disburse, and export compliance files.",
    icon: Banknote,
    links: [
      { label: "Payroll runs and salary setup", href: "/payroll" },
      { label: "Statutory exports", href: "/statutory" },
      { label: "Loans and advances", href: "/loans" },
    ],
  },
  {
    number: "06",
    title: "Manage employee lifecycle",
    description: "Track joining, assets, performance, exits, clearances, and final settlement through the employee lifecycle.",
    icon: FileCheck2,
    links: [
      { label: "Onboarding", href: "/onboarding" },
      { label: "Assets", href: "/assets" },
      { label: "Appraisals", href: "/appraisals" },
      { label: "Offboarding & settlement", href: "/offboarding" },
    ],
  },
  {
    number: "07",
    title: "Measure and govern the workspace",
    description: "Use reports, audit history, role permissions, support, and subscription controls to keep the workspace accountable.",
    icon: BarChart3,
    links: [
      { label: "Reports", href: "/reports" },
      { label: "Audit log", href: "/audit" },
      { label: "Permissions", href: "/permissions" },
      { label: "Subscription and billing", href: "/settings?billing=1" },
    ],
  },
];

export default function CompanyWorkflowView() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6 pb-8">
      <PageHeader
        icon={ListChecks}
        title="Company workflow"
        description="A guided path from workspace setup to daily operations, payroll, and governance. Open a stage to continue in its working module."
      />

      <section className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-cyan-50 p-5 sm:p-6" aria-label="How to use this workflow">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white"><ClipboardCheck className="h-4.5 w-4.5" /></span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Complete the stages in order during first-time setup</h2>
            <p className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">Once your team is active, use the same stages as an operating guide. Employee actions go through their own requests; HR and managers review them; payroll approval and disbursement remain with an authorized company admin.</p>
          </div>
        </div>
      </section>

      <ol className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {stages.map((stage) => {
          const Icon = stage.icon;
          return (
            <li key={stage.number} className="flex min-w-0 flex-col rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_18px_42px_-30px_rgba(40,36,120,0.22)] transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-[0_16px_42px_-28px_rgba(79,70,229,0.3)]">
              <div className="flex items-start gap-3.5">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700"><Icon className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold tracking-[0.16em] text-indigo-500">STAGE {stage.number}</span>
                    {stage.number === "04" && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"><CheckCircle2 className="h-3 w-3" /> Daily workflow</span>}
                  </div>
                  <h2 className="mt-1 text-base font-bold leading-6 text-slate-950">{stage.title}</h2>
                </div>
              </div>
              <p className="mt-3 flex-1 text-sm leading-6 text-slate-600">{stage.description}</p>
              <nav aria-label={`${stage.title} links`} className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {stage.links.map((link) => (
                  <Link key={`${link.href}-${link.label}`} href={link.href} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">
                    {link.label}<ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ))}
              </nav>
            </li>
          );
        })}
      </ol>

      <section className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><LifeBuoy className="h-4.5 w-4.5" /></span>
          <div><h2 className="text-sm font-bold text-slate-900">Need help during setup?</h2><p className="mt-1 text-xs leading-5 text-slate-600">Open a support request and include the stage and page where you got stuck.</p></div>
        </div>
        <Link href="/support" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white transition hover:bg-slate-800">Contact support<ArrowRight className="h-4 w-4" /></Link>
      </section>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Award, Loader2, ShieldCheck, Trophy } from "lucide-react";
import Link from "next/link";
import { employeesApi } from "@/lib/api";

interface SkillPerson {
  employeeId: string;
  employeeCode?: string | null;
  name: string;
  designation?: string | null;
  department: string;
  points: number;
  verifiedSkills: number;
}

interface SkillKpi {
  people: SkillPerson[];
  totalPoints: number;
  pendingSkillDocuments: number;
}

/** Skill KPI points earned from verified skill documents, shown beside the attendance KPIs. */
export default function SkillKpiPanel() {
  const [data, setData] = useState<SkillKpi | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    employeesApi
      .getSkillKpi()
      .then((res) => live && setData(res?.data ?? null))
      .catch(() => live && setFailed(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, []);

  const top = data?.people[0]?.points || 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200" aria-labelledby="skill-kpi-heading">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-md"><Award className="h-4 w-4" /></span>
          <div>
            <h3 id="skill-kpi-heading" className="text-sm font-bold text-slate-900">Skill KPI points</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">Points from skill documents that HR has verified. Each skill counts once per employee.</p>
          </div>
        </div>
        {data && data.pendingSkillDocuments > 0 && (
          <Link href="/employees" className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-100">
            <ShieldCheck className="h-3.5 w-3.5" /> {data.pendingSkillDocuments} waiting for verification
          </Link>
        )}
      </header>
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading skill points…</div>
      ) : failed ? (
        <p className="px-4 py-8 text-center text-sm text-slate-500">Skill points could not be loaded.</p>
      ) : !data || data.people.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-slate-500">No skill points yet. Add a skill document with KPI points in Settings → Documents; points appear here once HR verifies an employee&apos;s upload.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.people.map((person, index) => (
            <li key={person.employeeId} className="flex items-center gap-3 px-4 py-2.5">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${index === 0 ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"}`}>
                {index === 0 ? <Trophy className="h-3.5 w-3.5" /> : index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-slate-900">{person.name}</p>
                <p className="truncate text-[11px] text-slate-500">{[person.employeeCode, person.designation, person.department].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="hidden w-40 sm:block" aria-hidden="true">
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${top ? Math.round((person.points / top) * 100) : 0}%` }} /></div>
              </div>
              <div className="w-24 text-right">
                <p className="text-sm font-bold tabular-nums text-emerald-700">+{person.points}</p>
                <p className="text-[10px] text-slate-400">{person.verifiedSkills} skill{person.verifiedSkills === 1 ? "" : "s"}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

"use client";

import { useState } from "react";
import { BarChart3, CalendarDays } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import ReportsView from "./ReportsView";
import WorkforceKpiReport from "./WorkforceKpiReport";
import { usePublishAssistantContext } from "@/lib/assistantContext";

type ReportTab = "ATTENDANCE" | "EMPLOYEE_KPI";

export default function ReportsHub() {
  const { role } = useAuth();
  const [activeTab, setActiveTab] = useState<ReportTab>("ATTENDANCE");
  usePublishAssistantContext(activeTab === "ATTENDANCE" ? { view: "Attendance reports" } : null);
  const canViewEmployeeKpis = ["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"].includes(String(role));

  return (
    <div className="space-y-5">
      <nav className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm" role="tablist" aria-label="Report categories">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ATTENDANCE"}
          onClick={() => setActiveTab("ATTENDANCE")}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition sm:px-4 ${activeTab === "ATTENDANCE" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}
        >
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
          Attendance reports
        </button>
        {canViewEmployeeKpis && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "EMPLOYEE_KPI"}
            onClick={() => setActiveTab("EMPLOYEE_KPI")}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition sm:px-4 ${activeTab === "EMPLOYEE_KPI" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}
          >
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            Employee performance
          </button>
        )}
      </nav>
      <section role="tabpanel" aria-label={activeTab === "ATTENDANCE" ? "Attendance reports" : "Employee performance report"}>
        {activeTab === "ATTENDANCE" ? <ReportsView /> : <WorkforceKpiReport />}
      </section>
    </div>
  );
}

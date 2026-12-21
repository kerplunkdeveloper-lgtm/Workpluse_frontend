"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import OrgChartView from "@/components/organization/OrgChartView";

export default function CompanyStructurePage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "FINANCE_PAYROLL_ADMIN", "MANAGER", "HR", "DEPARTMENT_MANAGER", "TEAM_LEADER", "EMPLOYEE"]}>
      <AppLayout>
        <OrgChartView />
      </AppLayout>
    </ProtectedRoute>
  );
}

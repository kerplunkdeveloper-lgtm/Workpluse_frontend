"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import ReportsHub from "@/components/reports/ReportsHub";

export default function ReportsPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "FINANCE_PAYROLL_ADMIN", "MANAGER", "HR"]}>
      <AppLayout>
        <ReportsHub />
      </AppLayout>
    </ProtectedRoute>
  );
}

"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import StatutoryView from "@/components/statutory/StatutoryView";

export default function StatutoryPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "FINANCE_PAYROLL_ADMIN", "MANAGER", "HR"]}>
      <AppLayout>
        <StatutoryView />
      </AppLayout>
    </ProtectedRoute>
  );
}

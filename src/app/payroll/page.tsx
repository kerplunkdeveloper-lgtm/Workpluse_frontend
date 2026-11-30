"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import PayrollView from "@/components/payroll/PayrollView";

export default function PayrollPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "FINANCE_PAYROLL_ADMIN", "MANAGER", "HR", "EMPLOYEE"]}>
      <AppLayout>
        <PayrollView />
      </AppLayout>
    </ProtectedRoute>
  );
}

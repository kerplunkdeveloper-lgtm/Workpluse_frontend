"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import ExpenseClaimsView from "@/components/expenses/ExpenseClaimsView";

export default function ExpensesPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "FINANCE_PAYROLL_ADMIN", "DEPARTMENT_MANAGER", "MANAGER", "HR", "EMPLOYEE"]}>
      <AppLayout>
        <ExpenseClaimsView />
      </AppLayout>
    </ProtectedRoute>
  );
}

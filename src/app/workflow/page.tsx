"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import CompanyWorkflowView from "@/components/workflow/CompanyWorkflowView";

export default function CompanyWorkflowPage() {
  return (
    <ProtectedRoute allowedRoles={["COMPANY_ADMIN", "MANAGER", "HR"]}>
      <AppLayout>
        <CompanyWorkflowView />
      </AppLayout>
    </ProtectedRoute>
  );
}

"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import WorkforceKpiReport from "@/components/reports/WorkforceKpiReport";

export default function WorkforceKpiPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"]}>
      <AppLayout>
        <div className="mx-auto max-w-[1600px] px-4 pb-12 sm:px-6">
          <WorkforceKpiReport />
        </div>
      </AppLayout>
    </ProtectedRoute>
  );
}

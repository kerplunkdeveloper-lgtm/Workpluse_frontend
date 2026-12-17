"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import AssistantInsights from "@/components/ai/AssistantInsights";

export default function AssistantInsightsPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "HR"]}>
      <AppLayout>
        <AssistantInsights />
      </AppLayout>
    </ProtectedRoute>
  );
}

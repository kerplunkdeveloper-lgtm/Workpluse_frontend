"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import ExitFeedbackView from "@/components/offboarding/ExitFeedbackView";

/** Exit interview feedback from every employee who has left (or is leaving). */
export default function ExitFeedbackPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"]}>
      <AppLayout>
        <div className="max-w-7xl mx-auto pb-12">
          <ExitFeedbackView />
        </div>
      </AppLayout>
    </ProtectedRoute>
  );
}

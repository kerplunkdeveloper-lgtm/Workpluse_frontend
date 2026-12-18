"use client";

import { Suspense } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import ExitTemplateStudio from "@/components/offboarding/ExitTemplateStudio";

/** Exit document template studio: wording, letterhead, signature and custom documents. */
export default function ExitDocumentTemplatesPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "HR"]}>
      <AppLayout>
        <Suspense fallback={null}>
          <ExitTemplateStudio />
        </Suspense>
      </AppLayout>
    </ProtectedRoute>
  );
}

"use client";

import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import OfferTemplateStudio from "@/components/onboarding/OfferTemplateStudio";

/** Offer letter template studio: wording, terms, signature, or a designed PDF. */
export default function OfferTemplatePage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "HR"]}>
      <AppLayout>
        <OfferTemplateStudio />
      </AppLayout>
    </ProtectedRoute>
  );
}

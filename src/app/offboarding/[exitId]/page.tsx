"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import OffboardingView from "@/components/offboarding/OffboardingView";

function ExitCase() {
  const params = useParams<{ exitId: string }>();
  const tab = useSearchParams().get("tab") || undefined;
  return <OffboardingView key={params.exitId} exitId={params.exitId} initialTab={tab} />;
}

/** One exit case as a full page: /offboarding/<exitId>?tab=DOCUMENTS */
export default function ExitCasePage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"]}>
      <AppLayout>
        <div className="max-w-7xl mx-auto pb-12">
          <Suspense fallback={null}>
            <ExitCase />
          </Suspense>
        </div>
      </AppLayout>
    </ProtectedRoute>
  );
}

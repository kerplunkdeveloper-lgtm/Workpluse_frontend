"use client";

import { Suspense } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import ExitDocumentViewer from "@/components/offboarding/ExitDocumentViewer";

/** Full-page, printable exit documents for one exit case: /offboarding/<exitId>/documents?type=RELIEVING_LETTER */
export default function ExitDocumentsPage() {
  return (
    <ProtectedRoute allowedRoles={["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"]}>
      <Suspense fallback={null}>
        <ExitDocumentViewer />
      </Suspense>
    </ProtectedRoute>
  );
}

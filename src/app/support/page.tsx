"use client";

import { Suspense } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import SupportHub from "@/components/support/SupportHub";

export default function SupportPage() {
  return (
    <ProtectedRoute>
      <AppLayout>
        <Suspense fallback={null}>
          <SupportHub />
        </Suspense>
      </AppLayout>
    </ProtectedRoute>
  );
}

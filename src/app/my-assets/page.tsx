"use client";

import AppLayout from "@/components/layout/AppLayout";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { MyAssetsPanel } from "@/components/assets/MyAssetsPanel";

export default function MyAssetsPage() {
  return (
    <ProtectedRoute>
      <AppLayout>
        <main className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6">
          <MyAssetsPanel />
        </main>
      </AppLayout>
    </ProtectedRoute>
  );
}

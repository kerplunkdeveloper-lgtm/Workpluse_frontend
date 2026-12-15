"use client";

import { useState } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import SubscriptionSettingsView from "@/components/settings/SubscriptionSettingsView";
import SetupChecklist from "@/components/onboarding/SetupChecklist";
import UnlockPlanModal from "@/components/auth/UnlockPlanModal";
import { useAuth } from "@/context/AuthContext";

function WorkspaceSettings() {
  const { user, refreshUser } = useAuth();
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const organization = user?.organization;
  const openUnlock = () => setShowUnlockModal(true);

  return (
    <>
      <SubscriptionSettingsView
        onUnlock={openUnlock}
        setupChecklist={
          <SetupChecklist
            persistent
            organizationId={organization?.id}
            hasCompanyProfile={Boolean(
              String(organization?.name || "").trim() &&
              (String(organization?.email || "").trim() || String(organization?.phone || "").trim()),
            )}
            isPlanLocked={Boolean(user?.planLocked || organization?.planLocked)}
            onUnlock={openUnlock}
          />
        }
      />
      {showUnlockModal && (
        <UnlockPlanModal
          isOpen
          onClose={() => setShowUnlockModal(false)}
          onSuccess={() => {
            setShowUnlockModal(false);
            refreshUser();
          }}
        />
      )}
    </>
  );
}

export default function SettingsPage() {
  return (
    <ProtectedRoute allowedRoles={["COMPANY_ADMIN"]}>
      <AppLayout>
        <WorkspaceSettings />
      </AppLayout>
    </ProtectedRoute>
  );
}

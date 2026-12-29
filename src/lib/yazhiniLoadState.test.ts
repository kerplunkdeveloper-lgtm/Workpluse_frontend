import { describe, expect, it } from "vitest";
import { actionableProviderSettings, callFormBlocker, callHistoryView, providerConfigurationDetail, readSettledLoad, shouldShowMissingProviderSettings, shouldShowTemporaryBridgeNotice } from "./yazhiniLoadState";

describe("Yazhini dashboard request states", () => {
  it("does not report denial before provider status finishes loading", () => {
    expect(callFormBlocker({
      canManage: true,
      loading: true,
      statusError: false,
      canInitiate: false,
      employeeSelected: true,
      consented: true,
    })).toBe("Checking call availability.");
  });

  it("uses a generic unavailable message when the service denies calling", () => {
    expect(callFormBlocker({
      canManage: true,
      loading: false,
      statusError: false,
      canInitiate: false,
      employeeSelected: true,
      consented: true,
    })).toBe("Calling is currently unavailable.");
  });

  it("shows bridge-only configuration as unverified without listing it as a setting to enable", () => {
    const missing = ["YAZHINI_EXOTEL_CALL_CONTEXT_BRIDGE_VERIFIED"];
    expect(providerConfigurationDetail(false, missing)).toBe("Settings present; secure binding unverified");
    expect(actionableProviderSettings(missing)).toEqual([]);
  });

  it("hides stale missing-settings details after a status refresh error", () => {
    expect(shouldShowMissingProviderSettings({ statusAvailable: true, loading: false, statusError: true, configured: false, missingCount: 2 })).toBe(false);
    expect(shouldShowMissingProviderSettings({ statusAvailable: true, loading: false, statusError: false, configured: false, missingCount: 2 })).toBe(true);
  });

  it("shows the temporary bridge notice only for a loaded, successful denial", () => {
    expect(shouldShowTemporaryBridgeNotice({ statusAvailable: false, loading: true, statusError: false, canInitiate: false })).toBe(false);
    expect(shouldShowTemporaryBridgeNotice({ statusAvailable: true, loading: false, statusError: true, canInitiate: false })).toBe(false);
    expect(shouldShowTemporaryBridgeNotice({ statusAvailable: true, loading: false, statusError: false, canInitiate: true })).toBe(false);
    expect(shouldShowTemporaryBridgeNotice({ statusAvailable: true, loading: false, statusError: false, canInitiate: false })).toBe(true);
  });

  it("keeps a failed history request distinguishable from a successful empty history", () => {
    const failed = readSettledLoad<unknown[]>(
      { status: "rejected", reason: { response: { data: { message: "Yazhini call-history migration is not applied on this database." } } } },
      "Could not load call history.",
    );
    const empty = readSettledLoad<unknown[]>(
      { status: "fulfilled", value: [] },
      "Could not load call history.",
    );

    expect(failed).toEqual({ ok: false, message: "Yazhini call-history migration is not applied on this database." });
    expect(empty).toEqual({ ok: true, value: [] });
  });

  it("preserves good provider status when the employee list fails", () => {
    const status = readSettledLoad({ status: "fulfilled", value: { canInitiate: false } }, "status failed");
    const employees = readSettledLoad<Employee[]>(
      { status: "rejected", reason: new Error("employee request failed") },
      "Could not load employees.",
    );

    expect(status.ok).toBe(true);
    expect(employees).toEqual({ ok: false, message: "employee request failed" });
  });

  it("renders history failure before considering an empty call list", () => {
    expect(callHistoryView(false, "Yazhini call-history migration is not applied on this database.", 0)).toBe("error");
    expect(callHistoryView(false, undefined, 0)).toBe("empty");
    expect(callHistoryView(true, undefined, 0)).toBe("loading");
    expect(callHistoryView(false, undefined, 1)).toBe("records");
  });
});

type Employee = { id: string };

export type SettledLoad<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

export type CallHistoryView = "loading" | "error" | "empty" | "records";
const BRIDGE_SETTING = "YAZHINI_EXOTEL_CALL_CONTEXT_BRIDGE_VERIFIED";

export function actionableProviderSettings(missing: string[] = []): string[] {
  return missing.filter((setting) => setting !== BRIDGE_SETTING);
}

export function providerConfigurationDetail(configured: boolean, missing: string[] = []): string {
  if (configured) return "Settings present";
  if (actionableProviderSettings(missing).length > 0) return "Settings incomplete";
  if (missing.includes(BRIDGE_SETTING)) return "Settings present; secure binding unverified";
  return "Configuration details unavailable";
}

export function shouldShowTemporaryBridgeNotice({
  statusAvailable,
  loading,
  statusError,
  canInitiate,
}: {
  statusAvailable: boolean;
  loading: boolean;
  statusError: boolean;
  canInitiate: boolean;
}): boolean {
  return statusAvailable && !loading && !statusError && !canInitiate;
}

export function shouldShowMissingProviderSettings({
  statusAvailable,
  loading,
  statusError,
  configured,
  missingCount,
}: {
  statusAvailable: boolean;
  loading: boolean;
  statusError: boolean;
  configured: boolean;
  missingCount: number;
}): boolean {
  return statusAvailable && !loading && !statusError && !configured && missingCount > 0;
}

export function callFormBlocker({
  canManage,
  loading,
  statusError,
  canInitiate,
  employeeSelected,
  consented,
}: {
  canManage: boolean;
  loading: boolean;
  statusError: boolean;
  canInitiate: boolean;
  employeeSelected: boolean;
  consented: boolean;
}): string {
  if (!canManage) return "Only HR and company admins can start calls.";
  if (loading) return "Checking call availability.";
  if (statusError) return "Provider status could not be checked.";
  if (!canInitiate) return "Calling is currently unavailable.";
  if (!employeeSelected) return "Choose an employee.";
  if (!consented) return "Confirm the employee's consent.";
  return "";
}

export function callHistoryView(loading: boolean, error: string | undefined, count: number): CallHistoryView {
  if (error) return "error";
  if (loading) return "loading";
  return count > 0 ? "records" : "empty";
}

export function readSettledLoad<T>(result: PromiseSettledResult<T>, fallback: string): SettledLoad<T> {
  if (result.status === "fulfilled") return { ok: true, value: result.value };
  const reason = result.reason as { response?: { data?: { message?: unknown } }; message?: unknown } | undefined;
  const message = reason?.response?.data?.message || reason?.message;
  return { ok: false, message: typeof message === "string" && message.trim() ? message : fallback };
}

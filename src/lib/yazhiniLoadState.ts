export type SettledLoad<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

export type CallHistoryView = "loading" | "error" | "empty" | "records";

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

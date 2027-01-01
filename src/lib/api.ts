import axios from "axios";
import { cachedFetch, clearQueryCache, invalidate } from "./queryCache";
import { getSessionAccessToken, isSessionHydrated, setSessionAccessToken } from "./sessionToken";
export { getSessionAccessToken, markSessionHydrated, setSessionAccessToken } from "./sessionToken";

declare module "axios" {
  interface AxiosRequestConfig {
    /** Optional/background call. Its caller already copes with a failure, so it must not raise the full-screen outage overlay. */
    skipGlobalError?: boolean;
    /** Do not repeat intentionally long-running calculations after a timeout. */
    skipTransientRetry?: boolean;
    /** Internal: how many times a transient failure of this request has been retried. */
    _transientRetries?: number;
  }
}

const BACKGROUND_REQUEST = { skipGlobalError: true } as const;

// A GET is safe to repeat. Brief database or network hiccups (a pooled
// connection dropped, the API restarting) usually clear within a second or two,
// so retry before the user ever sees a failure.
const RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);
const MAX_TRANSIENT_RETRIES = 2;
const TRANSIENT_RETRY_DELAY_MS = 400;
const API_TIMEOUT_MS = Math.max(
  1000,
  Number(process.env.NEXT_PUBLIC_API_TIMEOUT_MS) || 20000,
);

// Whether the outage overlay is currently up, so the next success can clear it.
let outageSignalled = false;

function normalizeApiUrl(url: string): string {
  let next = url.trim();
  if (!next.startsWith("http://") && !next.startsWith("https://")) {
    next = `https://${next}`;
  }
  next = next.replace(/\/+$/, "");
  if (!next.endsWith("/api")) {
    next = `${next}/api`;
  }
  return next;
}

function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_PROXY !== "false") {
    return "/api";
  }

  const remoteOverride = process.env.NEXT_PUBLIC_USE_REMOTE_API === "true";
  let url = (process.env.NEXT_PUBLIC_API_URL || "").trim();

  // `next dev` / local Node always hits the machine's Express API unless the
  // remote override is set. The committed .env still points at Railway.
  if (process.env.NODE_ENV !== "production" && !remoteOverride) {
    url = (process.env.NEXT_PUBLIC_LOCAL_API_URL || "http://localhost:5000/api").trim();
  }

  if (!url) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXT_PUBLIC_API_URL is required in production");
    }
    return "http://localhost:5000/api";
  }

  return normalizeApiUrl(url);
}

const API_BASE_URL = getApiBaseUrl();
const WEB_DEVICE_KEY = "workpulse_device_id";

export function getWebDeviceId(): string | null {
  if (typeof window === "undefined") return null;
  let id = localStorage.getItem(WEB_DEVICE_KEY);
  if (!id) {
    id = typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
    localStorage.setItem(WEB_DEVICE_KEY, id);
  }
  return id;
}

function forceSessionLogout(failedToken?: string) {
  if (typeof window === "undefined") return;
  // During the first render, page-level data requests can receive a 401
  // before AuthProvider has restored the saved token. Never destroy a valid
  // persisted session during that hydration window.
  if (!isSessionHydrated()) return;
  const currentToken = getSessionAccessToken();
  if (failedToken && currentToken && failedToken !== currentToken) return;
  setSessionAccessToken(null);
  // Cached list data is keyed by resource, not by organization. Clear it on
  // an automatic logout as well as the explicit logout path so a subsequent
  // sign-in can never render the previous workspace's data first.
  clearQueryCache();
  delete api.defaults.headers.common.Authorization;
  // Remove credentials left by older Clocked releases.
  localStorage.removeItem("workpulse_access_token");
  localStorage.removeItem("workpulse_refresh_token");
  localStorage.removeItem("workpulse_user");
  window.dispatchEvent(new Event("workpulse:unauthorized"));
  if (!window.location.pathname.startsWith("/login")) {
    window.location.href = "/login";
  }
}

let accessRefreshPromise: Promise<string | null> | null = null;

async function refreshAccessTokenSilently(): Promise<string | null> {
  if (!accessRefreshPromise) {
    const storedRefresh =
      typeof window !== "undefined"
        ? window.localStorage.getItem("workpulse_refresh_token")
        : null;

    accessRefreshPromise = api
      .post("/auth/refresh", {
        client: "web",
        refreshToken: storedRefresh || undefined,
      })
      .then((response) => {
        const nextToken =
          response.data?.data?.accessToken || response.data?.data?.token || null;
        const nextRefresh = response.data?.data?.refreshToken || null;

        if (nextToken) setSessionAccessToken(nextToken);
        if (nextRefresh && typeof window !== "undefined") {
          try {
            window.localStorage.setItem("workpulse_refresh_token", nextRefresh);
          } catch {}
        }
        return nextToken;
      })
      .catch(() => null)
      .finally(() => {
        accessRefreshPromise = null;
      });
  }
  return accessRefreshPromise;
}
export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

function isFormDataBody(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  if (typeof FormData !== "undefined" && data instanceof FormData) return true;
  return (data as { constructor?: { name?: string } }).constructor?.name === "FormData";
}

function stripFormDataContentType(headers: unknown) {
  if (!headers) return;
  const bag = headers as { delete?: (name: string) => void; [key: string]: unknown };
  if (typeof bag.delete === "function") {
    bag.delete("Content-Type");
    bag.delete("content-type");
    return;
  }
  delete bag["Content-Type"];
  delete bag["content-type"];
}

// Request interceptor to attach JWT token
api.interceptors.request.use(
  (config) => {
    if (isFormDataBody(config.data)) {
      stripFormDataContentType(config.headers);
    }
    if (typeof window !== "undefined") {
      const token = getSessionAccessToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      } else {
        delete config.headers.Authorization;
      }
      const deviceId = getWebDeviceId();
      if (deviceId) {
        config.headers["x-device-id"] = deviceId;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => {
    // The server answered, so any outage screen from earlier is out of date.
    if (outageSignalled && typeof window !== "undefined") {
      outageSignalled = false;
      window.dispatchEvent(new Event("workpulse:server-recovered"));
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    if (!originalRequest) return Promise.reject(error);

    // A request the page itself cancelled (navigation, unmount) is not an outage.
    const serverFailure = !axios.isCancel(error) && (!error.response || error.response.status >= 500);
    const retryable = !originalRequest.skipTransientRetry && serverFailure && (!error.response || RETRYABLE_STATUSES.has(error.response.status));
    const method = String(originalRequest.method || "get").toLowerCase();
    const attempts = originalRequest._transientRetries ?? 0;

    if (retryable && method === "get" && attempts < MAX_TRANSIENT_RETRIES) {
      originalRequest._transientRetries = attempts + 1;
      await new Promise((resolve) => setTimeout(resolve, TRANSIENT_RETRY_DELAY_MS * (attempts + 1)));
      return api(originalRequest);
    }

    // Authentication failures belong to the sign-in/2FA UI. Showing the full
    // outage screen here hides the server response (for example AUTH_FAILED)
    // and makes a bad login look like the entire app is unavailable.
    const requestUrl = String(originalRequest.url || "");
    const isAuthRequest = requestUrl.includes("/auth/login")
      || requestUrl.includes("/auth/2fa/")
      || requestUrl.includes("/auth/refresh")
      || requestUrl.includes("/auth/me");

    if (typeof window !== "undefined" && serverFailure && !originalRequest.skipGlobalError && !isAuthRequest) {
      outageSignalled = true;
      const requestId = error.response?.headers?.["x-request-id"] || error.response?.headers?.["X-Request-Id"];
      window.dispatchEvent(new CustomEvent("workpulse:server-error", {
        detail: {
          kind: error.response ? "server" : "network",
          status: error.response?.status ?? 0,
          ...(typeof requestId === "string" && requestId ? { requestId } : {}),
        },
      }));
    }

    if (error.response?.status === 401 && !originalRequest.url?.includes("/auth/login") && !originalRequest.url?.includes("/auth/refresh") && !originalRequest.url?.includes("/auth/me")) {
      const retryableRequest = originalRequest as typeof originalRequest & { _workpulseRetry?: boolean };
      if (!retryableRequest._workpulseRetry) {
        retryableRequest._workpulseRetry = true;
        const refreshedToken = await refreshAccessTokenSilently();
        if (refreshedToken) {
          retryableRequest.headers = retryableRequest.headers || {};
          retryableRequest.headers.Authorization = "Bearer " + refreshedToken;
          return api(retryableRequest);
        }
      }

      const authorization = originalRequest.headers?.Authorization || originalRequest.headers?.authorization;
      const failedToken = typeof authorization === "string" && authorization.startsWith("Bearer ")
        ? authorization.slice(7)
        : undefined;
      forceSessionLogout(failedToken);
    }
    if (typeof window !== "undefined" && error.response?.status === 402) {
      const payload = error.response.data || {};
      window.dispatchEvent(new CustomEvent("workpulse:billing", { detail: payload }));
        // AuthContext refreshes the user entitlement and ProtectedRoute renders
        // the correct recovery UI. Avoid relying on a stale role cached in storage.
    }

    return Promise.reject(error);
  }
);

/* ==========================================
 * Domain API Services
 * ========================================== */

export const authApi = {
  discoverSso: async (email: string) => {
    const res = await api.post("/auth/sso/discover", { email });
    return res.data;
  },
  exchangeSso: async (code: string) => {
    const res = await api.post("/auth/sso/exchange", { code });
    return res.data;
  },
  loginWithGoogle: async (idToken: string) => {
    const res = await api.post("/auth/google", { idToken, client: "web" });
    return res.data;
  },
  login: async (identifier: string, password: string, organizationId?: string) => {
    const value = identifier.trim();
    const isPhone = /^\+?[\d\s()\-]+$/.test(value) && value.replace(/\D/g, "").length >= 10;
    const workspace = organizationId ? { organizationId } : {};
    const payload = isPhone
      ? { phone: value, password, client: "web", ...workspace }
      : { email: value, password, client: "web", ...workspace };
    const res = await api.post("/auth/login", payload);
    return res.data;
  },
  verifyTwoFactorLogin: async (challengeToken: string, code: string) => {
    const res = await api.post("/auth/2fa/verify-login", { challengeToken, code });
    return res.data;
  },
  beginTwoFactorSetup: async () => {
    const res = await api.post("/auth/2fa/setup");
    return res.data;
  },
  confirmTwoFactorSetup: async (code: string) => {
    const res = await api.post("/auth/2fa/confirm", { code });
    return res.data;
  },
  disableTwoFactor: async (code: string) => {
    const res = await api.post("/auth/2fa/disable", { code });
    return res.data;
  },
  register: async (payload: any) => {
    const res = await api.post("/auth/register", { ...payload, client: "web" });
    return res.data;
  },
  getMe: async () => {
    const res = await api.get("/auth/me");
    return res.data;
  },
  logout: async () => {
    const storedRefresh =
      typeof window !== "undefined"
        ? window.localStorage.getItem("workpulse_refresh_token")
        : null;
    try {
      const res = await api.post("/auth/logout", {
        client: "web",
        refreshToken: storedRefresh || undefined,
      });
      return res.data;
    } finally {
      clearQueryCache();
    }
  },
  refreshSession: async () => {
    // All callers share the same rotating refresh request. Without this,
    // simultaneous page requests can invalidate one another and show 401s.
    const nextToken = await refreshAccessTokenSilently();
    if (!nextToken) throw new Error("Session refresh failed");
    return { success: true, data: { accessToken: nextToken, token: nextToken, refreshToken: null } };
  },
  getPlans: async () => {
    const res = await api.get("/auth/plans");
    return res.data;
  },
  activatePlan: async (unlockCode: string) => {
    const res = await api.post("/auth/activate-plan", { unlockCode });
    return res.data;
  },
  changePassword: async (payload: { currentPassword?: string; newPassword: string }) => {
    const res = await api.post("/auth/change-password", payload);
    return res.data;
  },
  forgotPassword: async (email: string) => {
    const res = await api.post("/auth/forgot-password", { email });
    return res.data;
  },
  verifyEmail: async (email: string, code: string) => {
    const res = await api.post("/auth/verify-email", { email, code, client: "web" });
    return res.data;
  },
  resendVerification: async (email: string) => {
    const res = await api.post("/auth/resend-verification", { email });
    return res.data;
  },
  resetPassword: async (payload: { token: string; newPassword: string }) => {
    const res = await api.post("/auth/reset-password", payload);
    return res.data;
  },
  uploadAvatar: async (file: File) => {
    const form = new FormData();
    form.append("image", file);
    const res = await api.post("/auth/avatar", form);
    return res.data;
  },
  removeAvatar: async () => {
    const res = await api.put("/auth/me", { avatarUrl: null });
    return res.data;
  },
};

export const attendanceApi = {
  checkIn: async (data: {
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    workMode?: string;
    note?: string;
    locationLabel?: string;
  }) => {
    const res = await api.post("/attendance/check-in", {
      ...data,
      deviceId: getWebDeviceId(),
      timestamp: new Date().toISOString(),
    });
    return res.data;
  },
  checkOut: async (data: {
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    workMode?: string;
    note?: string;
    locationLabel?: string;
  }) => {
    const res = await api.post("/attendance/check-out", {
      ...data,
      deviceId: getWebDeviceId(),
      timestamp: new Date().toISOString(),
    });
    return res.data;
  },
  wfhCheckIn: async (wfhNote?: string) => {
    const res = await api.post("/attendance/wfh-check-in", {
      timestamp: new Date().toISOString(),
      wfhNote: wfhNote || "Remote work from home",
      deviceId: getWebDeviceId(),
    });
    return res.data;
  },
  startBreak: async (coords?: { latitude: number; longitude: number; accuracy?: number }) => {
    const res = await api.post("/attendance/break-start", { ...(coords || {}), timestamp: new Date().toISOString() });
    return res.data;
  },
  endBreak: async (coords?: { latitude: number; longitude: number; accuracy?: number }) => {
    const res = await api.post("/attendance/break-end", { ...(coords || {}), timestamp: new Date().toISOString() });
    return res.data;
  },
  startLunch: async (coords?: { latitude: number; longitude: number; accuracy?: number }) => {
    const res = await api.post("/attendance/lunch-start", { ...(coords || {}), timestamp: new Date().toISOString() });
    return res.data;
  },
  endLunch: async (coords?: { latitude: number; longitude: number; accuracy?: number }) => {
    const res = await api.post("/attendance/lunch-end", { ...(coords || {}), timestamp: new Date().toISOString() });
    return res.data;
  },
  startShiftPause: async (coords?: { latitude: number; longitude: number; accuracy?: number }) => {
    const res = await api.post("/attendance/pause-start", { ...(coords || {}), timestamp: new Date().toISOString() });
    return res.data;
  },
  endShiftPause: async (coords?: { latitude: number; longitude: number; accuracy?: number }) => {
    const res = await api.post("/attendance/pause-end", { ...(coords || {}), timestamp: new Date().toISOString() });
    return res.data;
  },
  // Both fall back gracefully in their callers, so a failure here is not an outage.
  getTodayStatus: async () => {
    const res = await api.get("/attendance/today", BACKGROUND_REQUEST);
    return res.data;
  },
  /** Today's present / leave / off / absent counts for each branch. Admin and HR only. */
  getBranchSummary: async () => {
    const res = await api.get("/attendance/branch-summary", BACKGROUND_REQUEST);
    return res.data;
  },
  getLiveToday: async (params?: { from?: string; to?: string }, options?: { fresh?: boolean }) => {
    const requestParams = options?.fresh ? { ...params, _refresh: Date.now() } : params;
    const res = await api.get("/attendance/live-today", { ...BACKGROUND_REQUEST, params: requestParams, headers: options?.fresh ? { "Cache-Control": "no-cache" } : undefined });
    return res.data;
  },
  getMyAttendance: async (params?: any) => {
    const res = await api.get("/attendance/my", { params });
    return res.data;
  },
  /** `background` marks a timer-driven refresh whose failure must not raise the outage overlay. */
  getAllAttendance: async (params?: any, options?: { background?: boolean }) => {
    const res = await api.get("/attendance/all", { params, ...(options?.background ? BACKGROUND_REQUEST : {}) });
    return res.data;
  },
  /** Date-range history. Admins and managers get the team; everyone else gets their own records. */
  getHistory: async (params: {
    from?: string;
    to?: string;
    date?: string;
    status?: string;
    employeeId?: string;
    branchId?: string;
    departmentId?: string;
    page?: number;
    limit?: number;
  }) => {
    const res = await api.get("/attendance/history", { params });
    return res.data;
  },
  getSummary: async (date?: string, branchId?: string, options?: { background?: boolean }) => {
    const res = await api.get("/attendance/summary", { params: { date, branchId }, ...(options?.background ? BACKGROUND_REQUEST : {}) });
    return res.data;
  },
  adminMarkAttendance: async (payload: {
    employeeId: string;
    date: string;
    status: string;
    leaveTypeId?: string;
    checkIn?: string;
    checkOut?: string;
    breakMinutes?: number;
    lunchMinutes?: number;
    reason?: string;
  }) => {
    const res = await api.post("/attendance/admin-mark", payload);
    return res.data;
  },
  // Batch sync offline punches after connectivity is restored
  syncOffline: async (punches: Array<{
    id: string;
    type: string;
    timestamp: string;
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    wfhNote?: string;
    workMode?: string;
    note?: string;
    deviceId?: string;
    locationLabel?: string;
  }>) => {
    const res = await api.post("/attendance/sync-offline", { punches });
    return res.data;
  },
};

export const dayOffWorkApi = {
  /** Ask for pre-approval, or submit weekly-off hours for review after punching out. */
  request: async (payload: { reasonType: string; note?: string; date?: string; approvalAfterWork?: boolean }) => {
    const res = await api.post("/attendance/day-off-work", payload);
    return res.data;
  },
  getMine: async () => {
    const res = await api.get("/attendance/day-off-work/my");
    return res.data;
  },
  /** Admin and HR: requests for one status (or ALL), with per-status counts in `counts`. */
  getRequests: async (params: { status?: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "ALL"; limit?: number } = {}) => {
    const res = await api.get("/attendance/day-off-work", { params: { status: "PENDING", limit: 200, ...params } });
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => {
    const res = await api.post(`/attendance/day-off-work/${id}/review`, payload);
    return res.data;
  },
};

export const shootRequestsApi = {
  create: async (payload: { date: string; shootName: string; location: string; travelHours?: number; startTime?: string; endTime?: string; employeeIds?: string[]; note?: string }) => (await api.post("/attendance/shoot-requests", payload)).data,
  update: async (id: string, payload: { date: string; shootName: string; location: string; travelHours?: number; startTime?: string; endTime?: string; employeeIds?: string[]; note?: string }) => (await api.patch(`/attendance/shoot-requests/${id}`, payload)).data,
  getMine: async () => (await api.get("/attendance/shoot-requests/my")).data,
  getParticipants: async () => (await api.get("/attendance/shoot-requests/participants")).data,
  getAll: async (params: { status?: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "CANCELLATION_PENDING" | "ALL" } = {}) => (await api.get("/attendance/shoot-requests", { params: { status: "PENDING", limit: 200, ...params } })).data,
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => (await api.post(`/attendance/shoot-requests/${id}/review`, payload)).data,
  cancel: async (id: string) => (await api.post(`/attendance/shoot-requests/${id}/cancel`)).data,
  cancelReview: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => (await api.post(`/attendance/shoot-requests/${id}/cancel-review`, payload)).data,
};

export const shootSettlementsApi = {
  create: async (payload: any) => (await api.post("/attendance/shoot-settlements", payload)).data,
  getMine: async () => (await api.get("/attendance/shoot-settlements/my")).data,
  getAll: async (status?: string) => (await api.get("/attendance/shoot-settlements", { params: status ? { status } : undefined })).data,
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string; travelAllowanceAmount?: number; approvedAllowanceAmount?: number; approvedExpenseAmount?: number; approvedShootMinutes?: number }) => (await api.patch(`/attendance/shoot-settlements/${id}/review`, payload)).data,
  reviewOvertime: async (id: string, payload: any) => (await api.patch(`/attendance/shoot-settlements/${id}/overtime-review`, payload)).data,
};

export const travelAllowancesApi = {
  locations: async () => (await api.get("/travel-allowances/locations")).data,
  createLocation: async (payload: { name: string; address?: string; travelHours: number | null }) => (await api.post("/travel-allowances/locations", payload)).data,
  updateLocation: async (id: string, payload: { name?: string; address?: string; travelHours?: number | null }) => (await api.patch(`/travel-allowances/locations/${id}`, payload)).data,
  saveLocations: async (locations: Array<{ locationId: string; travelHours: number | null }>) => (await api.put("/travel-allowances/locations", { locations })).data,
  removeLocation: async (locationId: string) => (await api.delete(`/travel-allowances/locations/${locationId}`)).data,
  preview: async (branchId: string, travelDate: string) => (await api.get("/travel-allowances/preview", { params: { branchId, travelDate } })).data,
  create: async (payload: { branchId: string; travelDate: string; purpose: string }) => (await api.post("/travel-allowances", payload)).data,
  mine: async () => (await api.get("/travel-allowances/my")).data,
  list: async (status = "ALL") => (await api.get("/travel-allowances", { params: { status } })).data,
  complete: async (id: string) => (await api.patch(`/travel-allowances/${id}/complete`)).data,
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => (await api.patch(`/travel-allowances/${id}/review`, payload)).data,
};
export const correctionsApi = {
  getAuditLog: async (page = 1, limit = 10) => {
    const res = await api.get("/attendance/corrections/audit-log", { params: { page, limit } });
    return res.data;
  },
  deleteAuditLog: async (id: string) => {
    const res = await api.delete(`/attendance/corrections/audit-log/${id}`);
    return res.data;
  },
  request: async (payload: { attendanceId?: string; date?: string; requestedCheckIn?: string; requestedCheckOut?: string; requestedBreakMinutes?: number; requestedLunchMinutes?: number; reason: string }) => {
    const res = await api.post("/attendance/corrections/request", payload);
    return res.data;
  },
  getMyCorrections: async () => {
    const res = await api.get("/attendance/corrections/my");
    return res.data;
  },
  getPendingCorrections: async () => {
    const res = await api.get("/attendance/corrections/pending");
    return res.data;
  },
  getAllCorrections: async () => {
    const res = await api.get("/attendance/corrections", { params: { status: "ALL", limit: 500 } });
    return res.data;
  },
  /** Requests for one status (or ALL), with per-status counts in `counts`. */
  getCorrections: async (params: { status?: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "ALL"; limit?: number; page?: number; employeeId?: string } = {}) => {
    const res = await api.get("/attendance/corrections", { params: { status: "PENDING", limit: 500, ...params } });
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => {
    const res = await api.post(`/attendance/corrections/${id}/review`, payload);
    return res.data;
  },
};

export const leavesApi = {
  /** Week offs, holidays and company leave between two dates (YYYY-MM-DD) for the signed-in person. */
  getDayOffCalendar: async (from: string, to: string) => {
    const res = await api.get("/leaves/calendar", { params: { from, to }, skipGlobalError: true });
    return res.data;
  },
  getTypes: async () => {
    const res = await api.get("/leaves/types", { skipGlobalError: true });
    return res.data;
  },
  createType: async (payload: any) => {
    const res = await api.post("/leaves/types", payload);
    return res.data;
  },
  updateType: async (id: string, payload: any) => {
    const res = await api.put(`/leaves/types/${id}`, payload);
    return res.data;
  },
  deleteType: async (id: string) => {
    const res = await api.delete(`/leaves/types/${id}`);
    return res.data;
  },
  carryForward: async (payload: { fromYear?: number; toYear?: number; maxDays?: number }) => {
    const res = await api.post("/leaves/carry-forward", payload);
    return res.data;
  },
  getBalances: async () => {
    const res = await api.get("/leaves/balances", { skipGlobalError: true });
    return res.data;
  },
  getTeamBalances: async (year?: number) => {
    try {
      const res = await api.get("/leaves/balances/team", { params: { year }, skipGlobalError: true });
      return res.data;
    } catch (error: any) {
      // Alpha may still be serving an older release with the legacy route.
      if (error?.response?.status !== 404) throw error;
      try {
        const res = await api.get("/leaves/team-balances", { params: { year }, skipGlobalError: true });
        return res.data;
      } catch (legacyError: any) {
        if (legacyError?.response?.status !== 404) throw legacyError;

        // Older deployments do not have either team-summary route yet, but
        // they do expose the employee list and individual balance endpoint.
        // Build the same response shape from those routes until the backend
        // release containing /leaves/balances/team is deployed.
        try {
          const employeeResponse = await employeesApi.getAll({ status: "ALL", limit: 500 });
          const employees = Array.isArray(employeeResponse)
            ? employeeResponse
            : employeeResponse?.data || employeeResponse?.employees || employeeResponse?.records || [];
          const rows = await Promise.all(employees.map(async (employee: any) => {
            try {
              const balanceResponse = await leavesApi.getEmployeeBalances(employee.id, year);
              const payload = balanceResponse?.data || balanceResponse;
              const balances = payload?.balances || [];
              const remainingByCode = Object.fromEntries(
                balances
                  .filter((balance: any) => balance?.leaveType?.code)
                  .map((balance: any) => [String(balance.leaveType.code).toUpperCase(), Number(balance.remainingDays || 0)]),
              );
              const paidRemainingDays = balances
                .filter((balance: any) => balance?.leaveType?.isPaid === true)
                .reduce((sum: number, balance: any) => sum + Number(balance.remainingDays || 0), 0);
              const unpaidRemainingDays = balances
                .filter((balance: any) => balance?.leaveType?.isPaid === false)
                .reduce((sum: number, balance: any) => sum + Number(balance.remainingDays || 0), 0);
              const unpaidTakenDays = balances
                .filter((balance: any) => balance?.leaveType?.isPaid === false)
                .reduce((sum: number, balance: any) => sum + Number(balance.usedDays || 0), 0);
              return {
                employee: payload?.employee || employee,
                year: payload?.year || year,
                paidRemainingDays,
                unpaidRemainingDays,
                unpaidTakenDays,
                remainingByLeaveType: remainingByCode,
              };
            } catch {
              return null;
            }
          }));
          return rows.filter(Boolean);
        } catch (employeeError: any) {
          if (employeeError?.response?.status === 404) return [];
          throw employeeError;
        }
      }
    }
  },
  getEmployeeBalances: async (employeeId: string, year?: number) => {
    const res = await api.get(`/leaves/employees/${employeeId}/balances`, { params: { year }, skipGlobalError: true });
    return res.data;
  },
  adjustGrant: async (employeeId: string, payload: { leaveTypeId: string; days: number; year?: number }) => {
    const res = await api.post(`/leaves/employees/${employeeId}/grant`, payload);
    return res.data;
  },
  getDepartmentConflicts: async (startDate: string, endDate: string, employeeId?: string) => {
    const res = await api.get("/leaves/conflicts", { params: { startDate, endDate, employeeId }, skipGlobalError: true });
    return res.data;
  },
  getEligibility: async () => {
    const res = await api.get("/leaves/eligibility", { skipGlobalError: true });
    return res.data;
  },
  apply: async (payload: {
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    reason: string;
    employeeId?: string;
    totalDays?: number;
    halfDayPeriod?: "MORNING" | "AFTERNOON";
  }) => {
    const res = await api.post("/leaves/apply", payload);
    return res.data;
  },
  getMyLeaves: async () => {
    const res = await api.get("/leaves/my", { skipGlobalError: true });
    return res.data;
  },
  getAllLeaves: async (params?: any) => {
    const res = await api.get("/leaves", { params, skipGlobalError: true });
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => {
    const res = await api.put(`/leaves/${id}/review`, payload);
    return res.data;
  },
  requestDateChange: async (id: string, payload: { newStartDate: string; newEndDate: string; reason: string }) => (await api.post(`/leaves/requests/${id}/date-change`, payload)).data,
  // Date-change history is an optional extension of the leave page. Older
  // deployments may not have its table yet, so do not turn that feed's
  // failure into a page-wide outage screen.
  getMyDateChanges: async () => (await api.get("/leaves/date-changes/my", { skipGlobalError: true })).data,
  // Optional for older databases until the leave-change migration is applied.
  getDateChanges: async (status = "PENDING") => (await api.get("/leaves/date-changes", { params: { status }, skipGlobalError: true })).data,
  reviewDateChange: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => (await api.put(`/leaves/date-changes/${id}/review`, payload)).data,
};

export const workFromHomeApi = {
  create: async (payload: { startDate: string; endDate: string; reason: string }) => (await api.post("/work-from-home", payload)).data,
  getMy: async () => (await api.get("/work-from-home/my")).data,
  getAll: async (params?: { status?: string }) => (await api.get("/work-from-home", { params })).data,
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => (await api.post("/work-from-home/" + id + "/review", payload)).data,
};
export const companyLeavesApi = {
  list: async (params?: { from?: string; to?: string }) => {
    const res = await api.get("/company-leaves", { params });
    return res.data;
  },
  create: async (payload: {
    title: string;
    reason?: string;
    startDate: string;
    endDate: string;
    isPaid: boolean;
    branchId?: string;
    notify?: boolean;
  }) => {
    const res = await api.post("/company-leaves", payload);
    return res.data;
  },
  remove: async (id: string) => {
    const res = await api.delete(`/company-leaves/${id}`);
    return res.data;
  },
};

export const permissionsApi = {
  my: async () => {
    const res = await api.get("/permissions/my");
    return res.data;
  },
  apply: async (payload: { date: string; startTime: string; endTime: string; reason: string }) => {
    const res = await api.post("/permissions", payload);
    return res.data;
  },
  cancel: async (id: string) => {
    const res = await api.delete(`/permissions/${id}`);
    return res.data;
  },
  start: async (id: string, payload: { latitude?: number; longitude?: number; accuracy?: number; locationLabel?: string }) => {
    const res = await api.post(`/permissions/${id}/start`, payload);
    return res.data;
  },
  end: async (id: string, payload: { latitude?: number; longitude?: number; accuracy?: number; locationLabel?: string }) => {
    const res = await api.post(`/permissions/${id}/end`, payload);
    return res.data;
  },
  list: async (params?: { status?: string; employeeId?: string }) => {
    const res = await api.get("/permissions", { params });
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; note?: string }) => {
    const res = await api.put(`/permissions/${id}/review`, payload);
    return res.data;
  },
};

export const payrollApi = {
  getCycle: async (month: number, year: number) => {
    const res = await api.get("/payroll/cycle", { params: { month, year } });
    return res.data;
  },
  getMyPayslips: async () => {
    const res = await api.get("/payroll/my-payslips");
    return res.data;
  },
  getPayslips: async (params?: any) => {
    const res = await api.get("/payroll/payslips", { params });
    return res.data;
  },
  getPayslipDetails: async (id: string) => {
    const res = await api.get(`/payroll/payslips/${id}/details`);
    return res.data;
  },
  downloadPayslipPdf: async (id: string) => {
    const res = await api.get(`/payroll/payslips/${id}/pdf`, {
      responseType: "blob",
    });
    return res.data;
  },
  downloadPayrollPdf: async (params: { month: number; year: number; branchId?: string; departmentId?: string; employeeId?: string; status?: string }) => {
    const res = await api.get("/payroll/payslips/export.pdf", { params, responseType: "blob" });
    return res.data;
  },
  getSalaryStructure: async (employeeId: string) => {
    const res = await api.get(`/payroll/salary-structure/${employeeId}`);
    return res.data;
  },
  recordSalaryRevision: async (payload: any) => {
    const res = await api.post("/payroll/salary-revision", payload);
    return res.data;
  },
  upsertSalaryStructure: async (payload: any) => {
    const res = await api.post("/payroll/salary-structure", payload);
    return res.data;
  },
  bulkUpsertSalaryStructures: async (payload: {
    entries: { employeeId: string; annualCtc: number }[];
    split?: { basic: number; hra: number; special: number; other: number };
    notify?: boolean;
  }) => {
    const res = await api.post("/payroll/salary-structure/bulk", payload);
    return res.data;
  },
  calculatePreview: async (params: { month: number; year: number; employeeId?: string }) => {
    // Organization-wide payroll preview calculates attendance, leave,
    // overtime, expenses and deductions for every employee. It can
    // legitimately outlive the normal 20-second request budget, so keep this
    // request-specific and let PayrollView show its own error state.
    const res = await api.get("/payroll/calculate", {
      params,
      timeout: 120000,
      skipGlobalError: true,
      skipTransientRetry: true,
    });
    return res.data;
  },
  generateBatch: async (payload: { month: number; year: number }) => {
    // Organization payroll is intentionally long-running: each configured
    // employee is calculated, statutory TDS is applied, and the payslip plus
    // related claims are committed. Do not let the global 20s UI timeout or
    // transient retry turn a slow success into a duplicate generation attempt.
    const res = await api.post("/payroll/generate", payload, {
      timeout: 120000,
      skipGlobalError: true,
      skipTransientRetry: true,
    });
    return res.data;
  },
  generateBatchAsync: async (payload: { month: number; year: number }) => {
    const res = await api.post("/payroll/generate/async", payload, { skipGlobalError: true });
    return res.data;
  },
  approveBatch: async (payload: { batchId?: string; month?: number; year?: number }) => {
    const res = await api.post("/payroll/approve-batch", payload);
    return res.data;
  },
  disburseBatch: async (payload: { batchId?: string; month?: number; year?: number }) => {
    const res = await api.post("/payroll/disburse-batch", payload);
    return res.data;
  },
  disbursePayslip: async (id: string, payload?: { remarks?: string }) => {
    const res = await api.post(`/payroll/payslips/${id}/disburse`, payload || {});
    return res.data;
  },
  updatePayslipStatus: async (id: string, status: "PENDING_APPROVAL" | "ON_HOLD" | "APPROVED" | "DISBURSED" | "REJECTED", remarks?: string) => {
    const res = await api.patch(`/payroll/payslips/${id}/status`, { status, remarks });
    return res.data;
  },
  updateOvertimeAmount: async (id: string, payload: { overtimeHours: number; overtimePay: number; reason: string }) => {
    const res = await api.patch(`/payroll/payslips/${id}/overtime-amount`, payload);
    return res.data;
  },
  getReports: async (params?: any) => {
    const res = await api.get("/payroll/reports", { params });
    return res.data;
  },
  getItDeclaration: async (params?: { employeeId?: string; financialYear?: string }) => {
    const res = await api.get("/payroll/it-declaration", { params });
    return res.data;
  },
  saveItDeclaration: async (payload: any) => {
    const res = await api.put("/payroll/it-declaration", payload);
    return res.data;
  },
  previewTds: async (params?: { employeeId?: string; financialYear?: string }) => {
    const res = await api.get("/payroll/tds-preview", { params });
    return res.data;
  },
  generateForm16: async (payload: { employeeId?: string; financialYear?: string }) => {
    const res = await api.post("/payroll/form-16/generate", payload);
    return res.data;
  },
  downloadForm16Html: async (params?: { employeeId?: string; financialYear?: string }) => {
    const res = await api.get("/payroll/form-16", { params, responseType: "blob" });
    return res.data;
  },
  downloadExport: async (kind: "pf-ecr" | "esi" | "neft", month: number, year: number, scope?: { branchId?: string; departmentId?: string }) => {
    const res = await api.get(`/payroll/exports/${kind}`, {
      params: { month, year, ...scope },
      responseType: "blob",
    });
    return res;
  },
  listExports: async () => {
    const res = await api.get("/payroll/exports");
    return res.data;
  },
  downloadSavedExport: async (id: string) => {
    return api.get(`/payroll/exports/${id}/download`, { responseType: "blob" });
  },
};

export const jobsApi = {
  list: async () => (await api.get("/jobs", { skipGlobalError: true })).data,
  get: async (id: string) => (await api.get(`/jobs/${id}`, { skipGlobalError: true })).data,
  create: async (type: "PAYROLL_GENERATE" | "REPORT_DAILY" | "REPORT_MONTHLY", payload: Record<string, unknown>) => (await api.post("/jobs", { type, payload }, { skipGlobalError: true })).data,
};

export const billingApi = {
  quote: async (payload: { plan: string; billingCycle: string; couponCode?: string }) => {
    const res = await api.post("/billing/quote", payload);
    return res.data;
  },
  checkout: async (payload: { plan: string; billingCycle: string; couponCode?: string; idempotencyKey?: string }) => {
    const res = await api.post("/billing/checkout", payload);
    return res.data;
  },
  verify: async (payload: any) => {
    const res = await api.post("/billing/verify", payload);
    return res.data;
  },
  orders: async () => {
    const res = await api.get("/billing/orders");
    return res.data;
  },
  downloadInvoice: async (id: string) => api.get(`/billing/orders/${id}/invoice`, { responseType: "blob" }),
  cancel: async () => {
    const res = await api.post("/billing/cancel");
    return res.data;
  },
};

export const platformApi = {
  overview: async () => {
    const res = await api.get("/admin/platform/overview", { skipGlobalError: true });
    return res.data;
  },
  revenue: async (days = 30) => {
    const res = await api.get("/admin/platform/revenue", { params: { days }, skipGlobalError: true });
    return res.data;
  },
  attention: async () => {
    const res = await api.get("/admin/platform/attention", { skipGlobalError: true });
    return res.data;
  },
  activity: async (params?: { action?: string; clientId?: string; page?: number; limit?: number }) => {
    const res = await api.get("/admin/platform/activity", { params, skipGlobalError: true });
    return res.data;
  },
  clients: async (params?: {
    search?: string;
    plan?: string;
    status?: string;
    expiring?: boolean;
    sort?: string;
    page?: number;
    limit?: number;
  }) => {
    const res = await api.get("/admin/platform/clients", { params, skipGlobalError: true });
    return res.data;
  },
  client: async (id: string) => {
    const res = await api.get(`/admin/platform/clients/${id}`, { skipGlobalError: true });
    return res.data;
  },
  act: async (
    id: string,
    body: { action: "EXTEND" | "CHANGE_PLAN" | "SUSPEND" | "REACTIVATE"; days?: number; plan?: string; billingCycle?: string; reason?: string; confirmName?: string },
  ) => {
    const res = await api.post(`/admin/platform/clients/${id}/actions`, body);
    return res.data;
  },
  sendAdminPasswordReset: async (id: string) => {
    const res = await api.post(`/admin/platform/clients/${id}/admin-password-reset`);
    return res.data;
  },
  developers: async () => (await api.get("/admin/platform/developers", { skipGlobalError: true })).data,
  createDeveloper: async (email: string) => (await api.post("/admin/platform/developers", { email })).data,
  updateDeveloper: async (id: string, isActive: boolean) =>
    (await api.patch(`/admin/platform/developers/${id}`, { isActive })).data,
};

export const billingAdminApi = {
  prices: async () => {
    const res = await api.get("/admin/billing/prices");
    return res.data;
  },
  updatePrice: async (plan: string, billingCycle: string, payload: { priceInr: number; isActive?: boolean }) => {
    const res = await api.put(`/admin/billing/prices/${plan}/${billingCycle}`, payload);
    return res.data;
  },
  limits: async () => {
    const res = await api.get("/admin/billing/limits");
    return res.data;
  },
  updateLimit: async (plan: string, payload: { maxEmployees: number; maxBranches: number; hasGeofence: boolean; hasPayroll: boolean; hasShiftPlanner: boolean; hasApiAccess: boolean }) => {
    const res = await api.put(`/admin/billing/limits/${plan}`, payload);
    return res.data;
  },
  offers: async () => {
    const res = await api.get("/admin/billing/offers");
    return res.data;
  },
  createOffer: async (payload: any) => {
    const res = await api.post("/admin/billing/offers", payload);
    return res.data;
  },
  updateOffer: async (id: string, payload: any) => {
    const res = await api.put(`/admin/billing/offers/${id}`, payload);
    return res.data;
  },
  deactivateOffer: async (id: string) => {
    const res = await api.delete(`/admin/billing/offers/${id}`);
    return res.data;
  },
};

export const orgApi = {
  get: async () => {
    const res = await api.get("/organization");
    return res.data;
  },
  update: async (payload: any) => {
    const res = await api.put("/organization", payload);
    return res.data;
  },
  updateSso: async (payload: { enabled: boolean; issuer?: string; clientId?: string; clientSecret?: string; emailDomain?: string }) => {
    const res = await api.put("/organization", { sso: payload });
    return res.data;
  },
  uploadLogo: async (file: File) => {
    const form = new FormData();
    form.append("logo", file);
    const res = await api.post("/organization/logo", form);
    return res.data;
  },
  removeLogo: async () => {
    const res = await api.delete("/organization/logo");
    return res.data;
  },
  getExitDocumentTemplates: async () => {
    const res = await api.get("/organization/exit-document-templates");
    return res.data;
  },
  updateExitDocumentTemplates: async (payload: any) => {
    const res = await api.put("/organization/exit-document-templates", payload);
    return res.data;
  },
  uploadExitDocumentAsset: async (kind: "signature" | "stamp" | "background" | "header" | "footer", file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await api.post(`/organization/exit-document-assets/${kind}`, form);
    return res.data;
  },
  removeExitDocumentAsset: async (kind: "signature" | "stamp" | "background" | "header" | "footer") => {
    const res = await api.delete(`/organization/exit-document-assets/${kind}`);
    return res.data;
  },
};

/** Offer letter templates: several per company, one is the default for new offers. */
export const offerTemplatesApi = {
  list: async () => (await api.get("/organization/offer-letter-templates")).data,
  create: async (payload: { name?: string; fromId?: string }) => (await api.post("/organization/offer-letter-templates", payload)).data,
  update: async (id: string, payload: { name?: string; template?: unknown }) => (await api.put(`/organization/offer-letter-templates/${id}`, payload)).data,
  setDefault: async (id: string) => (await api.post(`/organization/offer-letter-templates/${id}/default`)).data,
  remove: async (id: string) => (await api.delete(`/organization/offer-letter-templates/${id}`)).data,
  uploadImage: async (id: string, kind: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return (await api.post(`/organization/offer-letter-templates/${id}/assets/${kind}`, form, { headers: { "Content-Type": "multipart/form-data" } })).data;
  },
  removeImage: async (id: string, kind: string) => (await api.delete(`/organization/offer-letter-templates/${id}/assets/${kind}`)).data,
  uploadPdf: async (id: string, role: "form" | "letterhead", file: File) => {
    const form = new FormData();
    form.append("file", file);
    return (await api.post(`/organization/offer-letter-templates/${id}/pdf/${role}`, form, { headers: { "Content-Type": "multipart/form-data" } })).data;
  },
  removePdf: async (id: string, role: "form" | "letterhead") => (await api.delete(`/organization/offer-letter-templates/${id}/pdf/${role}`)).data,
  /** Renders a sample offer PDF from the unsaved draft. Returns the PDF as a Blob. */
  preview: async (id: string, draft: unknown, signal?: AbortSignal) => {
    const res = await api.post(`/organization/offer-letter-templates/${id}/preview`, draft, { responseType: "blob", skipGlobalError: true, skipTransientRetry: true, signal } as any);
    return res.data as Blob;
  },
};

export const loansApi = {
  /** Every request as a plain array (approvals inbox, payroll). The Loans page uses `page` instead. */
  list: async (params?: any) => {
    const res = await api.get("/loans", { params });
    return res.data;
  },
  /** One page of requests plus totals for the whole filtered set. */
  page: async (params: any) => {
    const res = await api.get("/loans", { params });
    return res.data;
  },
  /** Yearly totals and a month-by-month breakdown of one year. */
  overview: async (params?: any) => {
    const res = await api.get("/loans/overview", { params });
    return res.data;
  },
  /** Reviewers only: one row per employee who has taken a loan or advance. */
  employees: async (params?: any) => {
    const res = await api.get("/loans/employees", { params });
    return res.data;
  },
  employeeHistory: async (employeeId: string) => {
    const res = await api.get(`/loans/employees/${encodeURIComponent(employeeId)}`);
    return res.data;
  },
  apply: async (payload: any) => {
    const res = await api.post("/loans", payload);
    return res.data;
  },
  review: async (id: string, payload: any) => {
    const res = await api.put(`/loans/${id}/review`, payload);
    return res.data;
  },
};

export const companyRequestsApi = {
  meta: async () => (await api.get("/company-requests/meta")).data,
  list: async (scope?: "mine") => (await api.get("/company-requests", { params: scope ? { scope } : undefined })).data,
  get: async (id: string) => (await api.get(`/company-requests/${id}`)).data,
  create: async (payload: FormData) =>
    (await api.post("/company-requests", payload)).data,
  decide: async (id: string, payload: { decision: "APPROVE" | "REJECT" | "REVIEW"; note?: string }) =>
    (await api.post(`/company-requests/${id}/decision`, payload)).data,
  plan: async (id: string, payload: { finalCost: number | string; deliveryDate: string; vendor?: string }) =>
    (await api.put(`/company-requests/${id}/plan`, payload)).data,
  advance: async (id: string, payload: { to: "ORDERED" | "DELIVERED"; note?: string }) =>
    (await api.post(`/company-requests/${id}/status`, payload)).data,
  cancel: async (id: string, payload?: { note?: string }) => (await api.post(`/company-requests/${id}/cancel`, payload || {})).data,
  summary: async () => (await api.get("/company-requests/summary")).data,
  setBudget: async (monthlyBudget: number | string) => (await api.put("/company-requests/settings/budget", { monthlyBudget })).data,
};

export type PostPerson = { userId: string; name: string; photoUrl: string | null };
export type PostComment = { id: string; announcementId: string; body: string; createdAt: string; author: PostPerson; canDelete: boolean; parentId: string | null; likeCount: number; likedByMe: boolean };

export const announcementsApi = {
  likes: async (id: string) => (await api.get(`/announcements/${id}/likes`)).data,
  setLike: async (id: string, liked: boolean) => (await api.put(`/announcements/${id}/like`, { liked })).data,
  comments: async (id: string) => (await api.get(`/announcements/${id}/comments`)).data,
  addComment: async (id: string, body: string, parentId?: string) => (await api.post(`/announcements/${id}/comments`, { body, parentId })).data,
  setCommentLike: async (id: string, commentId: string, liked: boolean) => (await api.put(`/announcements/${id}/comments/${commentId}/like`, { liked })).data,
  removeComment: async (id: string, commentId: string) => (await api.delete(`/announcements/${id}/comments/${commentId}`)).data,
  list: async () => {
    const res = await api.get("/announcements");
    return res.data;
  },
  create: async (payload: any, image?: File | null) => {
    let body = payload;
    if (image) {
      body = new FormData();
      for (const [key, value] of Object.entries(payload)) if (value !== null) body.append(key, String(value));
      body.append("image", image);
    }
    const res = await api.post("/announcements", body);
    return res.data;
  },
  update: async (id: string, payload: any, image?: File | null) => {
    let body = payload;
    if (image) {
      body = new FormData();
      for (const [key, value] of Object.entries(payload)) if (value !== null) body.append(key, String(value));
      body.append("image", image);
    }
    const res = await api.put(`/announcements/${id}`, body);
    return res.data;
  },
  remove: async (id: string) => {
    const res = await api.delete(`/announcements/${id}`);
    return res.data;
  },
};

export const supportApi = {
  list: async (params?: { scope?: "mine" | "queue"; status?: string }) =>
    (await api.get("/support", { params })).data,
  get: async (id: string) => (await api.get(`/support/${id}`)).data,
  create: async (payload: {
    subject: string;
    description: string;
    category?: string;
    supportTeam?: string;
    requestType?: string;
    assetType?: string;
    expectedDeliveryDate?: string;
    priority?: string;
    sourcePage?: string;
    userAgent?: string;
    metadata?: Record<string, unknown>;
  }) => (await api.post("/support", payload)).data,
  reply: async (id: string, body: string, isInternal = false) =>
    (await api.post(`/support/${id}/messages`, { body, isInternal })).data,
  update: async (id: string, payload: { status?: string; priority?: string; assignedToId?: string | null; expectedDeliveryDate?: string | null }) =>
    (await api.patch(`/support/${id}`, payload)).data,
  close: async (id: string) => (await api.post(`/support/${id}/close`)).data,
  deleteMessage: async (id: string, messageId: string) => (await api.delete(`/support/${id}/messages/${messageId}`)).data,
  clearConversation: async (id: string) => (await api.delete(`/support/${id}/messages`)).data,
};

export const appraisalsApi = {
  list: async () => {
    const res = await api.get("/appraisals");
    return res.data;
  },
  create: async (payload: any) => {
    const res = await api.post("/appraisals", payload);
    return res.data;
  },
  get: async (id: string) => {
    const res = await api.get(`/appraisals/${id}`);
    return res.data;
  },
  mine: async () => {
    const res = await api.get("/appraisals/mine");
    return res.data;
  },
  submitSelf: async (id: string, payload: any) => {
    const res = await api.put(`/appraisals/reviews/${id}/self`, payload);
    return res.data;
  },
  submitManager: async (id: string, payload: any) => {
    const res = await api.put(`/appraisals/reviews/${id}/manager`, payload);
    return res.data;
  },
};

export const apiKeysApi = {
  list: async () => {
    const res = await api.get("/api-keys");
    return res.data;
  },
  create: async (name: string) => {
    const res = await api.post("/api-keys", { name });
    return res.data;
  },
  revoke: async (id: string) => {
    const res = await api.delete(`/api-keys/${id}`);
    return res.data;
  },
};

export const webhooksApi = {
  list: async () => (await api.get("/webhooks")).data,
  create: async (payload: { url: string; events?: string[] }) => (await api.post("/webhooks", payload)).data,
  update: async (id: string, payload: { url?: string; events?: string[]; isActive?: boolean }) => (await api.patch(`/webhooks/${id}`, payload)).data,
  remove: async (id: string) => (await api.delete(`/webhooks/${id}`)).data,
  test: async (id: string) => (await api.post(`/webhooks/${id}/test`)).data,
};

export const chatApi = {
  teammates: async (params?: { search?: string; branchId?: string; page?: number; limit?: number }) => {
    const res = await api.get("/chat/teammates", { params });
    return res.data;
  },
  threads: async () => {
    const res = await api.get("/chat/threads");
    return res.data;
  },
  open: async (userId: string) => {
    const res = await api.post("/chat/threads", { userId });
    return res.data;
  },
  createGroup: async (payload: { title: string; userIds: string[] }) => {
    const res = await api.post("/chat/groups", payload);
    return res.data;
  },
  updateGroup: async (threadId: string, payload: { title: string }) => {
    const res = await api.patch(`/chat/groups/${threadId}`, payload);
    return res.data;
  },
  uploadGroupAvatar: async (threadId: string, file: File) => {
    const form = new FormData();
    form.append("avatar", file);
    const res = await api.post(`/chat/groups/${threadId}/avatar`, form);
    return res.data;
  },
  deleteGroup: async (threadId: string) => {
    const res = await api.delete(`/chat/groups/${threadId}`);
    return res.data;
  },
  messages: async (threadId: string, params?: { page?: number; limit?: number }) => {
    const res = await api.get(`/chat/threads/${threadId}/messages`, { params });
    return res.data;
  },
  send: async (threadId: string, body: string) => {
    const res = await api.post(`/chat/threads/${threadId}/messages`, { body });
    return res.data;
  },
  deleteMessage: async (threadId: string, messageId: string) => {
    const res = await api.delete(`/chat/threads/${threadId}/messages/${messageId}`);
    return res.data;
  },
  clear: async (threadId: string) => {
    const res = await api.delete(`/chat/threads/${threadId}/messages`);
    return res.data;
  },
};

export type AssistantChatBody = {
  message: string;
  conversationId?: string;
  selectedEmployeeId?: string;
  pageContext?: { page?: string; view?: string; from?: string; to?: string; employeeId?: string; employeeName?: string };
};
export type AssistantStreamEvent = { type: "status" | "delta" | "reset"; text?: string };

/**
 * Streams one assistant answer over server-sent events. Resolves with the same
 * payload as POST /ai/chat. Throws an error with `fallback: true` when the
 * stream could not start (for example an expired token), so the caller can
 * retry through the normal axios client, which refreshes the session.
 */
export async function streamAssistantChat(body: AssistantChatBody, onEvent: (event: AssistantStreamEvent) => void, signal?: AbortSignal) {
  const token = getSessionAccessToken();
  const deviceId = typeof window !== "undefined" ? getWebDeviceId() : null;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/ai/chat/stream`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(deviceId ? { "x-device-id": deviceId } : {}) },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    throw Object.assign(new Error("The assistant stream could not start."), { fallback: true, cause: error });
  }
  if (!response.ok || !response.body) throw Object.assign(new Error(`The assistant stream could not start (${response.status}).`), { fallback: true, status: response.status });

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: any = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let boundary = buffer.indexOf("\n\n");
    while (boundary >= 0) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
      let event = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (!data.length) continue;
      const payload = JSON.parse(data.join("\n"));
      if (event === "done") result = payload;
      else if (event === "error") throw Object.assign(new Error(payload.message || "The assistant could not answer."), { status: payload.statusCode, response: { status: payload.statusCode, data: { message: payload.message, code: payload.code } } });
      else onEvent(payload as AssistantStreamEvent);
    }
  }
  if (!result) throw new Error("The connection was interrupted before the answer arrived. Reopen the conversation to see it.");
  return result;
}

export const aiApi = {
  status: async () => (await api.get("/ai/status", { skipGlobalError: true })).data,
  chat: async (message: string, conversationId?: string, selectedEmployeeId?: string, pageContext?: AssistantChatBody["pageContext"]) => (await api.post("/ai/chat", { message, conversationId, selectedEmployeeId, pageContext }, { skipGlobalError: true })).data,
  chatStream: streamAssistantChat,
  people: async () => (await api.get("/ai/people", { skipGlobalError: true })).data,
  conversations: async () => (await api.get("/ai/conversations", { skipGlobalError: true })).data,
  messages: async (id: string) => (await api.get(`/ai/conversations/${id}`, { skipGlobalError: true })).data,
  removeConversation: async (id: string) => (await api.delete(`/ai/conversations/${id}`, { skipGlobalError: true })).data,
  confirmAction: async (conversationId: string, token: string) => (await api.post("/ai/actions/confirm", { conversationId, token }, { skipGlobalError: true })).data,
  cancelAction: async (conversationId: string, token: string) => (await api.post("/ai/actions/cancel", { conversationId, token }, { skipGlobalError: true })).data,
  prepareAction: async (conversationId: string | undefined, tool: "reviewApproval" | "cancelMyLeaveRequest", args: Record<string, unknown>) => (await api.post("/ai/actions/prepare", { conversationId, tool, args }, { skipGlobalError: true })).data,
  feedback: async (messageId: string, rating: "UP" | "DOWN" | "NONE", note?: string) => (await api.post(`/ai/messages/${messageId}/feedback`, { rating, note }, { skipGlobalError: true })).data,
  adminOverview: async () => (await api.get("/ai/admin/overview", { skipGlobalError: true })).data,
  updateSettings: async (body: { enabled?: boolean; monthlyBudget?: number | null }) => (await api.put("/ai/admin/settings", body, { skipGlobalError: true })).data,
  yazhiniStatus: async () => (await api.get("/ai/yazhini/status", { skipGlobalError: true })).data?.data,
  yazhiniCalls: async () => (await api.get("/ai/yazhini/calls", { skipGlobalError: true })).data?.data || [],
  yazhiniEmployees: async () => (await api.get("/ai/yazhini/employees", { skipGlobalError: true })).data?.data || [],
  yazhiniInitiateCall: async (body: { employeeId: string; purpose: string; employeeConsentAcknowledged: boolean; dispatchRequestId: string }) => (await api.post("/ai/yazhini/calls", body, { skipGlobalError: true })).data?.data,
  yazhiniIdentityPending: async () => (await api.get("/ai/yazhini/identity/pending", { skipGlobalError: true })).data?.data || [],
  yazhiniRequestOtp: async (callId: string) => (await api.post(`/ai/yazhini/identity/${encodeURIComponent(callId)}/otp`, {}, { skipGlobalError: true })).data?.data,
  yazhiniVerifyOtp: async (callId: string, otp: string) => (await api.post(`/ai/yazhini/identity/${encodeURIComponent(callId)}/verify`, { otp }, { skipGlobalError: true })).data?.data,
};

export const biometricApi = {
  list: async () => {
    const res = await api.get("/biometric");
    return res.data;
  },
  create: async (payload: { name: string; location?: string }) => {
    const res = await api.post("/biometric", payload);
    return res.data;
  },
  revoke: async (id: string) => {
    const res = await api.delete(`/biometric/${id}`);
    return res.data;
  },
  listCredentials: async () => {
    const res = await api.get("/biometric/credentials");
    return res.data;
  },
  assignCard: async (payload: { employeeId: string; cardUid: string; credentialType?: string; label?: string }) => {
    const res = await api.post("/biometric/credentials", payload);
    return res.data;
  },
  removeCard: async (id: string) => {
    const res = await api.delete(`/biometric/credentials/${id}`);
    return res.data;
  },
  punch: async (payload: { cardUid?: string; credentialType?: string; punchType?: "IN" | "OUT" | "TOGGLE"; timestamp?: string; eventId?: string }, deviceKey: string) => {
    const res = await api.post("/biometric/punch", payload, { headers: { "x-device-key": deviceKey } });
    return res.data;
  },
};

export const payslipTemplatesApi = {
  getPresets: async () => {
    const res = await api.get("/payroll/templates/presets");
    return res.data;
  },
  getTemplate: async () => {
    const res = await api.get("/payroll/templates");
    return res.data;
  },
  saveTemplate: async (payload: any) => {
    const res = await api.post("/payroll/templates", payload);
    return res.data;
  },
  resetPreset: async (presetKey: string) => {
    const res = await api.post("/payroll/templates/reset", { presetKey });
    return res.data;
  },
  uploadAsset: async (formData: FormData) => {
    const res = await api.post("/payroll/templates/upload-asset", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },
  uploadHtmlTemplate: async (formDataOrPayload: FormData | { html: string; name?: string }) => {
    const isFormData = typeof FormData !== "undefined" && formDataOrPayload instanceof FormData;
    const res = await api.post("/payroll/templates/upload-html", formDataOrPayload, {
      headers: isFormData ? { "Content-Type": "multipart/form-data" } : undefined,
    });
    return res.data;
  },
};

export const celebrationTemplatesApi = {
  get: async () => {
    const res = await api.get("/organization/celebration-templates");
    return res.data;
  },
  save: async (templates: unknown) => {
    const res = await api.put("/organization/celebration-templates", templates);
    return res.data;
  },
  uploadBackground: async (kind: string, file: File, orientation: "landscape" | "portrait") => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await api.post(`/organization/celebration-assets/${encodeURIComponent(kind)}`, formData, {
      params: { orientation },
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },
};

export const onboardingApi = {
  listCandidates: async () => {
    const res = await api.get("/onboarding");
    return res.data;
  },
  createJoiner: async (payload: any) => {
    const isFormData = typeof FormData !== "undefined" && payload instanceof FormData;
    const res = await api.post("/onboarding", payload, {
      headers: isFormData ? { "Content-Type": "multipart/form-data" } : undefined,
    });
    return res.data;
  },
  resendInvite: async (id: string) => {
    const res = await api.post(`/onboarding/${id}/resend-invite`);
    return res.data;
  },
  getCandidateDetails: async (id: string) => {
    const res = await api.get(`/onboarding/${id}`);
    return res.data;
  },
  getCandidateDocumentContent: async (candidateId: string, documentId: string) => {
    const res = await api.get(`/onboarding/${candidateId}/documents/${documentId}/content`, {
      responseType: "blob",
      skipTransientRetry: true,
      headers: { "Cache-Control": "no-cache" },
    });
    return res.data as Blob;
  },
  hrVerify: async (id: string, payload: any) => {
    const res = await api.put(`/onboarding/${id}/hr-verify`, payload);
    return res.data;
  },
  adminApproveOffer: async (id: string, payload?: any) => {
    const res = await api.post(`/onboarding/${id}/admin-approve-offer`, payload || {});
    return res.data;
  },
  hrSendOffer: async (id: string, payload?: any) => {
    const res = await api.post(`/onboarding/${id}/hr-send-offer`, payload || {});
    return res.data;
  },
  adminActivate: async (id: string, payload?: any) => {
    const res = await api.post(`/onboarding/${id}/admin-approve`, payload || {});
    return res.data;
  },
  markJoined: async (id: string, payload?: any) => {
    const res = await api.post(`/onboarding/${id}/mark-joined`, payload || {});
    return res.data;
  },
  rescheduleJoining: async (id: string, payload: { joiningDate: string; reason: string }) => {
    const res = await api.post(`/onboarding/${id}/reschedule-joining`, payload);
    return res.data;
  },
  markNoShow: async (id: string, reason?: string) => {
    const res = await api.post(`/onboarding/${id}/no-show`, { reason });
    return res.data;
  },
  getPortalCandidate: async (token: string) => {
    const res = await api.get(`/onboarding/portal/${token}`);
    return res.data;
  },
  getPortalDocumentContent: async (token: string, documentId: string) => {
    const res = await api.get(`/onboarding/portal/${token}/documents/${documentId}/content`, {
      responseType: "blob",
      skipTransientRetry: true,
      headers: { "Cache-Control": "no-cache" },
    });
    return res.data as Blob;
  },
  updatePortalProfile: async (token: string, payload: any) => {
    const res = await api.put(`/onboarding/portal/${token}/profile`, payload);
    return res.data;
  },
  uploadPortalAvatar: async (token: string, file: File) => {
    const formData = new FormData();
    formData.append("avatar", file);
    const res = await api.post(`/onboarding/portal/${token}/avatar`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },
  uploadPortalDocument: async (token: string, formData: FormData) => {
    const res = await api.post(`/onboarding/portal/${token}/documents`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },
  respondOffer: async (
    token: string,
    action: "ACCEPT" | "REJECT",
    signature?: string,
    reason?: string,
  ) => {
    const res = await api.post(`/onboarding/portal/${token}/respond-offer`, {
      action,
      signature,
      reason,
    });
    return res.data;
  },
};

export const employeesApi = {
  list: async (params?: any) => {
    const res = await api.get("/employees", { params });
    return res.data;
  },
  /** Birth month/day (no year) and joining date for the dashboard's People moments card. */
  celebrations: async () => {
    const res = await api.get("/employees/celebrations");
    return res.data;
  },
  exportCsv: async (params?: { status?: string; departmentId?: string; branchId?: string }) => {
    const res = await api.get("/employees/export", { params });
    return res.data;
  },
  getAll: async (params?: any) => {
    const res = await api.get("/employees", { params });
    return res.data;
  },
  getById: async (id: string) => {
    const res = await api.get(`/employees/${id}`);
    return res.data;
  },
  nextCode: async (params?: { role?: string; dateOfJoining?: string }) => {
    const res = await api.get("/employees/next-code", { params });
    return res.data;
  },
  getMe: async () => {
    const res = await api.get("/employees/me");
    return res.data;
  },
  updateMe: async (payload: any) => {
    const res = await api.put("/employees/me", payload);
    return res.data;
  },
  uploadMyAvatar: async (file: File) => {
    const form = new FormData();
    form.append("image", file);
    const res = await api.post("/employees/me/avatar", form);
    return res.data;
  },
  uploadAvatar: async (employeeId: string, file: File) => {
    const form = new FormData();
    form.append("image", file);
    const res = await api.post(`/employees/${employeeId}/avatar`, form);
    return res.data;
  },
  downloadAvatar: async (employeeId: string) => api.get(`/employees/${employeeId}/avatar-file?download=1`, { responseType: "blob" }),
  create: async (payload: any) => {
    const res = await api.post("/employees", payload);
    return res.data;
  },
  update: async (id: string, payload: any) => {
    const res = await api.put(`/employees/${id}`, payload);
    return res.data;
  },
  remove: async (id: string) => {
    const res = await api.delete(`/employees/${id}`);
    return res.data;
  },
  bulkDelete: async (ids: string[]) => {
    const res = await api.post("/employees/bulk-delete", { ids });
    return res.data;
  },
  bulkSetAccess: async (ids: string[], action: "DEACTIVATE" | "ACTIVATE") => {
    const res = await api.post("/employees/bulk-access", { ids, action });
    return res.data;
  },
  invite: async (payload: any) => {
    const res = await api.post("/employees/invite", payload);
    return res.data;
  },
  inviteEmployee: async (payload: any) => {
    const res = await api.post("/employees/invite", payload);
    return res.data;
  },
  limits: async () => {
    const res = await api.get("/admin/billing/limits");
    return res.data;
  },
  updateLimit: async (plan: string, payload: { maxEmployees: number; maxBranches: number; hasGeofence: boolean; hasPayroll: boolean; hasShiftPlanner: boolean; hasApiAccess: boolean }) => {
    const res = await api.put(`/admin/billing/limits/${plan}`, payload);
    return res.data;
  },
  resendInvite: async (id: string) => {
    const res = await api.post(`/employees/${id}/resend-invite`);
    return res.data;
  },
  // Employee Documents
  getDocuments: async (employeeId: string) => {
    const res = await api.get(`/employees/${employeeId}/documents`);
    return res.data;
  },
  getMissingSummary: async (params?: { branchId?: string; limit?: number }) => {
    const res = await api.get("/employees/documents/missing", { params });
    return res.data;
  },
  getSkillKpi: async (params?: { branchId?: string }) => {
    const res = await api.get("/employees/documents/skill-kpi", { params });
    return res.data;
  },
  getPendingDocuments: async (params?: { branchId?: string; search?: string; page?: number; limit?: number }) => {
    const res = await api.get("/employees/documents/pending", { params });
    return res.data;
  },
  getDocumentContent: async (employeeId: string, documentId: string) => {
    const res = await api.get(`/employees/${employeeId}/documents/${documentId}/content`, {
      responseType: "blob",
      skipTransientRetry: true,
      headers: { "Cache-Control": "no-cache" },
    });
    return res.data as Blob;
  },
  uploadDocument: async (employeeId: string, formDataOrPayload: FormData | any) => {
    // Let the browser/Axios add the multipart boundary. Setting this header
    // manually can send a body without the boundary and makes Multer see no file.
    const res = await api.post(`/employees/${employeeId}/documents`, formDataOrPayload);
    return res.data;
  },
  updateDocument: async (employeeId: string, docId: string, formDataOrPayload: FormData | any) => {
    const res = await api.put(`/employees/${employeeId}/documents/${docId}`, formDataOrPayload);
    return res.data;
  },
  deleteDocument: async (employeeId: string, docId: string) => {
    const res = await api.delete(`/employees/${employeeId}/documents/${docId}`);
    return res.data;
  },
  verifyDocument: async (employeeId: string, docId: string, payload: { status: string; rejectionReason?: string }) => {
    const res = await api.post(`/employees/${employeeId}/documents/${docId}/verify`, payload);
    return res.data;
  },
  sendExpiryReminder: async (employeeId: string, docId: string) => {
    const res = await api.post(`/employees/${employeeId}/documents/${docId}/remind-expiry`);
    return res.data;
  },
  bulkImport: async (employees: any[]) => {
    const res = await api.post("/employees/bulk-import", { employees });
    return res.data;
  },
};



export const branchesApi = {
  /** Cached for a minute and shared between screens. Pass `fresh` on a screen that edits the list. */
  list: (options?: { fresh?: boolean }) =>
    cachedFetch("branches:list", async () => (await api.get("/branches")).data, { fresh: options?.fresh }),
  create: async (payload: any) => {
    const res = await api.post("/branches", payload);
    invalidate("branches:");
    return res.data;
  },
  update: async (id: string, payload: any) => {
    const res = await api.put(`/branches/${id}`, payload);
    invalidate("branches:");
    return res.data;
  },
  remove: async (id: string) => {
    const res = await api.delete(`/branches/${id}`);
    invalidate("branches:");
    return res.data;
  },
};

export const departmentsApi = {
  list: (options?: { fresh?: boolean }) =>
    cachedFetch("departments:list", async () => (await api.get("/departments")).data, { fresh: options?.fresh }),
  create: async (payload: any) => {
    const res = await api.post("/departments", payload);
    invalidate("departments:");
    return res.data;
  },
  update: async (id: string, payload: any) => {
    const res = await api.put(`/departments/${id}`, payload);
    invalidate("departments:");
    return res.data;
  },
  remove: async (id: string) => {
    const res = await api.delete(`/departments/${id}`);
    invalidate("departments:");
    return res.data;
  },
};

export const shiftsApi = {
  /** Cached for a minute and shared between screens. Pass `fresh` on a screen that edits the list. */
  list: (options?: { fresh?: boolean }) =>
    cachedFetch("shifts:list", async () => (await api.get("/shifts")).data, { fresh: options?.fresh }),
  getById: async (id: string) => (await api.get(`/shifts/${id}`)).data,
  create: async (payload: any) => {
    const res = await api.post("/shifts", payload);
    invalidate("shifts:");
    return res.data;
  },
  update: async (id: string, payload: any) => {
    const res = await api.put(`/shifts/${id}`, payload);
    invalidate("shifts:");
    return res.data;
  },
  remove: async (id: string) => {
    const res = await api.delete(`/shifts/${id}`);
    invalidate("shifts:");
    return res.data;
  },
  assign: async (id: string, employeeIds: string[], flexibleEmployeeIds: string[] = []) => {
    const res = await api.post(`/shifts/${id}/assign`, { employeeIds, flexibleEmployeeIds });
    invalidate("shifts:");
    return res.data;
  },
  removeEmployee: async (shiftId: string, employeeId: string) => {
    const res = await api.delete(`/shifts/${shiftId}/employees/${employeeId}`);
    invalidate("shifts:");
    return res.data;
  },
};

export const shiftOverridesApi = {
  list: async (params?: { from?: string; to?: string; employeeId?: string }) => {
    const res = await api.get("/shift-overrides", { params });
    return res.data;
  },
  set: async (payload: { employeeId: string; date: string; shiftId: string; reason?: string }) => {
    const res = await api.post("/shift-overrides", payload);
    return res.data;
  },
  remove: async (employeeId: string, date: string) => {
    const res = await api.delete("/shift-overrides", { params: { employeeId, date } });
    return res.data;
  },
};

export async function registerWebDevice() {
  const deviceId = getWebDeviceId();
  if (!deviceId) return;
  try {
    await devicesApi.register({
      deviceId,
      deviceModel: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 80) : "Web",
      osVersion: "web",
    });
  } catch {
    // Admins without an employee profile cannot register a device.
  }
}

export const devicesApi = {
  list: async () => {
    const res = await api.get("/devices");
    return res.data;
  },
  my: async () => {
    const res = await api.get("/devices/my");
    return res.data;
  },
  register: async (payload: { deviceId: string; deviceModel?: string; osVersion?: string }) => {
    const res = await api.post("/devices/register", payload);
    return res.data;
  },
  setTrust: async (id: string, isTrusted: boolean) => {
    const res = await api.put(`/devices/${id}/trust`, { isTrusted });
    return res.data;
  },
  remove: async (id: string) => {
    const res = await api.delete(`/devices/${id}`);
    return res.data;
  },
};

export const auditApi = {
  list: async (params?: { action?: string; entity?: string; employeeId?: string; branchId?: string; deviceId?: string; eventType?: string; riskLevel?: string; reviewStatus?: string; search?: string; from?: string; to?: string; page?: number; limit?: number }) => {
    const res = await api.get("/audit-logs", { params });
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED" | "FALSE_POSITIVE"; note?: string }) => {
    const res = await api.patch(`/audit-logs/${id}/review`, payload);
    return res.data;
  },
};

export const expensesApi = {
  create: async (payload: any) => {
    const isFormData = typeof FormData !== "undefined" && payload instanceof FormData;
    try {
      const res = await api.post("/expenses", payload, {
        headers: isFormData ? { "Content-Type": "multipart/form-data" } : undefined,
      });
      return res.data;
    } catch (error: any) {
      if (error?.response?.status === 413) {
        throw new Error("Receipt is too large. Please upload a file smaller than 10 MB.");
      }
      throw error;
    }
  },
  getMyClaims: async () => {
    const res = await api.get("/expenses/my");
    return res.data;
  },
  getSummary: async () => {
    const res = await api.get("/expenses/summary");
    return res.data;
  },
  getAllClaims: async () => {
    const res = await api.get("/expenses");
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => {
    const res = await api.patch(`/expenses/${id}/review`, payload);
    return res.data;
  },
  deleteClaim: async (id: string) => {
    const res = await api.delete(`/expenses/${id}`);
    return res.data;
  },
};

export const notificationsApi = {
  getAll: async () => {
    const res = await api.get("/notifications");
    return res.data;
  },
    getFcmConfig: async () => {
      const res = await api.get("/notifications/fcm/config");
      return res.data;
    },
    registerFcmToken: async (token: string) => {
      const res = await api.post("/notifications/fcm/token", { token });
      return res.data;
    },
    unregisterFcmToken: async (token: string) => {
      const res = await api.delete("/notifications/fcm/token", { data: { token } });
      return res.data;
    },
  broadcast: async (payload: { title: string; message: string }) => {
    const res = await api.post("/notifications/broadcast", payload);
    return res.data;
  },
  markRead: async (id: string) => {
    const res = await api.put(`/notifications/${id}/read`);
    return res.data;
  },
    remove: async (id: string) => {
      const res = await api.delete(`/notifications/${id}`);
      return res.data;
    },
  markAllRead: async () => {
    const res = await api.put("/notifications/read-all");
    return res.data;
  },
  getCommunicationStatus: async () => {
    const res = await api.get("/notifications/communication-status");
    return res.data;
  },
  testEmail: async (to?: string) => {
    const res = await api.post("/notifications/test-email", { to });
    return res.data;
  },
  testWhatsApp: async (to?: string) => {
    const res = await api.post("/notifications/test-whatsapp", { to });
    return res.data;
  },
  triggerReminders: async (reminderType?: "MORNING" | "EVENING" | "ALL") => {
    const res = await api.post("/notifications/trigger-reminders", { reminderType });
    return res.data;
  },
};

export const holidaysApi = {
  list: async (params?: { year?: number; branchId?: string; type?: string }) => {
    const res = await api.get("/holidays", { params });
    return res.data;
  },
  upcoming: async (params?: { branchId?: string; limit?: number }) => {
    const res = await api.get("/holidays/upcoming", { params });
    return res.data;
  },
  create: async (payload: {
    name: string;
    date: string;
    type?: string;
    branchId?: string | null;
    description?: string;
    isOptional?: boolean;
  }) => {
    const res = await api.post("/holidays", payload);
    return res.data;
  },
  update: async (id: string, payload: any) => {
    const res = await api.put(`/holidays/${id}`, payload);
    return res.data;
  },
  remove: async (id: string) => {
    const res = await api.delete(`/holidays/${id}`);
    return res.data;
  },
  bulk: async (holidays: any[]) => {
    const res = await api.post("/holidays/bulk", { holidays });
    return res.data;
  },
};

export const policyApi = {
  get: async () => {
    const res = await api.get("/policy");
    return res.data;
  },
  update: async (payload: any) => {
    const res = await api.put("/policy", payload);
    return res.data;
  },
  listLateComingLop: async () => {
    const res = await api.get("/policy/late-coming-lop");
    return res.data;
  },
  createLateComingLop: async (payload: any) => {
    const res = await api.post("/policy/late-coming-lop", payload);
    return res.data;
  },
  updateLateComingLop: async (id: string, payload: any) => {
    const res = await api.put(`/policy/late-coming-lop/${id}`, payload);
    return res.data;
  },
  deleteLateComingLop: async (id: string) => {
    const res = await api.delete(`/policy/late-coming-lop/${id}`);
    return res.data;
  },
  listShortHours: async () => (await api.get("/policy/short-hours")).data,
  createShortHours: async (payload: unknown) => (await api.post("/policy/short-hours", payload)).data,
  updateShortHours: async (id: string, payload: unknown) => (await api.put(`/policy/short-hours/${id}`, payload)).data,
  deleteShortHours: async (id: string) => (await api.delete(`/policy/short-hours/${id}`)).data,
};

export const reportsApi = {
  pauseOverrun: async (month: number, year: number) => (await api.get("/reports/pause-overrun", { params: { month, year } })).data,
  getDaily: async (date?: string) => {
    const res = await api.get("/reports/daily", { params: { date } });
    return res.data;
  },
  getMonthly: async (month?: number, year?: number) => {
    const res = await api.get("/reports/monthly", { params: { month, year } });
    return res.data;
  },
  queueDaily: async (date?: string) => (await api.post("/reports/daily/async", { date }, { skipGlobalError: true })).data,
  queueMonthly: async (month: number, year: number) => (await api.post("/reports/monthly/async", { month, year }, { skipGlobalError: true })).data,
};

export const analyticsApi = {
  attendance: async (params?: { from?: string; to?: string }) => (await api.get("/analytics/attendance", { params })).data,
  predictions: async (params?: { from?: string; to?: string }) => (await api.get("/analytics/predictions", { params })).data,
};

export const compOffApi = {
  getBalance: async () => {
    const res = await api.get("/compoff/balance");
    return res.data;
  },
  redeem: async (payload: { requestedDate: string; days: number; reason?: string }) => {
    const res = await api.post("/compoff/redeem", payload);
    return res.data;
  },
  getHistory: async () => {
    const res = await api.get("/compoff/history");
    return res.data;
  },
  getPending: async () => {
    const res = await api.get("/compoff/pending");
    return res.data;
  },
  getAll: async () => {
    const res = await api.get("/compoff/all");
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => {
    const res = await api.post(`/compoff/${id}/review`, payload);
    return res.data;
  },
};

export const overtimeApi = {
  start: async (reason?: string) => {
    const res = await api.post("/overtime/start", { reason });
    return res.data;
  },
  end: async (id: string, reason?: string) => {
    const res = await api.patch(`/overtime/${id}/end`, { reason });
    return res.data;
  },
  request: async (payload: { attendanceId?: string; date?: string; requestedMinutes?: number; hours?: number; startTime?: string; endTime?: string; reason: string }) => {
    const res = await api.post("/overtime/request", payload);
    return res.data;
  },
  getPending: async () => {
    const res = await api.get("/overtime/pending");
    return res.data;
  },
  getAll: async (params: { status?: "PENDING" | "APPROVED" | "REJECTED" | "ALL"; employeeId?: string; limit?: number; page?: number } = {}) => {
    const res = await api.get("/overtime", { params: { status: "ALL", limit: 500, ...params } });
    return res.data;
  },
  getMy: async () => {
    const res = await api.get("/overtime/my");
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; approvedMinutes?: number; reviewNote?: string }) => {
    const res = await api.patch(`/overtime/${id}/review`, payload);
    return res.data;
  },
  correctApproved: async (id: string, payload: { approvedMinutes: number; reviewNote: string }) => {
    const res = await api.patch(`/overtime/${id}/correct`, payload);
    return res.data;
  },
  cancel: async (id: string, reason?: string) => {
    const res = await api.patch(`/overtime/${id}/cancel`, { reason });
    return res.data;
  },
  adjust: async (payload: { employeeId: string; minutes: number; date: string; reason: string }) => {
    const res = await api.post("/overtime/adjustments", payload);
    return res.data;
  },
  updateAdjustment: async (id: string, payload: { minutes: number; reason: string }) => {
    const res = await api.patch(`/overtime/adjustments/${id}`, payload);
    return res.data;
  },
};

export const overtimeAllocationApi = {
  getMine: async (month?: number, year?: number) => {
    const res = await api.get("/overtime-allocations/my", { params: { month, year } });
    return res.data;
  },
  submit: async (payload: { month: number; year: number; permissionMinutes: number; leaveMinutes: number; compOffMinutes: number; employeeNote?: string }) => {
    const res = await api.post("/overtime-allocations", payload);
    return res.data;
  },
  getAll: async (params: { month?: number; year?: number; status?: string } = {}) => {
    const res = await api.get("/overtime-allocations", { params });
    return res.data;
  },
  review: async (id: string, payload: { status: "APPROVED" | "REJECTED"; reviewNote?: string }) => {
    const res = await api.patch(`/overtime-allocations/${id}/review`, payload);
    return res.data;
  },
};

export type OffboardingEditDetailsPayload = {
  reason?: string;
  employeeComments?: string;
  noticePeriodDays?: number;
  resignationDate?: string;
  preferredLastWorkingDate?: string | null;
  approvedLastWorkingDate?: string;
  isNoticeWaived?: boolean;
};

export const offboardingApi = {
  list: async (params?: any) => {
    const res = await api.get("/offboarding", { params });
    return res.data;
  },
  getById: async (id: string) => {
    const res = await api.get(`/offboarding/${id}`);
    return res.data;
  },
  noticeSummary: async () => {
    const res = await api.get("/offboarding/notice-summary");
    return res.data;
  },
  withdraw: async (id: string) => {
    const res = await api.post(`/offboarding/${id}/withdraw`);
    return res.data;
  },
  getMyExit: async () => {
    const res = await api.get("/offboarding/my-exit");
    return res.data;
  },
  initiate: async (payload: any) => {
    const res = await api.post("/offboarding/initiate", payload);
    return res.data;
  },
  review: async (id: string, payload: any) => {
    const res = await api.post(`/offboarding/${id}/review`, payload);
    return res.data;
  },
  updateDetails: async (id: string, payload: OffboardingEditDetailsPayload) => {
    const res = await api.put(`/offboarding/${id}/details`, payload);
    return res.data;
  },
  updateClearance: async (id: string, clearanceId: string, payload: any) => {
    const res = await api.put(`/offboarding/${id}/clearances/${clearanceId}`, payload);
    return res.data;
  },
  saveInterview: async (id: string, payload: any) => {
    const res = await api.post(`/offboarding/${id}/interview`, payload);
    return res.data;
  },
  calculateSettlement: async (id: string, payload?: any) => {
    const res = await api.post(`/offboarding/${id}/calculate-settlement`, payload || {});
    return res.data;
  },
  completeExit: async (id: string, payload: any) => {
    const res = await api.post(`/offboarding/${id}/complete-exit`, payload);
    return res.data;
  },
  rehire: async (id: string, payload: { email?: string; designation?: string; expectedJoinDate: string; proposedGrossMonthly: number }) => {
    const res = await api.post(`/offboarding/${id}/rehire`, payload);
    return res.data;
  },
  rehires: async () => {
    const res = await api.get("/offboarding/rehires");
    return res.data;
  },
  getDocument: async (id: string, docType: string) => {
    const res = await api.get(`/offboarding/${id}/documents/${docType}`);
    return res.data;
  },
};

export const assetsApi = {
  getCategories: async () => (await api.get("/assets/categories")).data,
  submitSelf: async (data: Record<string, unknown>) => (await api.post("/assets/self", data)).data,
  getMySubmissions: async () => (await api.get("/assets/my-submissions")).data,
  resubmit: async (id: string, data: Record<string, unknown>) => (await api.post(`/assets/my-submissions/${id}/resubmit`, data)).data,
  createCategory: async (data: Record<string, unknown>) => (await api.post("/assets/categories", data)).data,
  updateCategory: async (id: string, data: Record<string, unknown>) => (await api.put(`/assets/categories/${id}`, data)).data,
  getApprovals: async () => (await api.get("/assets/approvals")).data,
  decideApproval: async (id: string, data: { action: string; comment?: string }) => (await api.post(`/assets/approvals/${id}/decision`, data)).data,
  getSettings: async () => (await api.get("/assets/settings")).data,
  saveSettings: async (data: Record<string, unknown>) => (await api.put("/assets/settings", data)).data,
  getAll: async (params?: {
    category?: string;
    status?: string;
    condition?: string;
    assignedToId?: string;
    search?: string;
    branchId?: string;
    departmentId?: string;
    page?: number;
    limit?: number;
  }) => {
    const res = await api.get("/assets", { params });
    return res.data;
  },
  getById: async (id: string) => {
    const res = await api.get(`/assets/${id}`);
    return res.data;
  },
  create: async (data: any) => {
    const res = await api.post("/assets", data);
    return res.data;
  },
  bulkCreate: async (assets: any[]) => {
    const res = await api.post("/assets/bulk", { assets });
    return res.data;
  },
  update: async (id: string, data: any) => {
    const res = await api.put(`/assets/${id}`, data);
    return res.data;
  },
  delete: async (id: string) => {
    const res = await api.delete(`/assets/${id}`);
    return res.data;
  },
  assign: async (
    id: string,
    data: { employeeId: string; conditionOnAssign?: string; remarks?: string }
  ) => {
    const res = await api.post(`/assets/${id}/assign`, data);
    return res.data;
  },
  return: async (
    id: string,
    data: { conditionOnReturn?: string; recoveryCharge?: number; remarks?: string }
  ) => {
    const res = await api.post(`/assets/${id}/return`, data);
    return res.data;
  },
  transfer: async (
    id: string,
    data: { toEmployeeId: string; condition?: string; remarks?: string }
  ) => {
    const res = await api.post(`/assets/${id}/transfer`, data);
    return res.data;
  },
  logMaintenance: async (
    id: string,
    data: { issueDescription: string; vendorName?: string; cost?: number; startDate?: string; notes?: string }
  ) => {
    const res = await api.post(`/assets/${id}/maintenance`, data);
    return res.data;
  },
  completeMaintenance: async (
    id: string,
    maintenanceId: string,
    data: { completedDate?: string; cost?: number; newCondition?: string; status?: string; notes?: string }
  ) => {
    const res = await api.put(`/assets/${id}/maintenance/${maintenanceId}/complete`, data);
    return res.data;
  },
  getMyAssets: async () => {
    const res = await api.get("/assets/my-assets");
    return res.data;
  },
  getEmployeeAssets: async (employeeId: string) => {
    const res = await api.get(`/assets/employee/${employeeId}`);
    return res.data;
  },
};

/** Company structure chart: everyone can read it, admins/HR/managers draw it. */
export const orgChartApi = {
  list: async () => (await api.get("/org-chart")).data,
  create: async (payload: any) => (await api.post("/org-chart", payload)).data,
  update: async (id: string, payload: any) => (await api.put(`/org-chart/${id}`, payload)).data,
  remove: async (id: string) => (await api.delete(`/org-chart/${id}`)).data,
  updateMember: async (memberId: string, payload: { label: string | null }) => (await api.patch(`/org-chart/members/${memberId}`, payload)).data,
  autoArrange: async () => (await api.post("/org-chart/auto-arrange")).data,
  history: async (params?: { nodeId?: string; employeeId?: string; limit?: number }) => (await api.get("/org-chart/history", { params })).data,
  transfer: async (payload: { fromEmployeeId: string; toEmployeeId: string; mode: "ACTING" | "PERMANENT"; reason?: string }) => (await api.post("/org-chart/transfer", payload)).data,
};

"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
  useCallback,
  useRef,
} from "react";
import { AttendanceTodayStatus } from "@/types";
import { attendanceApi, getWebDeviceId } from "@/lib/api";
import {
  enqueuePunch,
  getAllPendingPunches,
  removePunches,
  getPendingCount,
  OfflinePunch,
} from "@/lib/offlineQueue";
import { useAuth } from "./AuthContext";
import { calculateDistanceMeters } from "@/lib/utils";
import { reverseGeocodeLabel } from "@/lib/reverseGeocode";
import { toast } from "sonner";
import { confetti } from "@/lib/confetti";

interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

type SyncStatus = "idle" | "syncing" | "synced" | "error";

export interface PunchOptions {
  workMode?: "OFFICE" | "SHOOT" | "WORK_FROM_HOME" | "CLIENT_VISIT" | "TRAVEL";
  note?: string;
  locationLabel?: string;
}

interface AttendanceContextType {
  todayStatus: AttendanceTodayStatus | null;
  isLoading: boolean;
  isActionLoading: boolean;
  currentLocation: GeoCoordinates | null;
  locationLabel: string | null;
  locationError: string | null;
   locationStatus: "locating" | "ready" | "denied" | "error";
   currentPlace: string | null;
   retryLocation: () => Promise<boolean>;
  distanceToBranch: number | null;
  isWithinGeofence: boolean;
   isOnline: boolean;
  pendingPunchCount: number;
  syncStatus: SyncStatus;
  lastSyncedAt: Date | null;
   checkIn: (options?: PunchOptions) => Promise<boolean>;
  checkOut: (options?: PunchOptions) => Promise<boolean>;
  startBreak: () => Promise<boolean>;
  endBreak: () => Promise<boolean>;
  startLunch: () => Promise<boolean>;
  endLunch: () => Promise<boolean>;
  startShiftPause: () => Promise<boolean>;
  /** Ends whichever of break, lunch or shift pause is running. */
  endActivePause: () => Promise<boolean>;
  wfhCheckIn: (note?: string) => Promise<boolean>;
  triggerSync: () => Promise<void>;
  refreshStatus: (background?: boolean) => Promise<void>;
}

const AttendanceContext = createContext<AttendanceContextType | undefined>(undefined);

export const AttendanceProvider = ({ children }: { children: ReactNode }) => {
  const { user, token, role } = useAuth();
  const attendanceEnabled = role !== "DEVELOPER";
  const [todayStatus, setTodayStatus] = useState<AttendanceTodayStatus | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isActionLoading, setIsActionLoading] = useState<boolean>(false);
  const [currentLocation, setCurrentLocation] = useState<GeoCoordinates | null>(null);
  const [locationLabel, setLocationLabel] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const [currentPlace, setCurrentPlace] = useState<string | null>(null);
  const lastAttendanceMutationAt = useRef(0);
  const placedAtRef = useRef<{ lat: number; lng: number } | null>(null);

   const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [pendingPunchCount, setPendingPunchCount] = useState<number>(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const isSyncingRef = useRef(false);
  const fetchTodayStatusRef = useRef<(() => Promise<void>) | null>(null);

   const refreshPendingCount = useCallback(async () => {
    const count = await getPendingCount(user?.id);
    setPendingPunchCount(count);
  }, [user?.id]);

   const triggerSync = useCallback(async () => {
    if (!attendanceEnabled || isSyncingRef.current || !token || !user?.id) return;
    isSyncingRef.current = true;
    setSyncStatus("syncing");

    try {
      const pending = await getAllPendingPunches(user.id);
      if (pending.length === 0) {
        setSyncStatus("idle");
        isSyncingRef.current = false;
        return;
      }

      toast.loading(`Syncing ${pending.length} offline punch${pending.length > 1 ? "es" : ""}...`, {
        id: "offline-sync",
      });

      const result = await attendanceApi.syncOffline(pending);

       const clearedIds = (result.results || [])
        .filter((r: any) => r.status === "SYNCED" || r.status === "SKIPPED")
        .map((r: any) => r.localId);

      if (clearedIds.length > 0) {
        await removePunches(clearedIds);
      }

      await refreshPendingCount();
      await fetchTodayStatusRef.current?.();

      setSyncStatus("synced");
      setLastSyncedAt(new Date());
      toast.dismiss("offline-sync");

      if (result.synced > 0) {
        toast.success(
          `✅ ${result.synced} punch${result.synced > 1 ? "es" : ""} synced to server.${result.failed > 0 ? ` (${result.failed} failed)` : ""}`
        );
      } else if (result.skipped > 0 && result.synced === 0) {
        toast.info("All offline punches were already recorded.");
      }
    } catch (err: any) {
      setSyncStatus("error");
      toast.dismiss("offline-sync");
      toast.error("Sync failed. Will retry when connection is stable.");
      console.error("Offline sync error:", err);
    } finally {
      isSyncingRef.current = false;
      // Reset to idle after 5 seconds so badge clears
      setTimeout(() => setSyncStatus((prev) => (prev === "synced" ? "idle" : prev)), 5000);
    }
  }, [attendanceEnabled, token, user?.id, refreshPendingCount]);

  // ── Online / offline event listeners ────────────────────────────────────────
  useEffect(() => {
    if (!attendanceEnabled) return;
    const onOnline = () => {
      setIsOnline(true);
      toast.info("Connection restored. Syncing offline punches...", { duration: 2500 });
      // Small delay to ensure network is stable before syncing
      setTimeout(() => triggerSync(), 1500);
    };

    const onOffline = () => {
      setIsOnline(false);
      toast.warning("📴 You are offline. Punches will be saved locally and synced automatically.", {
        duration: 4000,
      });
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [attendanceEnabled, triggerSync]);
 
  const userRef = useRef(user);
  const policyRef = useRef(todayStatus?.locationPolicy);
  useEffect(() => {
    userRef.current = user;
    policyRef.current = todayStatus?.locationPolicy;
  });

  const applyCoords = useCallback(async (coords: GeoCoordinates) => {
    setCurrentLocation(coords);
    setLocationError(null);
    setLocationDenied(false);
 
    const last = placedAtRef.current;
    const moved = !last || calculateDistanceMeters(coords.latitude, coords.longitude, last.lat, last.lng) > 100;
    if (moved) {
      placedAtRef.current = { lat: coords.latitude, lng: coords.longitude };
      void reverseGeocodeLabel(coords.latitude, coords.longitude).then((place) => {
        if (place) setCurrentPlace(place);
      });
    }
    return userRef.current?.employee?.branch?.name || null;
  }, []);

  const requestBrowserLocation = useCallback(async (fresh = false): Promise<GeoCoordinates | null> => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setLocationError("This browser cannot read your location. Use your phone or another browser to punch.");
      return null;
    }

    const readPosition = (options: PositionOptions) => new Promise<GeoCoordinates>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }),
        reject,
        options,
      );
    });
    const describeError = (error: GeolocationPositionError) => {
      setLocationDenied(error.code === error.PERMISSION_DENIED);
      setLocationError(
        error.code === error.PERMISSION_DENIED
          ? "Location is turned off for this site. Allow location for this site in your browser settings."
          : error.code === error.TIMEOUT
            ? "GPS is taking too long. Keep location on, move near a window, and try again."
            : "We couldn't find your location right now. Check that location services are on.",
      );
    };

    let quickCoords: GeoCoordinates | null = null;
    try {
      // A recent network/Wi-Fi fix is normally available in under a second.
      quickCoords = await readPosition({ enableHighAccuracy: false, timeout: 3500, maximumAge: fresh ? 10000 : 30000 });
      if (Number(quickCoords.accuracy || 0) <= 100) {
        await applyCoords(quickCoords);
        return quickCoords;
      }
    } catch (error: any) {
      if (error?.code === error?.PERMISSION_DENIED) {
        describeError(error);
        return null;
      }
    }

    try {
      // Upgrade only when the quick fix is missing or too coarse for a safe geofence decision.
      const preciseCoords = await readPosition({ enableHighAccuracy: true, timeout: fresh ? 10000 : 8000, maximumAge: 0 });
      await applyCoords(preciseCoords);
      return preciseCoords;
    } catch (error: any) {
      describeError(error);
      // Keep a coarse fix available so the server can return LOCATION_IMPRECISE
      // with an actionable message instead of losing the location entirely.
      if (quickCoords) {
        await applyCoords(quickCoords);
        return quickCoords;
      }
      return null;
    }
  }, [applyCoords]);

  const updateLocation = useCallback(() => {
    void requestBrowserLocation();
  }, [requestBrowserLocation]);

  const retryLocation = useCallback(async () => {
    const coords = await requestBrowserLocation(true);
    return Boolean(coords);
  }, [requestBrowserLocation]);

  // When the person turns GPS on in the browser, pick it up straight away instead of at the next refresh.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return;
    let status: PermissionStatus | null = null;
    const onChange = () => {
      if (status?.state === "granted") void requestBrowserLocation(true);
    };
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((result) => {
        status = result;
        result.addEventListener("change", onChange);
      })
      .catch(() => {});
    return () => status?.removeEventListener("change", onChange);
  }, [requestBrowserLocation]);
 
  const { distanceToBranch, isWithinGeofence } = useMemo(() => {
    if (!currentLocation) return { distanceToBranch: null as number | null, isWithinGeofence: false };
    const branch: any = todayStatus?.branch || user?.employee?.branch;
    if (
      !branch ||
      branch.latitude == null ||
      branch.longitude == null ||
      !Number.isFinite(Number(branch.latitude)) ||
      !Number.isFinite(Number(branch.longitude))
    ) return { distanceToBranch: null as number | null, isWithinGeofence: true };
    const branchLat = typeof branch.latitude === "string" ? parseFloat(branch.latitude) : branch.latitude;
    const branchLng = typeof branch.longitude === "string" ? parseFloat(branch.longitude) : branch.longitude;
    const distance = calculateDistanceMeters(currentLocation.latitude, currentLocation.longitude, branchLat, branchLng);
    const radius = Number(branch.radiusMeters || todayStatus?.locationPolicy?.radiusMeters || 200);
    // GPS accuracy tolerance capped at 50m to avoid coarse IP positioning (e.g. 200km accuracy) falsely passing geofence
    const accuracy = Number(currentLocation.accuracy || 0);
    const accuracyBuffer = accuracy > 0 && accuracy <= 100 ? Math.min(accuracy, 50) : 0;
    return { distanceToBranch: distance, isWithinGeofence: distance <= radius + accuracyBuffer };
  }, [currentLocation, todayStatus?.branch, todayStatus?.locationPolicy?.radiusMeters, user?.employee?.branch]);

  const locationStatus: "locating" | "ready" | "denied" | "error" = currentLocation
    ? "ready"
    : locationDenied
      ? "denied"
      : locationError
        ? "error"
        : "locating";

  const fetchTodayStatus = useCallback(async (background = false) => {
    if (!attendanceEnabled || !token || !isOnline) return;
    const requestStartedAt = Date.now();
    if (!background) setIsLoading(true);
    try {
      const res = await attendanceApi.getTodayStatus();
      const raw = res?.data || res;
      // A refresh that started before a punch/break/lunch mutation may return
      // the old row. Never let that stale response undo the instant UI state.
      if (raw && requestStartedAt >= lastAttendanceMutationAt.current) {
        const hasCheckedIn = Boolean(
          raw.hasCheckedIn ||
          raw.clockedIn ||
          raw.attendance?.checkIn
        );
        const hasCheckedOut = Boolean(
          raw.hasCheckedOut ||
          raw.attendance?.checkOut
        );
        const isOnBreak = Boolean(raw.isOnBreak);
        const isWorkFromHome = Boolean(
          raw.isWorkFromHome ||
          raw.attendance?.status === "WORK_FROM_HOME" ||
          raw.attendance?.wfhNote?.toLowerCase().includes("home")
        );

        const checkInTime = raw.attendance?.checkIn ? new Date(raw.attendance.checkIn).getTime() : null;
        const totalPauseMinutes = raw.totalPauseMinutes || ((raw.attendance?.breakMinutes || 0) + (raw.attendance?.lunchMinutes || 0) + (raw.attendance?.pausedMinutes || 0));
        const workedMinutesToday = hasCheckedOut
          ? (raw.attendance?.workingMinutes || 0)
          : (checkInTime ? Math.max(0, Math.round((Date.now() - checkInTime) / 60000 - totalPauseMinutes)) : 0);

        setTodayStatus({
          hasCheckedIn,
          hasCheckedOut,
          punchingClosed: Boolean(raw.punchingClosed),
          punchingClosedReason: raw.punchingClosedReason || null,
          halfDayLeaveActive: Boolean(raw.halfDayLeaveActive),
          isOnBreak,
          activePauseType: raw.activePauseType || null,
          activePauseStartedAt: raw.activePauseStartedAt || null,
          isWorkFromHome,
          attendance: raw.attendance,
          approvedShoot: raw.approvedShoot || null,
          totalBreakMinutes: raw.totalBreakMinutes || raw.attendance?.breakMinutes || 0,
          totalLunchMinutes: raw.totalLunchMinutes || raw.attendance?.lunchMinutes || 0,
          totalPauseMinutes,
          workedMinutesToday,
          shift: raw.employee?.shift || raw.shift,
          branch: raw.employee?.branch || null,
          department: raw.employee?.department || null,
          dayOff: raw.dayOff || null,
          // Flex mode may come from the employee or the assigned shift.
          flexiblePunching: Boolean(raw.employee?.flexiblePunching || raw.employee?.shift?.flexiblePunching),
          locationPolicy: raw.locationPolicy,
        });
        if (raw.attendance?.checkInLocation && !/^ward\s+\d+/i.test(raw.attendance.checkInLocation)) {
          setLocationLabel(raw.attendance.checkInLocation);
        } else if (user?.employee?.branch?.name) {
          setLocationLabel(user.employee.branch.name);
        }
      }
    } catch (err: any) {
      console.warn("Could not fetch today status:", err.message);
    } finally {
      if (!background) setIsLoading(false);
    }
  }, [attendanceEnabled, token, isOnline, user?.employee?.branch?.name]);

  useEffect(() => {
    fetchTodayStatusRef.current = fetchTodayStatus;
  }, [fetchTodayStatus]);

  useEffect(() => {
    if (attendanceEnabled && token) {
      fetchTodayStatus();
      refreshPendingCount();
      updateLocation();
      const interval = setInterval(updateLocation, 30000);
      const statusInterval = setInterval(() => void fetchTodayStatus(), 30000);
      return () => {
        clearInterval(interval);
        clearInterval(statusInterval);
      };
    }
  }, [attendanceEnabled, token, fetchTodayStatus, updateLocation, refreshPendingCount]);

  const triggerCelebration = () => {
    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.7 },
        colors: ["#4f46e5", "#38bdf8", "#10b981", "#f59e0b"],
      });
    } catch {
      // ignore
    }
  };

  // ── Generic punch handler — online: call API / offline: save to IndexedDB ───
  const handlePunch = useCallback(
    async (
      type: OfflinePunch["type"],
      apiCall: () => Promise<any>,
      successMessage: string,
      coords?: GeoCoordinates,
      metadata?: Pick<OfflinePunch, "workMode" | "note" | "wfhNote" | "deviceId" | "locationLabel">
    ): Promise<boolean> => {
      if (!attendanceEnabled) return false;
      setIsActionLoading(true);
      const punchTimestamp = new Date().toISOString();

      // Reflect a queued punch on screen straight away so the employee does not tap again.
      const markPunchedLocally = () => {
        if (type === "CHECK_IN") {
          setTodayStatus((prev: any) => ({
            ...(prev || {}),
            hasCheckedIn: true,
            hasCheckedOut: false,
            checkInTime: punchTimestamp,
            attendance: {
              ...(prev?.attendance || {}),
              checkIn: prev?.attendance?.checkIn || punchTimestamp,
              checkOut: null,
            },
            isOfflinePunch: true,
          }));
        } else if (type === "CHECK_OUT") {
          setTodayStatus((prev: any) => ({
            ...(prev || {}),
            hasCheckedOut: true,
            checkOutTime: punchTimestamp,
            attendance: {
              ...(prev?.attendance || {}),
              checkOut: prev?.attendance?.checkOut || punchTimestamp,
            },
            isOfflinePunch: true,
          }));
        } else if (type === "BREAK_START") {
          setTodayStatus((prev: any) => ({ ...(prev || {}), isOnBreak: true, activePauseType: "BREAK", activePauseStartedAt: punchTimestamp }));
        } else if (type === "PAUSE_START") {
          setTodayStatus((prev: any) => ({ ...(prev || {}), isOnBreak: true, activePauseType: "PAUSE", activePauseStartedAt: punchTimestamp }));
        } else if (type === "BREAK_END" || type === "LUNCH_END" || type === "PAUSE_END") {
          setTodayStatus((prev: any) => ({ ...(prev || {}), isOnBreak: false, activePauseType: null, activePauseStartedAt: null }));
        } else if (type === "LUNCH_START") {
          setTodayStatus((prev: any) => ({ ...(prev || {}), isOnBreak: true, activePauseType: "LUNCH", activePauseStartedAt: punchTimestamp }));
        }
      };

      try {
        if (!isOnline) {
          // OFFLINE — save to IndexedDB
          await enqueuePunch({
            ownerId: user?.id || "",
            type,
            timestamp: punchTimestamp,
            latitude: coords?.latitude,
            longitude: coords?.longitude,
            accuracy: coords?.accuracy,
            ...metadata,
          });
          await refreshPendingCount();
          toast.success(`📴 ${successMessage} (saved offline — will sync when online)`, {
            duration: 4000,
          });
          markPunchedLocally();
          return true;
        }

        // ONLINE — call API normally
        const res = await apiCall();
        if (res?.success) {
          const confirmMsg = res.message ? `✅ ${res.message}` : successMessage;
          toast.success(confirmMsg, {
            duration: 5000,
            description:
              type === "CHECK_IN"
                ? "Attendance recorded. Your shift is now active."
                : "Shift completed. Working hours safely logged to timesheet.",
          });
          triggerCelebration();
          // Update the controls immediately. The follow-up status request is
          // useful for reconciling server-side fields, but it must not keep a
          // punch/break/lunch button disabled while it waits on the database.
          markPunchedLocally();
          lastAttendanceMutationAt.current = Date.now();
          void fetchTodayStatus(true);
          return true;
        }
        toast.error(res?.message || `${type} failed`);
        return false;
      } catch (err: any) {
        // Network error while "online" — save offline as fallback
        if (!navigator.onLine || err.code === "ERR_NETWORK" || err.message?.includes("Network")) {
          await enqueuePunch({
            ownerId: user?.id || "",
            type,
            timestamp: punchTimestamp,
            latitude: coords?.latitude,
            longitude: coords?.longitude,
            accuracy: coords?.accuracy,
            ...metadata,
          });
          await refreshPendingCount();
          markPunchedLocally();
          toast.warning(`📴 Network offline — ${successMessage} saved locally.`, { duration: 5000 });
          return true;
        }
        const data = err.response?.data;
        const locationTitle: Record<string, string> = {
          LOCATION_REQUIRED: "Turn on location (GPS) to punch",
          LOCATION_IMPRECISE: "Your location isn't precise enough",
          OUTSIDE_OFFICE: "You're outside the office area",
          APPROVED_LEAVE_BLOCKED: "Punch-in is disabled while you are on approved leave",
        };
        if (data?.code && locationTitle[data.code]) {
          toast.error(locationTitle[data.code], { description: data.message, duration: 9000 });
        } else {
          toast.error(data?.message || err.message || `${type} failed`);
        }
        return false;
      } finally {
        setIsActionLoading(false);
      }
    },
    [attendanceEnabled, isOnline, fetchTodayStatus, refreshPendingCount, user?.id]
  );

  // ── Individual punch actions ─────────────────────────────────────────────────

  /**
   * A punch needs a GPS reading taken right now. If there is none, tell the employee how to turn GPS on,
   * and send nothing: the server would refuse it, and an offline copy would never be accepted.
   */
  const captureLocationForPunch = useCallback(
    async (action: "in" | "out"): Promise<GeoCoordinates | null> => {
      // GPS can take several seconds on a cold fix. Show the same busy state
      // during that wait so the user cannot submit duplicate punch attempts.
      setIsActionLoading(true);
      const coords = await requestBrowserLocation(true);
      if (coords) return coords;
      setIsActionLoading(false);
      toast.error(`Turn on GPS to punch ${action}`, {
        id: "gps-required",
        duration: 12000,
        description: "We save where you punched. Allow location for this site in your browser (the lock icon beside the address), switch on GPS, then try again.",
        action: { label: "Try again", onClick: () => void requestBrowserLocation(true) },
      });
      return null;
    },
    [requestBrowserLocation],
  );

  const checkIn = useCallback(
    async (options?: PunchOptions): Promise<boolean> => {
      const coords = await captureLocationForPunch("in");
      if (!coords) return false;
      const resolvedLabel = options?.locationLabel || options?.note?.trim() || currentPlace || undefined;
      const modeLabel =
        options?.workMode === "SHOOT"
          ? "On-Site Shoot"
          : options?.workMode === "WORK_FROM_HOME"
          ? "Work From Home"
          : options?.workMode === "CLIENT_VISIT"
          ? "Client Visit"
          : options?.workMode === "TRAVEL"
          ? "Travel / Field"
          : "Office HQ";

      return handlePunch(
        "CHECK_IN",
        () => attendanceApi.checkIn({ ...(coords || {}), ...options, locationLabel: resolvedLabel }),
        resolvedLabel
          ? `Punch-in confirmed from ${resolvedLabel}.`
          : `Punch-in Confirmed! Started shift in ${modeLabel} mode.`,
        coords,
        {
          workMode: options?.workMode,
          note: options?.note,
          deviceId: getWebDeviceId() || undefined,
          locationLabel: resolvedLabel,
        }
      );
    },
    [captureLocationForPunch, currentPlace, handlePunch]
  );

  const checkOut = useCallback(
    async (options?: PunchOptions): Promise<boolean> => {
      const coords = await captureLocationForPunch("out");
      if (!coords) return false;
      const resolvedLabel = options?.locationLabel || options?.note?.trim() || currentPlace || undefined;
      return handlePunch(
        "CHECK_OUT",
        () => attendanceApi.checkOut({ ...(coords || {}), ...options, locationLabel: resolvedLabel }),
        resolvedLabel ? `Punch-out confirmed from ${resolvedLabel}.` : "Punch-out Confirmed! Shift concluded successfully.",
        coords,
        {
          workMode: options?.workMode,
          note: options?.note,
          deviceId: getWebDeviceId() || undefined,
          locationLabel: resolvedLabel,
        }
      );
    },
    [captureLocationForPunch, currentPlace, handlePunch]
  );

  const startBreak = useCallback(async (): Promise<boolean> => {
    const coords = currentLocation
      ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude, accuracy: currentLocation.accuracy }
      : undefined;
    return handlePunch(
      "BREAK_START",
      () => attendanceApi.startBreak(coords),
      "Break started!",
      coords
        ? { latitude: coords.latitude, longitude: coords.longitude }
        : undefined
    );
  }, [currentLocation, handlePunch]);

  const endBreak = useCallback(async (): Promise<boolean> => {
    const coords = currentLocation
      ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude, accuracy: currentLocation.accuracy }
      : undefined;
    return handlePunch(
      "BREAK_END",
      () => attendanceApi.endBreak(coords),
      "Break ended!",
      coords
        ? { latitude: coords.latitude, longitude: coords.longitude }
        : undefined
    );
  }, [currentLocation, handlePunch]);

  const startShiftPause = useCallback(async (): Promise<boolean> => {
    const coords = currentLocation ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude, accuracy: currentLocation.accuracy } : undefined;
    return handlePunch("PAUSE_START", () => attendanceApi.startShiftPause(coords), "Shift paused", coords);
  }, [currentLocation, handlePunch]);

  const endShiftPause = useCallback(async (): Promise<boolean> => {
    const coords = currentLocation ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude, accuracy: currentLocation.accuracy } : undefined;
    return handlePunch("PAUSE_END", () => attendanceApi.endShiftPause(coords), "Shift resumed", coords);
  }, [currentLocation, handlePunch]);

  const startLunch = useCallback(async (): Promise<boolean> => {
    const coords = currentLocation ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude, accuracy: currentLocation.accuracy } : undefined;
    return handlePunch("LUNCH_START", () => attendanceApi.startLunch(coords), "Lunch started!", coords);
  }, [currentLocation, handlePunch]);

  const endLunch = useCallback(async (): Promise<boolean> => {
    const coords = currentLocation ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude, accuracy: currentLocation.accuracy } : undefined;
    return handlePunch("LUNCH_END", () => attendanceApi.endLunch(coords), "Lunch ended!", coords);
  }, [currentLocation, handlePunch]);

  const activePauseType = todayStatus?.activePauseType;
  const endActivePause = useCallback(
    () => (activePauseType === "PAUSE" ? endShiftPause() : activePauseType === "LUNCH" ? endLunch() : endBreak()),
    [activePauseType, endShiftPause, endLunch, endBreak],
  );

  const wfhCheckIn = useCallback(async (note?: string): Promise<boolean> => {
    setIsActionLoading(true);
    const punchTimestamp = new Date().toISOString();
    try {
      if (!isOnline) {
        await enqueuePunch({ ownerId: user?.id || "", type: "WFH_CHECK_IN", timestamp: punchTimestamp, wfhNote: note, deviceId: getWebDeviceId() || undefined });
        await refreshPendingCount();
        setTodayStatus((prev: any) => ({
          ...(prev || {}),
          hasCheckedIn: true,
          isWorkFromHome: true,
          isOfflinePunch: true,
        }));
        toast.success("📴 WFH Punch-in saved offline — will sync automatically.", { duration: 4000 });
        return true;
      }
      const res = await attendanceApi.wfhCheckIn(note);
      if (res?.success) {
        toast.success("Remote WFH Punch-in successful!");
        triggerCelebration();
        setTodayStatus((prev: any) => ({
          ...(prev || {}),
          hasCheckedIn: true,
          hasCheckedOut: false,
          isWorkFromHome: true,
          attendance: {
            ...(prev?.attendance || {}),
            checkIn: prev?.attendance?.checkIn || punchTimestamp,
            checkOut: null,
            status: "WORK_FROM_HOME",
          },
        }));
        lastAttendanceMutationAt.current = Date.now();
        void fetchTodayStatus(true);
        return true;
      }
      toast.error(res?.message || "WFH punch-in failed");
      return false;
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "WFH punch-in failed");
      return false;
    } finally {
      setIsActionLoading(false);
    }
  }, [isOnline, fetchTodayStatus, refreshPendingCount, user?.id]);

  return (
    <AttendanceContext.Provider
      value={{
        todayStatus,
        isLoading,
        isActionLoading,
        currentLocation,
        locationLabel,
        locationError,
        locationStatus,
        currentPlace,
        retryLocation,
        distanceToBranch,
        isWithinGeofence,
        isOnline,
        pendingPunchCount,
        syncStatus,
        lastSyncedAt,
        checkIn,
        checkOut,
        startBreak,
        endBreak,
        startLunch,
        endLunch,
        startShiftPause,
        endActivePause,
        wfhCheckIn,
        triggerSync,
        refreshStatus: fetchTodayStatus,
      }}
    >
      {children}
    </AttendanceContext.Provider>
  );
};

export const useAttendance = () => {
  const context = useContext(AttendanceContext);
  if (!context) {
    throw new Error("useAttendance must be used within an AttendanceProvider");
  }
  return context;
};

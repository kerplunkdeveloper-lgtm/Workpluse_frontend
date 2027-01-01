"use client";

import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Brand from "@/components/ui/Brand";
import { useAttendance } from "@/context/AttendanceContext";
import { Settings, Bell, LogOut, ChevronRight, ChevronDown, ShieldCheck, CheckCircle2, MapPin, Coffee, Utensils, Pause, Play, Menu, X, FileCheck2, Search, MessageSquare, HelpCircle, ChevronsLeft, ChevronsRight, Command, Home, Megaphone, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from "framer-motion";
import { employeesApi, notificationsApi, orgApi } from "@/lib/api";
import { NotificationItem } from "@/types";
import { INDIA_TIME_ZONE, roleLabel, unwrapList } from "@/lib/utils";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import ThemeSwitcher from "@/components/ui/ThemeSwitcher";
import { watchTheme } from "@/lib/theme";
import PunchConfirmDialog, { PunchConfirmAction } from "@/components/attendance/PunchConfirmDialog";
import { SubscriptionBanner } from "@/components/billing/WorkspaceBilling";
import CommandPalette from "./CommandPalette";
import NotificationRow from "./NotificationRow";
import PauseOverdueAlarm from "@/components/attendance/PauseOverdueAlarm";
import CompanyLogo from "@/components/ui/CompanyLogo";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import ShortcutsHelpModal from "./ShortcutsHelpModal";
import { NAV_SECTIONS, PLATFORM_SECTIONS, DEVELOPER_SECTIONS, DESKTOP_NAV_SCROLL_KEY, MOBILE_NAV_SCROLL_KEY, isNavActive, itemVisible, itemMatches, timeAgo } from "./navConfig";
import { enableFirebaseNotifications, listenForFirebaseNotifications } from "@/lib/firebaseMessaging";
import { playNotificationSound, unlockNotificationSound } from "@/lib/notificationSound";
import AssistantWidget from "@/components/ai/AssistantWidget";
import LogoutConfirmDialog from "@/components/ui/LogoutConfirmDialog";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const navLocation = `${pathname || ""}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const { user, role, logout } = useAuth();
  const isPlatformOwner = role === "SUPER_ADMIN";
  const canUseAiAssistant = user?.organization?.subscriptionPlan === "ENTERPRISE";
  const canManageOrganization = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN";
  const canAccessSupport = role === "COMPANY_ADMIN" || role === "MANAGER" || role === "HR";
  const { todayStatus, checkIn, checkOut, startBreak, endBreak, startLunch, startShiftPause, endActivePause, isActionLoading, isWithinGeofence, locationLabel } = useAttendance();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileMenuOpen(false);
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState<"ALL" | "UNREAD">("ALL");
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [navQuery, setNavQuery] = useState("");
  // Read the persisted preference once. Do not rehydrate this from the route
  // effect below: navigation must not undo a user's collapse/expand action.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== "undefined" && window.localStorage.getItem("wp-sidebar-collapsed") === "1"
  );
  const [pendingPunch, setPendingPunch] = useState<PunchConfirmAction | null>(null);
  const [openSections, setOpenSections] = useState<string[]>(["my-work", "pay", "people", "workplace", "insights"]);
  const [openNavParents, setOpenNavParents] = useState<string[]>(["Assets"]);
  const [seatCount, setSeatCount] = useState<number | null>(null);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastTitle, setBroadcastTitle] = useState("");
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [hrAccess, setHrAccess] = useState<Record<string, boolean> | null>(null);
  const [roleAccess, setRoleAccess] = useState<Record<string, Record<string, boolean>> | null>(null);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | "unsupported" | "insecure" | "not-configured" | "error" | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const knownNotificationIdsRef = useRef<Set<string>>(new Set());
  const notificationsLoadedRef = useRef(false);

  useEffect(() => {
    const unlock = () => unlockNotificationSound();
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const requestBrowserNotifications = async () => {
    setPushBusy(true);
    try {
      const result = await enableFirebaseNotifications();
      setPushPermission(result);
      if (result === "granted") toast.success("Browser notifications enabled");
      else if (result === "insecure") toast.error("Browser notifications require HTTPS in production.");
      else if (result === "not-configured") toast.error("Firebase notifications are not configured yet.");
      else if (result === "denied") toast.error("Notifications are blocked. Allow them in this site’s browser settings, then try again.");
    } catch (error: any) {
      setPushPermission("error");
      toast.error(error?.response?.data?.message || "Could not enable browser notifications.");
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = broadcastTitle.trim();
    const message = broadcastMessage.trim();
    if (!title || !message) {
      toast.error("Title and message are required");
      return;
    }
    setSendingBroadcast(true);
    try {
      const res = await notificationsApi.broadcast({ title, message });
      if (res?.success) {
        toast.success(res.message || `Announcement dispatched to active employees`);
        setBroadcastOpen(false);
        setBroadcastTitle("");
        setBroadcastMessage("");
        try {
          const updated = await notificationsApi.getAll();
          const items = unwrapList<NotificationItem>(updated);
          setNotifications(items);
          setUnreadCount(
            typeof updated?.unreadCount === "number"
              ? updated.unreadCount
              : items.filter((n) => !n.isRead).length
          );
        } catch {}
      } else {
        toast.error(res?.message || "Could not send broadcast notification");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to broadcast");
    } finally {
      setSendingBroadcast(false);
    }
  };

  const desktopNavRef = useRef<HTMLDivElement>(null);
  const mobileNavRef = useRef<HTMLDivElement>(null);
  const restoringNavScrollRef = useRef(false);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("wp-sidebar-collapsed", next ? "1" : "0");
      return next;
    });
  };

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      // Ctrl+K or Cmd+K: Open Command Palette
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
      // Ctrl+B or Cmd+B: Toggle Sidebar
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleSidebar();
      }
      // Shift+? or ?: Open Shortcuts modal (when not inside an input)
      else if (event.key === "?" && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
      }
      // Slash (/): Focus sidebar filter (when not inside an input)
      else if (event.key === "/" && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        const searchInput = document.getElementById("wp-sidebar-filter-input");
        searchInput?.focus();
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  // Section open state synchronization
  useEffect(() => {
    const activeId = NAV_SECTIONS.find((section) =>
      section.items.some((item) => isNavActive(navLocation, item.href))
    )?.id;
    let next = ["my-work"];
    try {
      const saved = JSON.parse(localStorage.getItem("wp-nav-open") || "");
      if (Array.isArray(saved) && saved.every((id) => typeof id === "string") && saved.length) {
        next = saved;
      }
    } catch {
      // keep defaults
    }
    if (activeId && !next.includes(activeId)) next = [...next, activeId];
    setOpenSections(next);
  }, [navLocation]);

  useEffect(() => {
    const activeChild = NAV_SECTIONS.flatMap((section) => section.items).find(
      (item) => item.parent && isNavActive(navLocation, item.href)
    );
    if (activeChild?.parent) {
      setOpenNavParents((current) => current.includes(activeChild.parent!) ? current : [...current, activeChild.parent!]);
    }
  }, [navLocation]);

  // Register this browser for server push so notifications still arrive when
  // the dashboard tab is closed. Permission denial is intentionally silent.
  useEffect(() => {
    if (!user?.id) return;
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPushPermission("unsupported");
      return;
    }
    let cancelled = false;
    setPushPermission(Notification.permission === "granted" ? null : Notification.permission);
    // Registration is safe on login, but permission prompts must be started by
    // the explicit button in the notification popover.
    void enableFirebaseNotifications({ requestPermission: false }).then((result) => {
      if (!cancelled) setPushPermission(result);
    }).catch(() => { if (!cancelled) setPushPermission("error"); });

    let stopListening: (() => void) | undefined;
    void listenForFirebaseNotifications((payload) => {
      if (cancelled) return;
      const title = payload.notification?.title || "Clocked notification";
      const message = payload.notification?.body || "You have a new notification.";
      toast(title, { description: message });
      playNotificationSound();
      void notificationsApi.getAll().then((updated) => {
        if (cancelled) return;
        const items = unwrapList<NotificationItem>(updated);
        knownNotificationIdsRef.current = new Set(items.map((item) => String(item.id)));
        notificationsLoadedRef.current = true;
        setNotifications(items);
        setUnreadCount(typeof updated?.unreadCount === "number" ? updated.unreadCount : items.filter((n) => !n.isRead).length);
      }).catch(() => {});
    }).then((cleanup) => { if (cancelled) cleanup(); else stopListening = cleanup; }).catch(() => {});

    return () => { cancelled = true; stopListening?.(); };
  }, [user?.id]);

  // Scroll restoration
  useLayoutEffect(() => {
    const restoreScroll = (element: HTMLDivElement | null, storageKey: string) => {
      if (!element) return;
      const savedPosition = Number(sessionStorage.getItem(storageKey));
      if (Number.isFinite(savedPosition) && savedPosition >= 0) {
        element.scrollTop = savedPosition;
      }
    };

    restoringNavScrollRef.current = true;
    restoreScroll(desktopNavRef.current, DESKTOP_NAV_SCROLL_KEY);
    restoreScroll(mobileNavRef.current, MOBILE_NAV_SCROLL_KEY);

    const frame = requestAnimationFrame(() => {
      restoreScroll(desktopNavRef.current, DESKTOP_NAV_SCROLL_KEY);
      restoreScroll(mobileNavRef.current, MOBILE_NAV_SCROLL_KEY);
      restoringNavScrollRef.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, openSections, sidebarCollapsed, mobileMenuOpen]);

  const rememberNavScroll = (event: React.UIEvent<HTMLDivElement>, storageKey: string) => {
    if (restoringNavScrollRef.current) return;
    sessionStorage.setItem(storageKey, String(event.currentTarget.scrollTop));
  };

  // Load Notifications & Seat Count
  useEffect(() => {
    async function loadNotifications() {
      try {
        const res = await notificationsApi.getAll();
        const items = unwrapList<NotificationItem>(res);
        const newUnread = notificationsLoadedRef.current && items.some(
          (item) => !item.isRead && !knownNotificationIdsRef.current.has(String(item.id))
        );
        knownNotificationIdsRef.current = new Set(items.map((item) => String(item.id)));
        notificationsLoadedRef.current = true;
        setNotifications(items);
        setUnreadCount(
          typeof res?.unreadCount === "number"
            ? res.unreadCount
            : items.filter((n) => !n.isRead).length
        );
        if (newUnread) playNotificationSound();
      } catch {
        // ignore
      }
    }
    async function loadSeatCount() {
      try {
        const res = await employeesApi.list({ page: 1, limit: 1 });
        const total = Number(res?.total ?? res?.data?.total);
        if (Number.isFinite(total)) setSeatCount(total);
      } catch {
        // ignore
      }
    }
    loadNotifications();
    loadSeatCount();

    // Reminders arrive while the app is open, so keep the bell current instead of loading it once.
    const refresh = () => {
      if (document.visibilityState === "visible") loadNotifications();
    };
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const openNotification = async (n: NotificationItem) => {
    if (!n.isRead) {
      setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)));
      setUnreadCount((count) => Math.max(0, count - 1));
      try {
        await notificationsApi.markRead(n.id);
      } catch {
        // The next refresh puts the real state back.
      }
    }
     
    const isShootApproval = /shoot approval required|shoot cancellation request/i.test(String(n.title));
    if (n.type === "APPROVAL" || isShootApproval) {
      setNotificationsOpen(false);
      router.push("/approvals?tab=SHOOTS&status=PENDING");
      return;
    }
    // Punch reminders take you straight to where you punch.
    if (n.type === "ATTENDANCE") {
      setNotificationsOpen(false);
      router.push("/attendance");
    }
  };

  useEffect(() => { if (role === "MANAGER" || role === "HR" || role === "EMPLOYEE") orgApi.get().then((res) => { setHrAccess(res?.data?.hrAccess || null); setRoleAccess(res?.data?.roleAccess || null); }).catch(() => { setHrAccess(null); setRoleAccess(null); }); else { setHrAccess(null); setRoleAccess(null); } }, [role]);
  const hrAreaForHref = (href: string) => { if (href.startsWith("/dashboard") || href.startsWith("/profile")) return "DASHBOARD"; if (href.startsWith("/attendance") || href.startsWith("/leaves") || href.startsWith("/approvals")) return "ATTENDANCE"; if (href.startsWith("/employees")) return "EMPLOYEES"; if (href.startsWith("/offboarding")) return "OFFBOARDING"; if (href.startsWith("/onboarding")) return "ONBOARDING"; if (href.startsWith("/audit")) return "AUDIT"; if (href.startsWith("/payroll") || href.startsWith("/statutory") || href.startsWith("/loans") || href.startsWith("/expenses") || href.startsWith("/overtime")) return "PAYROLL"; if (href.startsWith("/reports") || href.startsWith("/workforce-kpi")) return "REPORTS"; if (href.startsWith("/branches") || href.startsWith("/departments")) return "BRANCHES"; if (href.startsWith("/policy") || href.startsWith("/holidays") || href.startsWith("/shifts")) return "POLICIES"; if (href.startsWith("/assets")) return "EMPLOYEES"; return null; };
  const canSeeHrArea = (href: string) => { const area = hrAreaForHref(href); if (!area) return true; if (role === "EMPLOYEE" && (href.startsWith("/holidays") || ["DASHBOARD", "ATTENDANCE", "PAYROLL"].includes(area))) return true; if ((role === "MANAGER" || role === "HR") && roleAccess?.[role]) return roleAccess[role][area] !== false; if (role === "MANAGER" || role === "HR") return hrAccess ? hrAccess[area] !== false : true; if (role === "EMPLOYEE" && roleAccess?.EMPLOYEE) return roleAccess.EMPLOYEE[area] !== false; return true; };
  const visibleSections = (isPlatformOwner ? PLATFORM_SECTIONS : role === "DEVELOPER" ? DEVELOPER_SECTIONS : NAV_SECTIONS).map((section) => ({
    ...section,
    items: section.items.filter((item) => itemVisible(item, role, user?.features) && canSeeHrArea(item.href) && itemMatches(item, navQuery)),
  })).filter((section) => section.items.length > 0);

  const toggleSection = (id: string) => {
    setOpenSections((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      localStorage.setItem("wp-nav-open", JSON.stringify(next));
      return next;
    });
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const deleteNotification = async (notification: NotificationItem) => {
    setNotifications((prev) => prev.filter((item) => item.id !== notification.id));
    if (!notification.isRead) setUnreadCount((count) => Math.max(0, count - 1));
    try {
      await notificationsApi.remove(notification.id);
    } catch {
      // Restore the item if the server could not delete it.
      setNotifications((prev) => prev.some((item) => item.id === notification.id) ? prev : [notification, ...prev]);
      if (!notification.isRead) setUnreadCount((count) => count + 1);
    }
  };

  const isCheckedIn = Boolean(
    todayStatus?.hasCheckedIn || todayStatus?.attendance?.checkIn
  ) && !Boolean(todayStatus?.hasCheckedOut || todayStatus?.attendance?.checkOut);
  const hasCheckedOutToday = Boolean(
    todayStatus?.hasCheckedOut || todayStatus?.attendance?.checkOut
  );
  const canPunchIn = !isCheckedIn && !hasCheckedOutToday;
  const isOnBreak = todayStatus?.isOnBreak;
  const isFlexibleShift = Boolean(todayStatus?.flexiblePunching || todayStatus?.shift?.flexiblePunching);
  const punchInBlockedByLeave = !isCheckedIn && todayStatus?.dayOff?.kind === "PERSONAL_LEAVE";

  const orgName = user?.organization?.name || "Clocked";
  const planName = isPlatformOwner ? "Platform owner" : user?.organization?.subscriptionPlan || "Standard Plan";
  const maxEmps = user?.features?.maxEmployees || user?.organization?.maxEmployees || 10;
  const countedSeats = Number(
    (user?.organization as any)?._count?.employees ??
    (user?.organization as any)?.employeeCount ??
    seatCount ??
    NaN
  );
  const hasSeatCount = Number.isFinite(countedSeats);
  const activeEmps = hasSeatCount ? countedSeats : 0;
  const empRatio = hasSeatCount ? Math.min(Math.round((activeEmps / (maxEmps || 1)) * 100), 100) : 0;

  const displayName = user?.employee?.firstName
    ? `${user.employee.firstName} ${user.employee.lastName || ""}`.trim()
    : user?.email?.split("@")[0] || "User";
  const profilePhotoUrl = user?.avatarUrl || user?.employee?.avatarUrl;

  const userRoleDisplay = roleLabel(role);

  // "System" appearance follows the OS even when the menu with the switcher is closed.
  useEffect(() => watchTheme(() => undefined), []);

  // Breadcrumbs calculation
  const currentSection = NAV_SECTIONS.find((sec) =>
    sec.items.some((item) => isNavActive(navLocation, item.href))
  );
  const currentItem = currentSection?.items.find((item) =>
    isNavActive(navLocation, item.href)
  );

  const filteredNotifications = notifications.filter((n) => {
    if (notificationFilter === "UNREAD") return !n.isRead;
    return true;
  });

  return (
    <MotionConfig reducedMotion="user">
    <div className="wp-app-shell fixed inset-0 w-full h-full bg-slate-50 text-slate-900 flex overflow-hidden antialiased font-sans">
      {/* ─────────────────────────────────────────────────────────────────────────────
          1. Sleek Modern Enterprise Left Sidebar
      ───────────────────────────────────────────────────────────────────────────── */}
      <aside
        className={`wp-sidebar hidden lg:flex flex-col min-h-0 ${
          sidebarCollapsed ? "w-[76px]" : "w-[276px]"
        } shrink-0 h-full z-30 select-none transition-[width] duration-200 relative`}
      >
        {/* Brand Header */}
        <div
          className={`h-16 ${
            sidebarCollapsed ? "px-3 justify-center" : "px-4"
          } flex items-center justify-between border-b border-white/[0.08] shrink-0 bg-white/[0.02]`}
        >
          <Brand
            href="/dashboard"
            inverse
            compact={sidebarCollapsed}
            className="min-w-0"
          />

          {!sidebarCollapsed && (
            <button
              onClick={toggleSidebar}
              className="ml-2 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[0.06] text-slate-300 ring-1 ring-white/15 hover:bg-indigo-500/30 hover:text-white hover:ring-indigo-300/40 transition cursor-pointer"
              title="Collapse menu (Ctrl+B)"
              aria-label="Collapse menu"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Workspace Switcher / Active Organization Card */}
        <div className={sidebarCollapsed ? "px-2 pt-3" : "px-3 pt-3"}>
          <Link
            href={isPlatformOwner ? "/platform/clients" : role === "DEVELOPER" ? "/developer/dashboard" : canManageOrganization ? "/settings" : "/profile"}
            title={`${orgName} (${planName})`}
            className={`wp-workspace-switcher group ${
              sidebarCollapsed ? "justify-center p-2" : "px-3 py-2"
            }`}
          >
            <CompanyLogo
              name={orgName}
              logoUrl={user?.organization?.logoUrl}
              size="sm"
              fallbackIcon
              className="!h-11 !w-11 !rounded-2xl ring-1 ring-white/15 shadow-lg shadow-indigo-950/30"
            />
            {!sidebarCollapsed && (
              <span className="min-w-0 flex-1 text-left">
                <span className="flex items-center gap-1.5">
                  <span className="block truncate text-xs font-bold text-white group-hover:text-indigo-200 transition">
                    {orgName}
                  </span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_6px_#34d399]" />
                </span>
                <span className="block text-xs text-white/50 font-medium truncate uppercase tracking-wider">
                  {planName.replace(/_/g, " ")}
                </span>
              </span>
            )}
            {!sidebarCollapsed && (
              <ChevronRight className="w-3.5 h-3.5 text-white/40 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
            )}
          </Link>
        </div>

        {/* Expand toggle when collapsed */}
        {sidebarCollapsed && (
          <div className="flex justify-center pt-2">
            <button
              onClick={toggleSidebar}
              className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.06] text-slate-300 ring-1 ring-white/15 hover:bg-indigo-500/30 hover:text-white hover:ring-indigo-300/40 transition cursor-pointer"
              title="Expand menu (Ctrl+B)"
              aria-label="Expand menu"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Quick Filter Search in Sidebar */}
        {!sidebarCollapsed && (
          <div className="px-3 pt-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="wp-sidebar-filter-input"
                value={navQuery}
                onChange={(e) => setNavQuery(e.target.value)}
                placeholder="Filter pages (press /)"
                aria-label="Filter menu"
                className="wp-sidebar-search w-full pl-8 pr-7 py-1.5 text-xs rounded-xl bg-white/[0.05] border border-white/[0.1] text-slate-100 placeholder:text-slate-400 outline-none focus:border-indigo-400/80 focus:bg-white/[0.08]"
              />
              {navQuery ? (
                <button
                  onClick={() => setNavQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              ) : (
                <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 bg-white/[0.05] px-1 py-0.5 rounded border border-white/[0.1]">
                  /
                </kbd>
              )}
            </div>
            {navQuery.trim() && (
              <p className="text-xs text-indigo-300 mt-1 px-1">
                Found {visibleSections.reduce((acc, s) => acc + s.items.length, 0)} matching items
              </p>
            )}
          </div>
        )}

        {/* Navigation Section List */}
        <div
          ref={desktopNavRef}
          onScroll={(event) => rememberNavScroll(event, DESKTOP_NAV_SCROLL_KEY)}
          className="wp-nav-scroll flex-1 px-2.5 py-3 space-y-3.5"
        >
          {visibleSections.map((section) => {
            const filtering = navQuery.trim().length > 0;
            const isOpen = filtering || sidebarCollapsed || openSections.includes(section.id);
    const activeCount = section.items.filter((item) => isNavActive(navLocation, item.href)).length;

            return (
              <div key={section.id} className="space-y-1">
                {!sidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() => !filtering && toggleSection(section.id)}
                    className="wp-nav-section w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer"
                    aria-expanded={isOpen}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${section.dot}`}
                      style={{ boxShadow: `0 0 8px ${section.glow}` }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold uppercase tracking-[0.14em] text-white/60">
                        {section.title}
                      </span>
                    </span>

                    {/* Section Count or Active Pill */}
                    {activeCount > 0 && !isOpen && (
                      <span className="w-2 h-2 rounded-full bg-indigo-400 shadow-[0_0_6px_#818cf8]" />
                    )}

                    <span className="text-xs text-white/40 font-mono tabular-nums">
                      {section.items.length}
                    </span>

                    {!filtering && (
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-white/40 transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    )}
                  </button>
                )}

                {sidebarCollapsed && (
                  <div className="mx-2 my-1.5 h-px bg-white/[0.08]" />
                )}

                {isOpen && (
                  <div className={`${sidebarCollapsed ? "space-y-1.5" : "space-y-0.5 pl-1"}`}>
                    {section.items.map((item) => {
                      if (item.parent && !openNavParents.includes(item.parent)) return null;
                      const isActive = isNavActive(navLocation, item.href);
                      const Icon = item.icon;
                      const isNested = Boolean(item.parent);
                      const hasChildren = section.items.some((child) => child.parent === item.label);

                      return (
                        <div key={item.href} className={`relative group ${isNested && !sidebarCollapsed ? "ml-6 pl-2" : ""}`}>
                          {isNested && !sidebarCollapsed && (
                            <>
                              <span aria-hidden="true" className="pointer-events-none absolute -left-2 top-0 h-1/2 border-l border-white/15" />
                              <span aria-hidden="true" className="pointer-events-none absolute -left-2 top-1/2 h-px w-2 bg-white/15" />
                            </>
                          )}
                          <Link
                            href={item.href}
                            aria-current={isActive ? "page" : undefined}
                            className={`wp-nav-link flex items-center ${
                              sidebarCollapsed ? "justify-center px-0 py-1.5" : "gap-2.5 px-2.5 py-1.5"
                            } rounded-xl text-[13px] font-medium transition-all ${
                              isActive
                                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                                : "text-slate-300/80 hover:text-white hover:bg-white/[0.06]"
                            }`}
                          >
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                                isActive
                                  ? "bg-white/20 text-white shadow-inner"
                                  : "bg-white/[0.04] text-slate-400 group-hover:text-white group-hover:bg-white/[0.08]"
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </span>

                            {!sidebarCollapsed && (
                              <>
                                <span className="truncate flex-1">{item.label}</span>
                                {item.badge && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md text-xs font-bold ${
                                      item.badgeColor || "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                                    }`}
                                  >
                                    {item.badge}
                                  </span>
                                )}
                              </>
                            )}
                          </Link>

                          {hasChildren && !sidebarCollapsed && (
                            <button
                              type="button"
                              aria-label={`${openNavParents.includes(item.label) ? "Collapse" : "Expand"} ${item.label} menu`}
                              aria-expanded={openNavParents.includes(item.label)}
                              onClick={() => setOpenNavParents((current) => current.includes(item.label) ? current.filter((parent) => parent !== item.label) : [...current, item.label])}
                              className="absolute right-1.5 top-1.5 z-10 rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                            >
                              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${openNavParents.includes(item.label) ? "rotate-180" : ""}`} />
                            </button>
                          )}

                          {/* Floating Tooltip when Sidebar is Collapsed */}
                          {sidebarCollapsed && (
                            <div className="wp-tooltip-flyout">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-white">{item.label}</span>
                                {item.badge && (
                                  <span className="px-1.5 py-0.2 rounded text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                    {item.badge}
                                  </span>
                                )}
                              </div>
                          <p className="text-xs text-slate-400 max-w-[180px] truncate mt-0.5">
                                {item.hint}
                              </p>
                              <span className="text-xs text-indigo-400 block mt-1 uppercase tracking-wider font-semibold">
                                {item.parent ? `${item.parent} · ${section.title}` : section.title}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {visibleSections.length === 0 && (
            <div className="px-3 py-8 text-center text-xs text-slate-400">
              <p>No navigation pages match &ldquo;{navQuery}&rdquo;</p>
              <button
                onClick={() => setNavQuery("")}
                className="mt-2 text-indigo-400 hover:text-indigo-300 underline font-semibold"
              >
                Clear filter
              </button>
            </div>
          )}
        </div>

        {/* Sidebar Footer: Quick Actions & Support */}
        <div className={`wp-sidebar-footer shrink-0 ${sidebarCollapsed ? "p-2" : "p-3"} pt-2 border-t border-white/[0.06]`}>

          {/* Quick Action links in Footer */}
          {!sidebarCollapsed ? (
            <div className="space-y-2 px-1 text-xs text-slate-400">
              <div className="flex items-center justify-between px-1">
                <button
                  onClick={() => setShortcutsModalOpen(true)}
                  className="flex items-center gap-1.5 hover:text-white transition cursor-pointer"
                >
                  <Command className="w-3 h-3 text-indigo-400" />
                  <span>Shortcuts</span>
                </button>
                {canAccessSupport && (
                  <Link
                    href="/support"
                    className="flex items-center gap-1.5 hover:text-white transition"
                  >
                    <HelpCircle className="w-3 h-3 text-indigo-400" />
                    <span>Help & Support</span>
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 pt-1">
              <button
                onClick={() => setShortcutsModalOpen(true)}
                title="Keyboard Shortcuts (?)"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <Command className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ─────────────────────────────────────────────────────────────────────────────
          2. Right Main Application Shell (Header + Breadcrumb + Canvas)
      ───────────────────────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
        {/* Top Header Bar */}
        <header className="wp-topbar relative h-16 shrink-0 bg-white/85 backdrop-blur-xl border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 z-50">
          {/* Left: Mobile Toggle & Breadcrumb Navigator */}
          <div className="flex items-center gap-3 min-w-0 lg:shrink-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 transition shrink-0 cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Breadcrumbs Trail */}
            <nav className="flex items-center gap-1.5 text-xs font-medium text-slate-500 overflow-hidden" aria-label="Breadcrumb">
              <Link
                href="/dashboard"
                className="flex items-center gap-1 hover:text-slate-900 transition shrink-0 font-semibold"
              >
                <Home className="w-3.5 h-3.5 text-indigo-600" />
                <span className="hidden sm:inline">Clocked</span>
              </Link>

              {/* The section label only appears where there is room; its chevron
                  travels with it so narrow screens never show an empty step. */}
              {currentSection && (
                <span className="hidden 2xl:flex items-center gap-1.5 text-slate-600 font-medium shrink-0">
                  <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className={`w-1.5 h-1.5 rounded-full ${currentSection.dot}`} />
                  {currentSection.title}
                </span>
              )}

              {currentItem && (
                <>
                  <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="min-w-0 truncate whitespace-nowrap text-sm font-semibold tracking-[-0.01em] text-slate-900 lg:shrink-0">
                    {currentItem.label}
                  </span>
                </>
              )}
            </nav>
          </div>

          {/* Center/Right: Interactive Command Search Launcher */}
          <div className="flex-1 max-w-xs md:max-w-sm lg:max-w-md hidden md:block">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl bg-slate-100/90 hover:bg-slate-200/80 border border-slate-200/80 text-xs text-slate-500 transition cursor-pointer group"
            >
              <div className="flex items-center gap-2.5 truncate">
                <Search className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 transition shrink-0" />
                <span className="truncate">Search pages, actions, or jump...</span>
              </div>
              <div className="flex items-center gap-1 shrink-0 ml-2">
                <kbd className="px-1.5 py-0.5 text-xs font-semibold text-slate-500 bg-white border border-slate-200 rounded shadow-2xs">
                  Ctrl K
                </kbd>
              </div>
            </button>
          </div>

          {/* Right: Quick Punch Executive Pill, Notifications, Chat & User Menu */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {!isPlatformOwner && role !== "COMPANY_ADMIN" && role !== "DEVELOPER" && (
            <>
            {/* Quick Punch Widget */}
            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/80 border border-slate-200/90 shadow-2xs">
              <div className="flex items-center gap-1.5 text-xs">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isCheckedIn
                      ? isOnBreak
                        ? "bg-amber-500 animate-pulse ring-4 ring-amber-500/20"
                        : "bg-emerald-500 animate-pulse ring-4 ring-emerald-500/20"
                      : "bg-slate-400"
                  }`}
                />
                <span className="font-semibold text-slate-800 text-xs">
                  {hasCheckedOutToday ? "Shift completed" : isCheckedIn ? (isOnBreak ? "On Break" : "Punched In") : "Punched Out"}
                </span>
                <span className="text-slate-300">•</span>
                <span className="text-xs text-slate-500 flex items-center gap-1">
                  <MapPin className={`w-3 h-3 ${isWithinGeofence ? "text-emerald-600" : "text-amber-500"}`} />
                  {isWithinGeofence ? "In Zone" : "Remote"}
                </span>
              </div>

              {canPunchIn ? (
                <button
                  onClick={() => setPendingPunch("CHECK_IN")}
                  disabled={isActionLoading || punchInBlockedByLeave}
                  aria-busy={isActionLoading}
                  className="relative overflow-hidden px-2.5 py-1 text-xs font-semibold rounded-lg bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white shadow-2xs transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  title={punchInBlockedByLeave ? "Punch-in disabled while approved leave is active" : "Punch in with geolocation"}
                >
                  {isActionLoading && <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-white/15" />}
                  <span className="relative flex items-center gap-1">
                    {isActionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    {isActionLoading ? "Punching in..." : "Punch In"}
                  </span>
                </button>
              ) : hasCheckedOutToday ? (
                <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-500">Completed</span>
              ) : isOnBreak ? (
                <button
                  onClick={endActivePause}
                  disabled={isActionLoading}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white shadow-2xs transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {todayStatus?.activePauseType === "PAUSE" ? <Play className="w-3.5 h-3.5" /> : todayStatus?.activePauseType === "LUNCH" ? <Utensils className="w-3.5 h-3.5" /> : <Coffee className="w-3.5 h-3.5" />}
                  {todayStatus?.activePauseType === "PAUSE" ? "Continue Shift" : todayStatus?.activePauseType === "LUNCH" ? "End Lunch" : "End Break"}
                </button>
              ) : <div className="flex items-center gap-1.5">
                  {isFlexibleShift && (
                    <button
                      onClick={startShiftPause}
                      disabled={isActionLoading}
                      className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shadow-2xs transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title="Pause flexible shift"
                      aria-label="Pause shift"
                    >
                      <Pause className="w-3.5 h-3.5" /> Pause Shift
                    </button>
                  )}
                  <button
                    onClick={startBreak}
                    disabled={isActionLoading}
                    className="p-1 text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition cursor-pointer disabled:opacity-50"
                    title="Take a short coffee break"
                    aria-label="Start break"
                  >
                    <Coffee className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={startLunch}
                    disabled={isActionLoading}
                    className="p-1 text-indigo-700 hover:text-indigo-900 bg-white hover:bg-indigo-50 border border-slate-200 rounded-lg transition cursor-pointer disabled:opacity-50"
                    title="Start lunch"
                    aria-label="Start lunch"
                  >
                    <Utensils className="w-3.5 h-3.5" />
                  </button>
                </div>
              }
            </div>

            </>
            )}
            {/* Mobile Search Button */}
            <button
              onClick={() => setCommandPaletteOpen(true)}
              className="md:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              aria-label="Open search palette"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Notifications Bell with Popover */}
            <div className="relative">
              <button
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition relative cursor-pointer"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 ? (
                  <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white animate-pulse" />
                ) : null}
              </button>

              <AnimatePresence>
                {notificationsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.96 }}
                    transition={{ duration: 0.15 }}
                    className="fixed left-1/2 top-16 z-50 flex w-[min(calc(100vw-1rem),26rem)] max-h-[min(80dvh,40rem)] -translate-x-1/2 flex-col rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-2xl sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[26rem] sm:translate-x-0"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">Notifications</span>
                        {unreadCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">
                            {unreadCount} unread
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            onClick={handleMarkAllRead}
                            className="text-xs text-indigo-600 hover:text-indigo-700 font-semibold cursor-pointer"
                          >
                            Mark all read
                          </button>
                        )}
                        <button
                          onClick={() => setNotificationsOpen(false)}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Filter tabs */}
                    <div className="flex items-center gap-1 pb-2 text-xs">
                      <button
                        onClick={() => setNotificationFilter("ALL")}
                        className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                          notificationFilter === "ALL"
                            ? "bg-slate-100 text-slate-900"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        All
                      </button>
                      <button
                        onClick={() => setNotificationFilter("UNREAD")}
                        className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                          notificationFilter === "UNREAD"
                            ? "bg-slate-100 text-slate-900"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        Unread only
                      </button>
                    </div>

                    {pushPermission && pushPermission !== "granted" && (
                      <div className="mb-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2.5 text-xs text-indigo-950">
                        <p className="font-semibold">Enable browser notifications</p>
                        {pushPermission === "error" && (
                          <p className="mt-1 leading-5 text-indigo-800">Notification setup failed. Check your connection and try again.</p>
                        )}
                        {pushPermission === "denied" ? (
                          <p className="mt-1 leading-5 text-indigo-800">Notifications are blocked for this site. Open the browser site settings, allow notifications, and reload.</p>
                        ) : pushPermission === "insecure" ? (
                          <p className="mt-1 leading-5 text-indigo-800">Production browser notifications require an HTTPS website.</p>
                        ) : pushPermission === "not-configured" ? (
                          <p className="mt-1 leading-5 text-indigo-800">Firebase notification settings are not configured, so browser notifications are unavailable.</p>
                        ) : pushPermission === "unsupported" ? (
                          <p className="mt-1 leading-5 text-indigo-800">This browser does not support web notifications.</p>
                        ) : (
                          <button type="button" onClick={() => void requestBrowserNotifications()} disabled={pushBusy} className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white disabled:opacity-60">
                            {pushBusy ? "Enabling…" : pushPermission === "error" ? "Retry notification setup" : "Allow notifications"}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain text-xs">
                      {filteredNotifications.length === 0 ? (
                        <div className="py-8 text-center text-slate-400">
                          <Bell className="w-8 h-8 mx-auto mb-2 opacity-40 text-indigo-500" />
                          <p className="font-semibold text-slate-600">All caught up!</p>
                          <p className="text-xs">No notifications to show right now.</p>
                        </div>
                      ) : (
                        filteredNotifications.map((n) => (
                          <NotificationRow
                            key={n.id}
                            notification={n}
                            onOpen={openNotification}
                            onDelete={deleteNotification}
                          />
                        ))
                      )}
                    </div>

                    {/* Admin and HR Announcement broadcast action */}
                    {(role === "SUPER_ADMIN" || role === "COMPANY_ADMIN" || role === "MANAGER" || role === "HR") && (
                      <div className="pt-2.5 mt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setNotificationsOpen(false);
                            setBroadcastOpen(true);
                          }}
                          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100/80 text-indigo-700 text-xs font-semibold transition cursor-pointer"
                        >
                          <Megaphone className="w-3.5 h-3.5" />
                          Send announcement to all employees
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Direct Team Chat shortcut */}
            <Link
              href="/chat"
              data-mobile-hide="chat"
              className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition relative"
              title="Team Chat"
            >
              <MessageSquare className="w-4 h-4" />
            </Link>

            {/* Keyboard Shortcuts Trigger Button */}
            <button
              onClick={() => setShortcutsModalOpen(true)}
              className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer hidden sm:block"
              title="Keyboard Shortcuts (?)"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            {/* Language selector */}

            {/* Divider */}
            <div className="h-6 w-px bg-slate-200" />

            {/* User Profile Pill with Dropdown */}
            <div className="relative">
              <button
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="flex items-center gap-2 p-1 rounded-xl hover:bg-slate-100 transition text-left cursor-pointer"
              >
                <div className="relative">
                  {profilePhotoUrl ? (
                    <AuthenticatedImage
                      src={profilePhotoUrl}
                      alt={displayName}
                      className="w-8 h-8 rounded-full object-cover shadow-xs ring-2 ring-indigo-100"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white font-bold text-xs flex items-center justify-center uppercase shadow-xs ring-2 ring-indigo-100">
                      {displayName[0] || "U"}
                    </div>
                  )}
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                </div>

                <div className="hidden xl:block leading-tight">
                  <p className="text-xs font-bold text-slate-900 truncate max-w-[130px]">{displayName}</p>
                  <p className="text-xs font-medium text-slate-500">{userRoleDisplay}</p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden xl:block" />
              </button>

              <AnimatePresence>
                {profileDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.96 }}
                    transition={{ duration: 0.15 }}
                    className="wp-profile-menu absolute right-0 mt-3 w-[min(20rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-[1.35rem] border border-slate-200/90 bg-white p-2 text-slate-800 shadow-[0_24px_70px_-24px_rgba(15,23,42,0.45)] ring-1 ring-white/80 z-[70] origin-top-right"
                  >
                    <div className="wp-profile-menu-header mb-1 flex items-center gap-3 border-b border-slate-100 px-3 py-3">
                      <div className="relative shrink-0">
                        {profilePhotoUrl ? (
                          <AuthenticatedImage
                            src={profilePhotoUrl}
                            alt={`${displayName} profile`}
                            className="h-11 w-11 rounded-2xl object-cover ring-2 ring-indigo-100"
                          />
                        ) : (
                          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-indigo-600 to-indigo-500 text-sm font-bold uppercase text-white ring-2 ring-indigo-100">
                            {displayName[0] || "U"}
                          </div>
                        )}
                        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{displayName}</p>
                        <p className="truncate text-xs text-slate-500">{user?.email}</p>
                        <div className="mt-1.5 flex items-center gap-1.5">
                        <span className="wp-profile-menu-role px-2 py-0.5 rounded-md text-xs font-semibold bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200">
                          {userRoleDisplay}
                        </span>
                        <span className="wp-profile-menu-org text-xs text-slate-400 truncate">
                          {orgName}
                        </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      {role !== "SUPER_ADMIN" && role !== "DEVELOPER" && <Link
                        href="/profile"
                        onClick={() => setProfileDropdownOpen(false)}
                        className="wp-profile-menu-item flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
                      >
                        <FileCheck2 className="w-4 h-4 text-slate-400" />
                        <span>{role === "COMPANY_ADMIN" ? "Profile details" : "My profile & documents"}</span>
                      </Link>}
                      <Link
                        href={user?.role === "SUPER_ADMIN" ? "/platform/security" : "/security"}
                        onClick={() => setProfileDropdownOpen(false)}
                        className="wp-profile-menu-item flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
                      >
                        <ShieldCheck className="w-4 h-4 text-slate-400" />
                        <span>Sign-in security</span>
                      </Link>
                      {canManageOrganization && (
                        <Link
                          href="/settings"
                          onClick={() => setProfileDropdownOpen(false)}
                          className="wp-profile-menu-item flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
                        >
                          <Settings className="w-4 h-4 text-slate-400" />
                          <span>Organization & billing</span>
                        </Link>
                      )}
                      {role !== "DEVELOPER" && <Link
                        href="/chat"
                        onClick={() => setProfileDropdownOpen(false)}
                        className="wp-profile-menu-item flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
                      >
                        <MessageSquare className="w-4 h-4 text-slate-400" />
                        <span>Team chat</span>
                      </Link>}
                    </div>

                    <div className="wp-profile-menu-separator h-px bg-slate-100 my-1" />

                    <div className="px-3 py-2">
                  <p className="wp-profile-menu-heading mb-1.5 text-[11px] font-medium text-slate-500">Appearance</p>
                      <ThemeSwitcher />
                    </div>

                    <div className="wp-profile-menu-separator h-px bg-slate-100 my-1" />

                    <button
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        setLogoutConfirmOpen(true);
                      }}
                      className="wp-profile-menu-signout w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign out</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="lg:hidden fixed inset-0 z-50">
            {/* Dimmed backdrop: the page stays visible on the right; tapping it closes the menu */}
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2 }}
              onClick={() => setMobileMenuOpen(false)}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Main menu"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={reduceMotion ? { duration: 0 } : { type: "spring", damping: 32, stiffness: 340 }}
              className="wp-mobile-drawer absolute inset-y-0 left-0 w-[80%] max-w-[360px] bg-slate-950 text-slate-200 p-5 pl-[max(1.25rem,env(safe-area-inset-left))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col rounded-r-3xl shadow-[24px_0_60px_-20px_rgba(0,0,0,0.6)]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
                <Brand href="/dashboard" inverse />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="p-2 rounded-xl bg-white/[0.08] text-slate-300 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {!isPlatformOwner && role !== "COMPANY_ADMIN" && role !== "DEVELOPER" && (
              <>
              {/* Mobile Quick Punch Bar */}
              <div className="mt-3 p-3 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      isCheckedIn
                        ? isOnBreak
                          ? "bg-amber-400 animate-pulse"
                          : "bg-emerald-400 animate-pulse"
                        : "bg-slate-400"
                    }`}
                  />
                  <span className="text-xs font-bold text-white">
                    {isCheckedIn ? (isOnBreak ? "On Break" : "Clocked In") : "Clocked Out"}
                  </span>
                </div>
                {canPunchIn ? (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                    if (!punchInBlockedByLeave) setPendingPunch("CHECK_IN");
                    }}
                    disabled={punchInBlockedByLeave}
                    aria-busy={isActionLoading}
                    title={punchInBlockedByLeave ? "Punch-in disabled while approved leave is active" : "Punch in"}
                    className="px-3 py-1 text-xs font-semibold rounded-lg bg-indigo-600 text-white disabled:cursor-not-allowed disabled:bg-slate-600 disabled:opacity-70"
                  >
                    {isActionLoading ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" />Punching in...</span> : punchInBlockedByLeave ? "On Leave" : "Punch In"}
                  </button>
                ) : hasCheckedOutToday ? (
                  <span className="rounded-lg bg-white/[0.08] px-3 py-1 text-xs font-semibold text-slate-400">Shift completed</span>
                ) : null}
              </div>

              </>
              )}
              {/* Mobile Navigation Search */}
              <div className="pt-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={navQuery}
                    onChange={(e) => setNavQuery(e.target.value)}
                    placeholder="Find a page"
                    aria-label="Filter menu"
                    className="wp-sidebar-search w-full pl-8 pr-3 py-2 text-sm rounded-xl bg-white/[0.05] border border-white/[0.1] text-white placeholder:text-slate-400 outline-none"
                  />
                </div>
              </div>

              {/* Mobile Navigation Sections */}
              <div
                ref={mobileNavRef}
                onScroll={(event) => rememberNavScroll(event, MOBILE_NAV_SCROLL_KEY)}
                className="wp-nav-scroll flex-1 py-4 space-y-3"
              >
                {visibleSections.map((section) => {
                  const filtering = navQuery.trim().length > 0;
                  const isOpen = filtering || openSections.includes(section.id);
                  return (
                    <div key={section.id}>
                      <button
                        type="button"
                        onClick={() => !filtering && toggleSection(section.id)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 text-left"
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${section.dot}`} />
                        <span className="flex-1 text-xs font-bold uppercase tracking-[0.14em] text-white/60">
                          {section.title}
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-white/40 transition-transform ${
                            isOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      {isOpen &&
                        section.items.map((item) => {
                          if (item.parent && !openNavParents.includes(item.parent)) return null;
                          const isActive = isNavActive(navLocation, item.href);
                          const Icon = item.icon;
                          const hasChildren = section.items.some((child) => child.parent === item.label);
                          return (
                            <div key={item.href} className="relative">
                              <Link
                                href={item.href}
                                onClick={() => setMobileMenuOpen(false)}
                                aria-current={isActive ? "page" : undefined}
                                className={`wp-nav-link flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold ${item.parent ? "ml-6 w-[calc(100%-1.5rem)]" : ""} ${
                                  isActive
                                    ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                                    : "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                                }`}
                              >
                                <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${isActive ? "bg-white/20 text-white" : "bg-white/[0.05] text-slate-400"}`}>
                                  <Icon className="w-4 h-4" />
                                </span>
                                <span className="truncate flex-1">{item.label}</span>
                                {item.badge && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-white/10 text-white">{item.badge}</span>}
                              </Link>
                              {hasChildren && <button type="button" aria-label={`${openNavParents.includes(item.label) ? "Collapse" : "Expand"} ${item.label} menu`} aria-expanded={openNavParents.includes(item.label)} onClick={() => setOpenNavParents((current) => current.includes(item.label) ? current.filter((parent) => parent !== item.label) : [...current, item.label])} className="absolute right-1.5 top-1.5 rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"><ChevronDown className={`h-3.5 w-3.5 transition-transform ${openNavParents.includes(item.label) ? "rotate-180" : ""}`} /></button>}
                            </div>
                          );
                        })}
                    </div>
                  );
                })}
              </div>

              {/* Mobile Drawer Footer */}
              <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-white">{displayName}</p>
                  <p className="text-xs font-medium text-indigo-300">{userRoleDisplay}</p>
                </div>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setLogoutConfirmOpen(true);
                  }}
                  className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/20"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Application Canvas */}
        <main className="wp-main-canvas relative min-h-0 min-w-0 flex-1 h-full overflow-y-auto overscroll-contain p-3 sm:p-6 lg:p-8 bg-slate-50 pb-[max(5rem,calc(env(safe-area-inset-bottom)+2rem))] sm:pb-8">
          <motion.div
            // Keyed by path only: a filter change updates the query string and
            // must not remount the page, which would throw the scroll to the top.
            key={pathname}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18, ease: "easeOut" }}
            className="min-h-full w-full min-w-0 max-w-full overflow-x-hidden"
          >
            {role !== "DEVELOPER" && <SubscriptionBanner />}
            <ErrorBoundary resetKey={pathname || ""}>{children}</ErrorBoundary>
            {canUseAiAssistant && <AssistantWidget />}
          </motion.div>
        </main>
      </div>

      <PauseOverdueAlarm />

      {/* Global Command Palette */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onPunchIn={() => setPendingPunch("CHECK_IN")}
        onPunchOut={() => setPendingPunch("CHECK_OUT")}
        onBreak={isOnBreak ? endActivePause : startBreak}
        isCheckedIn={isCheckedIn}
        isOnBreak={isOnBreak}
        role={role}
      />

      {/* Keyboard Shortcuts Help Modal */}
      <ShortcutsHelpModal
        isOpen={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
        onOpenCommandPalette={() => {
          setShortcutsModalOpen(false);
          setCommandPaletteOpen(true);
        }}
        onToggleSidebar={toggleSidebar}
      />

      {/* Punch Confirmation Modal */}
      <PunchConfirmDialog
        action={pendingPunch}
        loading={isActionLoading}
        locationLabel={locationLabel}
        onCancel={() => setPendingPunch(null)}
        onConfirm={async (options) => {
          const ok = pendingPunch === "CHECK_OUT" ? await checkOut() : await checkIn(options);
          if (ok) setPendingPunch(null);
        }}
      />

      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        userName={displayName}
        avatarUrl={profilePhotoUrl}
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void logout();
        }}
      />

      {/* Broadcast Announcement Modal for Admin and HR */}
      {broadcastOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => !sendingBroadcast && setBroadcastOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[min(90dvh,calc(100dvh-4rem))] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl transition-all text-slate-900"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Megaphone className="h-5 w-5" />
                </span>
                <h3 className="text-base font-bold text-slate-900">Notify All Employees</h3>
              </div>
              <button
                type="button"
                onClick={() => setBroadcastOpen(false)}
                disabled={sendingBroadcast}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Sends an instant in-app announcement to every active employee in your company.
            </p>
            <form onSubmit={handleSendBroadcast} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="e.g. Office Holiday Notice, Company Townhall, Policy Update..."
                  maxLength={120}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Message <span className="text-rose-500">*</span>
                </label>
                <textarea
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  placeholder="Type your company-wide notification here..."
                  maxLength={1000}
                  rows={4}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 resize-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setBroadcastOpen(false)}
                  disabled={sendingBroadcast}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingBroadcast || !broadcastTitle.trim() || !broadcastMessage.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-500 active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {sendingBroadcast && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {sendingBroadcast ? "Sending..." : "Send Announcement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  );
}

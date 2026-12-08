"use client";

import React, { useRef, useState } from "react";
import { Bell, CalendarDays, Clock, Megaphone, PartyPopper, Receipt, type LucideIcon } from "lucide-react";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import { INDIA_TIME_ZONE } from "@/lib/utils";
import { NotificationItem } from "@/types";
import { timeAgo } from "./navConfig";

const TYPE_STYLES: Record<string, { icon: LucideIcon; tone: string }> = {
  ATTENDANCE: { icon: Clock, tone: "bg-indigo-600" },
  LEAVE: { icon: CalendarDays, tone: "bg-emerald-600" },
  REGULARIZATION: { icon: Clock, tone: "bg-amber-500" },
  PAYROLL: { icon: Receipt, tone: "bg-sky-600" },
  ANNOUNCEMENT: { icon: Megaphone, tone: "bg-violet-600" },
  CELEBRATION: { icon: PartyPopper, tone: "bg-rose-500" },
};
const DEFAULT_STYLE = { icon: Bell, tone: "bg-slate-500" };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

/** Turns a raw browser user-agent string into something like "Chrome on Android". */
const readableMessage = (message: string) =>
  message.replace(/Mozilla\/5\.0 \([^)]*\).*?(?:Safari\/[\d.]+|(?= for ))/g, (agent) => {
    const browser = /Edg/.test(agent) ? "Edge" : /Firefox|FxiOS/.test(agent) ? "Firefox" : /Chrome|CriOS/.test(agent) ? "Chrome" : /Safari/.test(agent) ? "Safari" : "a browser";
    const device = /Android/.test(agent) ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : /Windows/.test(agent) ? "Windows" : /Mac OS/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "";
    return device ? `${browser} on ${device}` : browser;
  });

function Avatar({ notification }: { notification: NotificationItem }) {
  const { icon: Icon, tone } = TYPE_STYLES[notification.type] || DEFAULT_STYLE;
  const actor = notification.actor;
  if (!actor) {
    return (
      <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ${tone}`}>
        <Icon className="h-4 w-4" />
      </span>
    );
  }
  const fallback = <span className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">{initials(actor.name)}</span>;
  return (
    <span className="relative h-10 w-10 shrink-0">
      <AuthenticatedImage src={actor.avatarUrl} alt={actor.name} fallback={fallback} className="h-10 w-10 rounded-full object-cover ring-1 ring-slate-200" />
      <span aria-hidden="true" className={`absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full text-white ring-2 ring-white ${tone}`}>
        <Icon className="h-2.5 w-2.5" />
      </span>
    </span>
  );
}

export default function NotificationRow({
  notification,
  onOpen,
  onDelete,
}: {
  notification: NotificationItem;
  onOpen: (notification: NotificationItem) => void;
  onDelete: (notification: NotificationItem) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startX = useRef<number | null>(null);
  const currentX = useRef<number | null>(null);

  const reset = () => {
    startX.current = null;
    currentX.current = null;
    setOffset(0);
    setDragging(false);
  };
  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    setDragging(true);
    startX.current = event.touches[0]?.clientX ?? null;
    currentX.current = startX.current;
  };
  const onTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (startX.current === null) return;
    currentX.current = event.touches[0]?.clientX ?? currentX.current;
    const distance = (currentX.current ?? startX.current) - startX.current;
    if (Number.isFinite(distance) && distance < 0) setOffset(Math.max(-92, distance));
  };
  const onTouchEnd = () => {
    if (startX.current === null) return;
    const distance = (currentX.current ?? startX.current) - startX.current;
    reset();
    // A left swipe is the delete gesture.
    if (distance <= -48) onDelete(notification);
  };

  return (
    <div className="relative shrink-0 overflow-hidden rounded-2xl" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={reset}>
      <button
        type="button"
        onClick={() => onOpen(notification)}
        style={{ transform: `translateX(${offset}px)`, touchAction: "pan-y" }}
        className={`relative z-10 flex w-full items-start gap-3 rounded-2xl border p-3 text-left hover:border-indigo-200 hover:shadow-sm ${dragging ? "" : "transition duration-200 ease-out"} ${
          notification.isRead ? "border-transparent bg-white" : "border-indigo-100 bg-indigo-50/50"
        }`}
      >
        <Avatar notification={notification} />
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={`text-[13px] leading-5 text-slate-900 ${notification.isRead ? "font-semibold" : "font-bold"}`}>{notification.title}</span>
            {!notification.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-600"><span className="sr-only">Unread</span></span>}
          </span>
          <span className="mt-0.5 line-clamp-3 break-words text-xs leading-relaxed text-slate-600">{readableMessage(notification.message)}</span>
          <span
            className="mt-1 block text-[11px] font-medium text-slate-400"
            title={notification.createdAt ? new Date(notification.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: INDIA_TIME_ZONE, timeZoneName: "short" }) : undefined}
          >
            {timeAgo(notification.createdAt)}
          </span>
        </span>
      </button>
    </div>
  );
}

"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * What the user is looking at, for the AI Assistant: a report view and its
 * date range, or the employee whose profile is open. Pages set it while they
 * are shown; the assistant sends it with each question so "explain this
 * report" or "how is this employee doing" just work.
 */
export type AssistantPageContext = {
  view?: string;
  from?: string;
  to?: string;
  employeeId?: string;
  employeeName?: string;
};

let current: AssistantPageContext = {};
const listeners = new Set<() => void>();

export function setAssistantContext(next: AssistantPageContext | null) {
  current = next ? { ...next } : {};
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const snapshot = () => current;
const serverSnapshot = (): AssistantPageContext => ({});

export function useAssistantContext() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/**
 * Publishes the context while the calling component is mounted and the value
 * is not null. Null publishes nothing, so a parent passing null never wipes
 * what a child page published.
 */
export function usePublishAssistantContext(context: AssistantPageContext | null) {
  const key = context ? JSON.stringify(context) : "";
  useEffect(() => {
    if (!key) return;
    setAssistantContext(JSON.parse(key));
    return () => setAssistantContext(null);
  }, [key]);
}

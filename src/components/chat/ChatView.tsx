"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { chatApi, getSessionAccessToken } from "@/lib/api";

import { useAuth } from "@/context/AuthContext";
import { ArrowLeft, Eraser, Info, Loader2, MessageSquare, MoreVertical, Plus, Search, Send, Smile, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Person, ChatMessage, Thread } from "./chatTypes";
import { MESSAGE_PAGE_SIZE, MAX_MESSAGE_LENGTH, toList, metaOf, personName, roleLabel, timeOf, dayLabel } from "./chatUtils";
import { useDebounced, usePeopleSearch } from "./chatHooks";
import { Avatar } from "./ChatAvatar";
import { NewChannelModal } from "./NewChannelModal";
import { ChannelProfilePanel } from "./ChannelProfilePanel";

/** Compact label for the sidebar: time today, otherwise a short date. */
const listStamp = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toDateString() === new Date().toDateString()
    ? timeOf(iso)
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
};

const mergeMessages = (existing: ChatMessage[], incoming: ChatMessage[]) => {
  const byId = new Map(existing.map((message) => [message.id, message]));
  incoming.forEach((message) => byId.set(message.id, message));
  return [...byId.values()].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
};

/* ── Component ──────────────────────────────────────────────────────────── */

export default function ChatView() {
  const { user, role } = useAuth();
  const me = user?.id;
  // Only admins and HR can create channels (the server enforces this too).
  const canCreateChannel = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN" || role === "MANAGER" || role === "HR";
  const canManageChannel = canCreateChannel;

  const [threads, setThreads] = useState<Thread[]>([]);
  const [workspaceSize, setWorkspaceSize] = useState(0);
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [msgPage, setMsgPage] = useState(1);
  const [msgTotalPages, setMsgTotalPages] = useState(1);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"ALL" | "CHANNELS" | "DIRECT">("ALL");
  const debouncedQuery = useDebounced(query.trim(), 300);
  const peopleSearch = usePeopleSearch(debouncedQuery, 2);

  const [channelOpen, setChannelOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [chatActionsOpen, setChatActionsOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const prependAnchor = useRef<number | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const accessToken = getSessionAccessToken();
    if (!accessToken) return undefined;
    const configured = process.env.NEXT_PUBLIC_WS_URL || process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_LOCAL_API_URL;
    const base = configured
      ? configured.replace(/^http/i, (value) => value.toLowerCase() === "https" ? "wss" : "ws").replace(/\/+$/, "").replace(/\/api$/, "")
      : `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let closed = false;
    const connect = () => {
      if (closed) return;
      socket = new WebSocket(`${base}/ws/chat?token=${encodeURIComponent(accessToken)}`);
      socket.onclose = () => { if (!closed) retry = window.setTimeout(connect, 5000); };
      socket.onerror = () => socket?.close();
      socket.onmessage = (event) => {
        try {
          const frame = JSON.parse(event.data);
          if (frame?.type === "chat:presence:snapshot" && Array.isArray(frame.userIds)) setOnlineUsers(new Set(frame.userIds));
          if (frame?.type === "chat:presence" && frame.userId) setOnlineUsers((current) => { const next = new Set(current); if (frame.online) next.add(frame.userId); else next.delete(frame.userId); return next; });
          if (frame?.type === "chat:message" && frame.message?.action === "deleted" && frame.message.messageId) {
            setMessages((current) => current.map((message) => message.id === frame.message.messageId ? { ...message, body: "This message was deleted", deletedAt: frame.message.deletedAt || new Date().toISOString() } : message));
          }
          if (frame?.type === "chat:message" && frame.message?.id) {
            setMessages((current) => activeIdRef.current === frame.message.threadId ? mergeMessages(current, [frame.message as ChatMessage]) : current);
          }
        } catch { /* ignore malformed realtime frames */ }
      };
    };
    connect();
    return () => { closed = true; if (retry) window.clearTimeout(retry); socket?.close(); };
  }, [user?.id]);

  /* Data loading */
  const loadThreads = useCallback(async () => {
    try {
      const res = await chatApi.threads();
      setThreads(toList<Thread>(res));
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err.response?.data?.message || "Chat could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void loadThreads());
    chatApi
      .teammates({ limit: 1 })
      .then((res) => setWorkspaceSize(metaOf(res).total))
      .catch(() => undefined);
    const interval = window.setInterval(loadThreads, 20000);
    return () => window.clearInterval(interval);
  }, [loadThreads]);

  const openThread = useCallback(async (threadId: string) => {
    activeIdRef.current = threadId;
    setActiveId(threadId);
    setMessages([]);
    setMsgPage(1);
    setMsgTotalPages(1);
    stickToBottom.current = true;
    setLoadingMessages(true);
    try {
      const res = await chatApi.messages(threadId, { page: 1, limit: MESSAGE_PAGE_SIZE });
      if (activeIdRef.current !== threadId) return;
      setMessages(toList<ChatMessage>(res));
      setMsgTotalPages(metaOf(res).totalPages);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Messages could not be loaded.");
    } finally {
      if (activeIdRef.current === threadId) setLoadingMessages(false);
      setTimeout(() => composerRef.current?.focus(), 80);
    }
  }, []);

  const loadOlder = async () => {
    if (!activeId || loadingOlder || msgPage >= msgTotalPages) return;
    const el = scrollRef.current;
    setLoadingOlder(true);
    try {
      const next = msgPage + 1;
      const res = await chatApi.messages(activeId, { page: next, limit: MESSAGE_PAGE_SIZE });
      if (el) prependAnchor.current = el.scrollHeight - el.scrollTop;
      setMessages((current) => mergeMessages(current, toList<ChatMessage>(res)));
      setMsgPage(next);
      setMsgTotalPages(metaOf(res).totalPages);
    } catch {
      toast.error("Earlier messages could not be loaded.");
    } finally {
      setLoadingOlder(false);
    }
  };

  // Poll only the newest page and merge, so loaded history is never discarded.
  useEffect(() => {
    if (!activeId) return undefined;
    const interval = window.setInterval(() => {
      chatApi
        .messages(activeId, { page: 1, limit: MESSAGE_PAGE_SIZE })
        .then((res) => {
          if (activeIdRef.current !== activeId) return;
          setMessages((current) => mergeMessages(current, toList<ChatMessage>(res)));
        })
        .catch(() => undefined);
    }, 6000);
    return () => window.clearInterval(interval);
  }, [activeId]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (prependAnchor.current !== null) {
      el.scrollTop = el.scrollHeight - prependAnchor.current;
      prependAnchor.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loadingMessages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  /* Derived lists */
  const sortedThreads = useMemo(() => {
    // Collapse duplicate channel titles, keep the most recently active copy.
    const seen = new Map<string, Thread>();
    const stamp = (t: Thread) => new Date(t.updatedAt || t.createdAt || 0).getTime();
    for (const t of threads) {
      if (!t?.id) continue;
      const key = t.isDirect ? `dm-${t.id}` : `ch-${(t.title || "").toLowerCase().trim()}`;
      const prev = seen.get(key);
      if (!prev || stamp(t) > stamp(prev)) seen.set(key, t);
    }
    return [...seen.values()].sort((a, b) => stamp(b) - stamp(a));
  }, [threads]);

  const otherMember = useCallback(
    (t: Thread) => t.members?.find((m) => (m.user?.id || m.userId) !== me)?.user || null,
    [me],
  );

  const describe = useCallback(
    (t: Thread) => {
      if (!t.isDirect) {
        const count = t.members?.length || 0;
        return { title: t.title || "General", subtitle: `${count} ${count === 1 ? "member" : "members"}`, channel: true };
      }
      const other = otherMember(t);
      return { title: personName(other), subtitle: roleLabel(other?.role) || other?.email || "Direct message", channel: false };
    },
    [otherMember],
  );

  const q = query.trim().toLowerCase();
  const channels = sortedThreads.filter((t) => !t.isDirect && (!q || (t.title || "").toLowerCase().includes(q)));
  const directs = sortedThreads.filter((t) => t.isDirect && (!q || describe(t).title.toLowerCase().includes(q)));
  const channelCount = sortedThreads.filter((t) => !t.isDirect).length;
  const directCount = sortedThreads.filter((t) => t.isDirect).length;

  const activeThread = sortedThreads.find((t) => t.id === activeId) || null;
  const activeInfo = activeThread ? describe(activeThread) : null;

  const renameActiveChannel = (title: string) => {
    if (!activeId) return;
    setThreads((current) => current.map((thread) => thread.id === activeId ? { ...thread, title } : thread));
  };

  const removeActiveChannel = () => {
    if (!activeId) return;
    setThreads((current) => current.filter((thread) => thread.id !== activeId));
    activeIdRef.current = null;
    setActiveId(null);
    setProfileOpen(false);
    void loadThreads();
  };

  /* Actions */
  const startDirect = async (person: Person) => {
    const existing = sortedThreads.find((t) => t.isDirect && t.members?.some((m) => (m.user?.id || m.userId) === person.id));
    if (existing) {
      setQuery("");
      void openThread(existing.id);
      return;
    }
    try {
      const res = await chatApi.open(person.id);
      const thread = res?.data;
      if (thread?.id) {
        await loadThreads();
        setQuery("");
        void openThread(thread.id);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || `Could not open a chat with ${personName(person)}.`);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!activeId || !text || sending) return;
    setSending(true);
    try {
      const res = await chatApi.send(activeId, text);
      setDraft("");
      stickToBottom.current = true;
      if (res?.data) setMessages((current) => mergeMessages(current, [res.data as ChatMessage]));
      setThreads((current) => current.map((t) => (t.id === activeId ? { ...t, updatedAt: new Date().toISOString() } : t)));
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Message could not be sent.");
    } finally {
      setSending(false);
      composerRef.current?.focus();
    }
  };

  const deleteMessage = async (messageId: string) => {
    if (!activeId || !window.confirm("Delete this message for everyone?")) return;
    try {
      await chatApi.deleteMessage(activeId, messageId);
      setMessages((current) => current.map((message) => message.id === messageId ? { ...message, body: "This message was deleted", deletedAt: new Date().toISOString() } : message));
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Message could not be deleted.");
    }
  };

  const clearChat = async () => {
    if (!activeId || !window.confirm("Clear this chat from your account? Other members will keep their messages.")) return;
    try {
      await chatApi.clear(activeId);
      setMessages([]);
      setChatActionsOpen(false);
      toast.success("Chat cleared");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Chat could not be cleared.");
    }
  };

  const onComposerKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const addEmoji = () => {
    setDraft((current) => `${current}${current ? " " : ""}😊`.slice(0, MAX_MESSAGE_LENGTH));
    composerRef.current?.focus();
  };

  // Grow the composer with its content, up to five lines.
  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draft]);

  /* Rows for the conversation: day separators + grouped senders */
  const rows = useMemo(() => {
    const out: Array<{ kind: "day"; key: string; label: string } | { kind: "msg"; key: string; msg: ChatMessage; own: boolean; showSender: boolean }> = [];
    let lastDay = "";
    let lastSender = "";
    let lastTime = 0;
    for (const msg of messages) {
      const day = new Date(msg.createdAt).toDateString();
      const sender = msg.senderUserId || msg.sender?.id || "";
      const at = new Date(msg.createdAt).getTime();
      if (day !== lastDay) {
        out.push({ kind: "day", key: `day-${day}`, label: dayLabel(msg.createdAt) });
        lastDay = day;
        lastSender = "";
      }
      const showSender = sender !== lastSender || at - lastTime > 5 * 60 * 1000;
      out.push({ kind: "msg", key: msg.id, msg, own: sender === me, showSender });
      lastSender = sender;
      lastTime = at;
    }
    return out;
  }, [messages, me]);

  /* ── Render ─────────────────────────────────────────────────────────── */

  const searching = debouncedQuery.length >= 2;
  const showChannels = tab !== "DIRECT";
  const showDirects = tab !== "CHANNELS";

  const threadRow = (t: Thread) => {
    const info = describe(t);
    const last = t.messages?.[0];
    const isActive = t.id === activeId;
    const preview = last ? `${last.senderUserId === me ? "You: " : ""}${last.body}` : info.subtitle;
    return (
      <li key={t.id}>
        <button
          type="button"
          onClick={() => void openThread(t.id)}
          aria-current={isActive ? "true" : undefined}
          className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 ${
            isActive ? "bg-indigo-50 ring-1 ring-indigo-100" : "hover:bg-slate-50"
          }`}
        >
          <span className="relative"><Avatar label={info.title} avatarUrl={t.avatarUrl} channel={info.channel} />{!info.channel && onlineUsers.has(otherMember(t)?.id || "") && <span aria-label="Online" className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className={`truncate text-sm ${isActive ? "font-bold text-indigo-950" : "font-semibold text-slate-900"}`}>
                {info.channel ? `# ${info.title}` : info.title}
              </span>
              <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{listStamp(last?.createdAt || t.updatedAt)}</span>
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-600"><span className="truncate">{preview}</span>{!info.channel && onlineUsers.has(otherMember(t)?.id || "") && <span className="shrink-0 text-[10px] font-semibold text-emerald-600">Online</span>}</span>
          </span>
        </button>
      </li>
    );
  };

  const sectionTitle = (text: string, action?: React.ReactNode) => (
    <div className="flex items-center justify-between px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
      <span>{text}</span>
      {action}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-[-0.03em] text-slate-950">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/20"><MessageSquare aria-hidden="true" className="h-5 w-5" /></span>
            Team chat
          </h1>
          <p className="mt-1 text-sm text-slate-600">One calm place for quick decisions and team context.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm sm:flex">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> {onlineUsers.size || 0} online now
          </div>
          {canCreateChannel && <button
          type="button"
          onClick={() => setChannelOpen(true)}
          className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <Plus className="h-4 w-4" />
          New channel
          </button>}
        </div>
      </div>

      <div className="grid h-[calc(100dvh-210px)] min-h-[560px] overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-[0_28px_80px_-38px_rgba(15,23,42,0.45)] md:grid-cols-[340px_minmax(0,1fr)]">
        {/* Sidebar */}
        <aside className={`min-h-0 flex-col border-r border-slate-100 bg-white ${activeId ? "hidden md:flex" : "flex"}`} aria-label="Conversations">
          <div className="shrink-0 space-y-3 border-b border-slate-100 bg-gradient-to-b from-white to-slate-50/70 p-4">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={workspaceSize ? `Search ${workspaceSize.toLocaleString("en-IN")} people and channels` : "Search people and channels"}
                aria-label="Search people and channels"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-500 transition focus:border-indigo-300 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-50"
              />
            </div>
            <div role="tablist" aria-label="Conversation type" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              {(
                [
                  { key: "ALL", label: "All" },
                  { key: "CHANNELS", label: `Channels ${channelCount}` },
                  { key: "DIRECT", label: `Direct ${directCount}` },
                ] as const
              ).map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={tab === t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`rounded-lg py-1.5 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                    tab === t.key ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
            {loading ? (
              <div aria-busy="true" aria-label="Loading conversations" className="space-y-2 p-2">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-2xl p-2.5">
                    <div className="h-10 w-10 animate-pulse rounded-xl bg-slate-100" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" />
                      <div className="h-2.5 w-full animate-pulse rounded bg-slate-50" />
                    </div>
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div className="m-3 rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-800">
                <p>{loadError}</p>
                <button type="button" onClick={() => void loadThreads()} className="mt-2 font-bold underline">
                  Try again
                </button>
              </div>
            ) : (
              <>
                {showChannels && (
                  <>
                    {sectionTitle(
                      "Channels",
                      canCreateChannel ? (
                        <button
                          type="button"
                          onClick={() => setChannelOpen(true)}
                          aria-label="Create channel"
                          className="rounded-md p-1 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      ) : undefined,
                    )}
                    {channels.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-slate-500">{q ? "No channels match." : canCreateChannel ? "No channels yet. Create one for a team or project." : "No channels yet. Admins and HR can create one for your team."}</p>
                    ) : (
                      <ul className="space-y-0.5">{channels.map(threadRow)}</ul>
                    )}
                  </>
                )}

                {showDirects && (
                  <>
                    {sectionTitle(searching ? "Conversations" : "Recent")}
                    {directs.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-slate-500">
                        {q ? "No conversations match." : "No direct messages yet. Search for someone above to start one."}
                      </p>
                    ) : (
                      <ul className="space-y-0.5">{directs.map(threadRow)}</ul>
                    )}
                  </>
                )}

                {searching && (
                  <>
                    {sectionTitle("People")}
                    {peopleSearch.loading && peopleSearch.people.length === 0 ? (
                      <div className="flex items-center gap-2 px-3 py-3 text-xs text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching
                      </div>
                    ) : peopleSearch.people.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-slate-500">No one matches &ldquo;{debouncedQuery}&rdquo;.</p>
                    ) : (
                      <ul className="space-y-0.5">
                        {peopleSearch.people.map((p) => (
                          <li key={p.id}>
                            <button
                              type="button"
                              onClick={() => void startDirect(p)}
                              className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
                            >
                              <span className="relative"><Avatar label={personName(p)} />{onlineUsers.has(p.id) && <span aria-label="Online" className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />}</span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-slate-900">{personName(p)}</span>
                                <span className="block truncate text-xs text-slate-600">
                                  {[roleLabel(p.role), p.employee?.employeeCode].filter(Boolean).join(" · ")}
                                </span>
                              </span>
                              <span className="shrink-0 text-[11px] font-bold text-indigo-600">Message</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {peopleSearch.hasMore && (
                      <button
                        type="button"
                        onClick={() => void peopleSearch.loadMore()}
                        disabled={peopleSearch.loading}
                        className="mx-3 mt-2 w-[calc(100%-1.5rem)] rounded-xl border border-slate-200 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                      >
                        {peopleSearch.loading ? "Loading" : "Show more people"}
                      </button>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </aside>

        {/* Conversation */}
        <section className={`min-h-0 min-w-0 flex-col bg-slate-50/60 ${activeId ? "flex" : "hidden md:flex"}`} aria-label="Conversation">
          {!activeThread && !loadingMessages ? (
            <div className="m-auto max-w-sm px-6 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200">
                <MessageSquare aria-hidden="true" className="h-6 w-6" />
              </span>
              <h2 className="mt-4 font-serif text-xl font-semibold text-slate-950">Pick a conversation</h2>
              <p className="mt-1.5 text-sm leading-6 text-slate-600">
                Choose a channel or recent chat on the left, or search for any teammate to start a new one.
              </p>
              {canCreateChannel && <button
                type="button"
                onClick={() => setChannelOpen(true)}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50"
              >
                <Plus className="h-4 w-4" /> Create a channel
              </button>}
            </div>
          ) : (
            <>
              <header className="flex shrink-0 items-center gap-3 border-b border-slate-100 bg-white px-4 py-3 sm:px-5">
                <button
                  type="button"
                  onClick={() => {
                    activeIdRef.current = null;
                    setActiveId(null);
                  }}
                  aria-label="Back to conversations"
                  className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 md:hidden"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <span className="relative">{activeInfo && <Avatar label={activeInfo.title} avatarUrl={activeThread?.avatarUrl} channel={activeInfo.channel} size="lg" />}{activeInfo && !activeInfo.channel && onlineUsers.has(otherMember(activeThread!)?.id || "") && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />}</span>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold text-slate-950">
                    {activeInfo?.channel ? `# ${activeInfo.title}` : activeInfo?.title}
                  </h2>
                  <p className="flex items-center gap-1.5 truncate text-xs text-slate-600">
                    {activeInfo?.channel && <Users aria-hidden="true" className="h-3 w-3" />}
                    {activeInfo?.subtitle}
                    {activeInfo?.channel && activeThread?.members && activeThread.members.length > 0 && (
                      <span className="truncate text-slate-500">
                        · {activeThread.members.slice(0, 3).map((m) => personName(m.user).split(" ")[0]).join(", ")}
                        {activeThread.members.length > 3 ? ` +${activeThread.members.length - 3}` : ""}
                      </span>
                    )}
                    {activeInfo && !activeInfo.channel && onlineUsers.has(otherMember(activeThread!)?.id || "") && <span className="font-semibold text-emerald-600">· Online</span>}
                    {activeInfo?.channel && activeThread?.members && <span className="font-semibold text-emerald-600">· {activeThread.members.filter((member) => onlineUsers.has(member.user?.id || member.userId || "")).length} online</span>}
                  </p>
                </div>
                {activeThread && <div className="relative ml-auto flex items-center gap-2"><button type="button" onClick={() => setProfileOpen(true)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700" title="View conversation profile"><Info className="h-4 w-4" /> <span className="hidden sm:inline">Profile</span></button><button type="button" onClick={() => setChatActionsOpen((open) => !open)} aria-label="Chat actions" className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-sm hover:bg-slate-50"><MoreVertical className="h-4 w-4" /></button>{chatActionsOpen && <div className="absolute right-0 top-11 z-20 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"><button type="button" onClick={() => void clearChat()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"><Eraser className="h-3.5 w-3.5 text-slate-500" /> Clear chat</button></div>}</div>}
              </header>

              <div ref={scrollRef} onScroll={onScroll} role="log" aria-live="polite" aria-label="Messages" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
                {loadingMessages ? (
                  <div className="space-y-4" aria-busy="true">
                    {[false, true, false, false, true].map((own, i) => (
                      <div key={i} className={`flex ${own ? "justify-end" : ""}`}>
                        <div className={`h-10 animate-pulse rounded-2xl bg-slate-200/70 ${own ? "w-1/3" : "w-1/2"}`} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    {msgPage < msgTotalPages && (
                      <div className="mb-4 text-center">
                        <button
                          type="button"
                          onClick={() => void loadOlder()}
                          disabled={loadingOlder}
                          className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60"
                        >
                          {loadingOlder ? "Loading" : "Load earlier messages"}
                        </button>
                      </div>
                    )}
                    {rows.length === 0 ? (
                      <p className="mt-16 text-center text-sm text-slate-600">No messages yet. Say hello.</p>
                    ) : (
                      <ul className="space-y-0.5">
                        {rows.map((row) =>
                          row.kind === "day" ? (
                            <li key={row.key} className="flex justify-center py-3">
                              <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-600 shadow-xs ring-1 ring-slate-200">{row.label}</span>
                            </li>
                          ) : (
                            <li key={row.key} className={`flex ${row.own ? "justify-end" : "justify-start"} ${row.showSender ? "pt-3" : ""}`}>
                              <div className={`max-w-[78%] ${row.own ? "items-end" : "items-start"} flex flex-col`}>
                                {row.showSender && !row.own && activeInfo?.channel && (
                                  <span className="mb-1 px-1 text-[11px] font-bold text-slate-600">{personName(row.msg.sender)}</span>
                                )}
                                <div className="group/message relative">
                                <div
                                  className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-6 ${
                                    row.msg.deletedAt
                                      ? "rounded-bl-md border border-slate-200 bg-slate-100 italic text-slate-500"
                                      : row.own
                                      ? "keep-white rounded-br-md bg-indigo-600 shadow-sm shadow-indigo-600/20"
                                      : "rounded-bl-md border border-slate-200 bg-white text-slate-900 shadow-xs"
                                  }`}
                                >
                                  {row.msg.body}
                                </div>
                                {!row.msg.deletedAt && (row.own || canManageChannel) && <button type="button" onClick={() => void deleteMessage(row.msg.id)} aria-label="Delete message" title="Delete message" className="absolute -right-8 top-1 hidden rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 group-hover/message:block"><Trash2 className="h-3.5 w-3.5" /></button>}
                                </div>
                                {row.showSender && <span className="mt-1 px-1 text-[10px] tabular-nums text-slate-500">{timeOf(row.msg.createdAt)}</span>}
                              </div>
                            </li>
                          ),
                        )}
                      </ul>
                    )}
                  </>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
                className="shrink-0 border-t border-slate-100 bg-white p-3 sm:p-4"
              >
                <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2 transition focus-within:border-indigo-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-50">
                  <label htmlFor="chat-composer" className="sr-only">
                    Message
                  </label>
                  <textarea
                    id="chat-composer"
                    ref={composerRef}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value.slice(0, MAX_MESSAGE_LENGTH))}
                    onKeyDown={onComposerKey}
                    rows={1}
                    placeholder={activeInfo ? `Message ${activeInfo.channel ? "#" : ""}${activeInfo.title}` : "Write a message"}
                    className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-slate-900 placeholder-slate-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addEmoji}
                    aria-label="Add emoji"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600"
                  >
                    <Smile className="h-4 w-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    aria-label="Send message"
                    className="keep-white flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 shadow-md shadow-indigo-600/25 transition hover:bg-indigo-500 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-40 disabled:shadow-none"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1.5 flex justify-between px-2 text-[11px] text-slate-500">
                  <span>Enter to send · Shift+Enter for a new line</span>
                  {draft.length > MAX_MESSAGE_LENGTH - 500 && <span className="tabular-nums">{draft.length}/{MAX_MESSAGE_LENGTH}</span>}
                </p>
              </form>
            </>
          )}
        </section>
      </div>

      {channelOpen && canCreateChannel && (
        <NewChannelModal
          onClose={() => setChannelOpen(false)}
          onCreated={async (threadId) => {
            setChannelOpen(false);
            await loadThreads();
            void openThread(threadId);
          }}
        />
      )}
      {profileOpen && activeThread && (
        <ChannelProfilePanel
          thread={activeThread}
          canManage={canManageChannel}
          onClose={() => setProfileOpen(false)}
          onUpdated={renameActiveChannel}
          onAvatarUpdated={(avatarUrl) => setThreads((current) => current.map((thread) => thread.id === activeId ? { ...thread, avatarUrl } : thread))}
          onDeleted={removeActiveChannel}
          profilePerson={activeThread.isDirect ? otherMember(activeThread) : null}
        />
      )}
    </div>
  );
}

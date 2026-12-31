"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Bot, Copy, Headset, Maximize2, MessageCircle, MessageSquare, Plus, Send, Sparkles, ThumbsDown, ThumbsUp, Trash2, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { aiApi, supportApi, type AssistantChatBody } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useAssistantContext } from "@/lib/assistantContext";
import AssistantMarkdown from "./AssistantMarkdown";
import { ActionResultBadge, InsightCard, PendingActionCard, type ActionResult, type Insight, type PendingAction } from "./AssistantCards";

type Message = {
  id?: string;
  role: "user" | "assistant";
  content: string;
  insights?: Insight[];
  pendingAction?: PendingAction;
  actionResult?: ActionResult;
  feedback?: "UP" | "DOWN" | null;
  choices?: string[];
  streaming?: boolean;
  status?: string;
  offerExpert?: boolean;
  ticket?: { id: string; reference: string };
};
type AssistantStatus = { enabled: boolean; providerConfigured: boolean; model: string; timeoutMs: number; canViewInsights?: boolean };
type ConversationSummary = { id: string; title?: string | null; updatedAt: string };

const WELCOME: Message = { role: "assistant", content: "Hello! I'm your Clocked AI Assistant. I can answer questions about attendance, leave, payroll, policies and reports, and prepare requests for you to confirm. How can I help?" };
const TEAM_ROLES = ["MANAGER", "HR", "COMPANY_ADMIN", "SUPER_ADMIN"];
const SALARY_ROLES = ["HR", "COMPANY_ADMIN", "SUPER_ADMIN"];
const CONTINUE_OPTIONS = ["Show my last punch in and punch out", "Show today's attendance summary", "Show pending approvals", "How many leaves are remaining?"];
const needsContinuation = (content: string) => /couldn't find enough verified information|could not answer|temporarily unavailable|not configured|provider.*unavailable/i.test(content);
const asksForExpert = (text: string) => /\b(talk|chat|speak|connect)( me)? (to|with) (an? |the )?(human|person|someone|expert|agent|support|customer care)\b/i.test(text);
const promptLibrary = ["Give me today's exception briefing", "What is my attendance status?", "How many leaves are remaining?", "Why is my punch-in not working?", "Show my punch in and punch out today", "Show yesterday's attendance", "Where do I apply for a shoot request?", "Show all pending approvals", "Apply casual leave from 2026-12-21 to 2026-12-22 for personal work", "Apply permission tomorrow for 2 hours for bank work", "Request work from home tomorrow", "I forgot to punch out yesterday, correct it to 18:30", "Request overtime today from 19:00 to 21:00", "Claim 450 travel expense for a client visit today", "Cancel my pending leave request", "What are my total working hours this month?", "Explain my salary deductions", "What is the company leave policy?", "Compare attendance this month with last month", "Explain this report", "Run a payroll pre-check for this month", "Overtime by department this month", "Who is absent today?", "Who is on leave today?"];

function suggestionsFor(pathname: string, role: string, employeeName?: string): string[] {
  const team = TEAM_ROLES.includes(role);
  if (employeeName && team) return [`Summarise ${employeeName}'s attendance and leave`, `Show ${employeeName}'s punch times today`, `Show ${employeeName}'s leave history`];
  if (pathname.startsWith("/workforce-kpi") || pathname.startsWith("/reports")) return team ? ["Explain this report", "Compare attendance with last month", "Who needs attention this month?", "Overtime by department this month"] : ["What is my attendance status?"];
  if (pathname.startsWith("/payroll")) return SALARY_ROLES.includes(role) ? ["Run a payroll pre-check for this month", "Overtime by department this month", "Explain my salary deductions"] : ["Explain my salary deductions", "How do I download my payslip?"];
  if (pathname.startsWith("/leaves")) return team ? ["Who is on leave today?", "Show pending leave approvals", "How many leaves are remaining?"] : ["How many leaves are remaining?", "Apply casual leave for tomorrow", "Cancel my pending leave request"];
  if (pathname.startsWith("/attendance")) return ["What is my attendance status?", "Show my punch in and punch out today", "I forgot to punch out yesterday"];
  if (pathname.startsWith("/approvals")) return ["Show all pending approvals", "Show pending leave approvals"];
  if (pathname.startsWith("/expenses")) return ["Claim a travel expense", "Where do I attach a receipt?"];
  if (pathname.startsWith("/overtime")) return ["Request overtime today from 19:00 to 21:00", "Show my overtime requests"];
  return team ? ["Give me today's exception briefing", "Who is absent today?", "Show all pending approvals", "Compare attendance with last month"] : ["What is my attendance status?", "How many leaves are remaining?", "Request work from home tomorrow", "Explain my salary deductions"];
}

const errorText = (error: any) => error?.response?.data?.message || error?.message || "The assistant is temporarily unavailable. Please try again.";

export default function AssistantWidget() {
  const pathname = usePathname() || "/";
  const fullScreen = pathname === "/assistant";
  const { role } = useAuth();
  const pageContext = useAssistantContext();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [conversationId, setConversationId] = useState<string>();
  const [serviceStatus, setServiceStatus] = useState<AssistantStatus>();
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [history, setHistory] = useState<ConversationSummary[]>([]);
  const [noteFor, setNoteFor] = useState<string>();
  const [note, setNote] = useState("");
  const [escalating, setEscalating] = useState(false);
  const hydratedHistory = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const visible = open || fullScreen;
  const currentRole = String(role || "");

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, open]);
  useEffect(() => {
    if (!visible) return;
    void aiApi.status().then((response) => setServiceStatus(response.data)).catch(() => setServiceStatus(undefined));
  }, [visible]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const loadHistory = useCallback(async () => {
    try {
      const response = await aiApi.conversations();
      const rows: ConversationSummary[] = response.data || [];
      setHistory(rows);
      return rows;
    } catch { return []; }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setLoadingHistory(true);
    try {
      const conversation = await aiApi.messages(id);
      const restored = (conversation.data?.messages || []).filter((item: any) => item.role === "user" || item.role === "assistant") as Message[];
      setConversationId(id);
      setMessages(restored.length ? restored : [WELCOME]);
    } catch (error) {
      toast.error(errorText(error));
    } finally { setLoadingHistory(false); }
  }, []);

  useEffect(() => {
    if (!visible || hydratedHistory.current) return;
    hydratedHistory.current = true;
    void loadHistory().then((rows) => { if (rows[0]?.id) void openConversation(rows[0].id); });
  }, [visible, loadHistory, openConversation]);

  const updateLast = (patch: (message: Message) => Message) => setMessages((list) => {
    const next = [...list];
    for (let i = next.length - 1; i >= 0; i -= 1) if (next[i].streaming) { next[i] = patch(next[i]); return next; }
    return next;
  });

  const send = async (value = draft) => {
    const text = value.trim();
    if (!text || busy) return;
    setDraft("");
    setMessages((list) => [...list, { role: "user", content: text }, { role: "assistant", content: "", streaming: true, status: "Thinking…" }]);
    setBusy(true);
    const team = TEAM_ROLES.includes(currentRole);
    const body: AssistantChatBody = {
      message: text,
      conversationId,
      selectedEmployeeId: team ? pageContext.employeeId : undefined,
      pageContext: { page: pathname, view: pageContext.view, from: pageContext.from, to: pageContext.to, employeeId: team ? pageContext.employeeId : undefined, employeeName: team ? pageContext.employeeName : undefined },
    };
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      let result: any;
      try {
        result = await aiApi.chatStream(body, (event) => {
          if (event.type === "status") updateLast((m) => ({ ...m, status: event.text }));
          else if (event.type === "delta") updateLast((m) => ({ ...m, content: m.content + (event.text || ""), status: undefined }));
          else if (event.type === "reset") updateLast((m) => ({ ...m, content: "" }));
        }, controller.signal);
      } catch (error: any) {
        if (!error?.fallback) throw error;
        // The stream could not start (for example an expired session): the
        // axios client refreshes the token and retries as a normal request.
        result = (await aiApi.chat(text, conversationId, body.selectedEmployeeId, body.pageContext)).data;
      }
      setConversationId(result?.conversationId);
      const message: Message = result?.message || { role: "assistant", content: "I could not answer that." };
      updateLast(() => ({ ...message, role: "assistant", choices: needsContinuation(message.content) ? CONTINUE_OPTIONS : undefined }));
      if (fullScreen) void loadHistory();
    } catch (error: any) {
      if (controller.signal.aborted) return;
      updateLast(() => ({ role: "assistant", content: errorText(error), offerExpert: true, choices: error?.status === 429 ? undefined : CONTINUE_OPTIONS }));
    } finally { setBusy(false); }
  };

  const appendServerMessages = (userText: string | null, message: Message) => setMessages((list) => [...list, ...(userText ? [{ role: "user" as const, content: userText }] : []), { ...message, role: "assistant" }]);
  const closeAction = (token: string) => setMessages((list) => list.map((m) => (m.pendingAction?.token === token ? { ...m, pendingAction: { ...m.pendingAction, status: "CLOSED" } } : m)));

  const confirmAction = async (action: PendingAction) => {
    if (!conversationId) return;
    try {
      const response = await aiApi.confirmAction(conversationId, action.token);
      closeAction(action.token);
      appendServerMessages(`Confirm: ${action.title}`, response.data.message);
      if (response.data.message?.actionResult?.status === "DONE") toast.success(response.data.message.content.replace(/^Done — /, ""));
    } catch (error) {
      closeAction(action.token);
      toast.error(errorText(error));
    }
  };

  const cancelAction = async (action: PendingAction) => {
    if (!conversationId) return;
    try {
      const response = await aiApi.cancelAction(conversationId, action.token);
      closeAction(action.token);
      appendServerMessages(`Cancel: ${action.title}`, response.data.message);
    } catch (error) {
      closeAction(action.token);
      toast.error(errorText(error));
    }
  };

  const prepareApproval = async (args: { type: string; requestId: string; status: "APPROVED" | "REJECTED"; reviewNote?: string }) => {
    try {
      const response = await aiApi.prepareAction(conversationId, "reviewApproval", args);
      setConversationId(response.data.conversationId);
      appendServerMessages(response.data.message?.pendingAction?.title || "Review request", response.data.message);
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const rate = async (message: Message, rating: "UP" | "DOWN", withNote?: string) => {
    if (!message.id) return;
    const next = message.feedback === rating && !withNote ? "NONE" : rating;
    try {
      await aiApi.feedback(message.id, next, withNote);
      setMessages((list) => list.map((m) => (m.id === message.id ? { ...m, feedback: next === "NONE" ? null : next } : m)));
      if (next === "DOWN" && !withNote) { setNoteFor(message.id); setNote(""); }
      if (withNote) { setNoteFor(undefined); toast.success("Thanks — this helps us improve the assistant."); }
    } catch (error) { toast.error(errorText(error)); }
  };

  // Only the user's own questions go on the ticket: answers can hold salary or
  // team data, and managers can read the organisation's support queue.
  const chatWithExpert = async () => {
    const questions = messages.filter((m) => m.role === "user").map((m) => m.content).slice(-5);
    setEscalating(true);
    try {
      const response = await supportApi.create({
        subject: `Assistant help: ${questions[questions.length - 1] || "I need to talk to someone"}`.slice(0, 160),
        description: `The AI Assistant could not resolve this. Recent questions:\n${questions.map((q) => `- ${q}`).join("\n")}`.slice(0, 5000),
        category: "CHAT",
        priority: "NORMAL",
        sourcePage: pathname,
        metadata: { conversationId },
      });
      const ticket = response.data;
      setMessages((list) => [...list, { role: "assistant", content: `I've sent your questions to the support team (${ticket.reference}). They'll reply on the ticket and you'll get a notification.`, ticket: { id: ticket.id, reference: ticket.reference } }]);
    } catch (error) {
      toast.error(errorText(error));
    } finally { setEscalating(false); }
  };

  const newConversation = () => { abortRef.current?.abort(); hydratedHistory.current = true; setBusy(false); setConversationId(undefined); setMessages([{ role: "assistant", content: "New conversation started. What would you like to know?" }]); };
  const removeConversation = async (id: string) => {
    try {
      await aiApi.removeConversation(id);
      setHistory((rows) => rows.filter((row) => row.id !== id));
      if (id === conversationId) newConversation();
    } catch (error) { toast.error(errorText(error)); }
  };

  const suggestions = useMemo(() => suggestionsFor(pathname, currentRole, pageContext.employeeName), [pathname, currentRole, pageContext.employeeName]);
  const autocomplete = draft.trim().length > 1 ? [...suggestions, ...promptLibrary].filter((item, i, all) => all.indexOf(item) === i && item.toLowerCase().includes(draft.trim().toLowerCase())).slice(0, 5) : [];
  const showSuggestions = messages.length <= 1 && !busy;
  const configMissing = serviceStatus && (!serviceStatus.enabled || !serviceStatus.providerConfigured);
  const contextLabel = pageContext.employeeName && TEAM_ROLES.includes(currentRole) ? `Viewing ${pageContext.employeeName}` : pageContext.view ? `Viewing ${pageContext.view}` : null;

  const chatPanel = <section aria-label="Clocked AI Assistant" className={fullScreen ? "flex min-h-0 min-w-0 flex-1 flex-col" : "fixed bottom-24 right-4 z-50 flex h-[min(700px,calc(100dvh-120px))] w-[min(440px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-indigo-100 bg-white shadow-2xl shadow-indigo-950/20"}>
    <header className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-white">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2"><span className="rounded-xl bg-white/15 p-2"><Sparkles className="h-4 w-4" /></span><div className="min-w-0"><p className="text-sm font-bold">Clocked AI Assistant</p><p className="truncate text-[11px] text-indigo-100">{configMissing ? "Configuration required" : contextLabel || "Secure, role-aware HRMS help"}</p></div></div>
        <div className="flex items-center gap-1">
          {serviceStatus?.canViewInsights && <Link href="/assistant/insights" title="AI usage and feedback" className="rounded-lg p-2 hover:bg-white/15"><BarChart3 className="h-4 w-4" /></Link>}
          <button onClick={newConversation} title="New conversation" className="rounded-lg p-2 hover:bg-white/15"><Plus className="h-4 w-4" /></button>
          {!fullScreen && <Link href="/assistant" title="Open full assistant" className="rounded-lg p-2 hover:bg-white/15"><Maximize2 className="h-4 w-4" /></Link>}
          {fullScreen ? <Link href="/dashboard" title="Exit full screen" className="rounded-lg p-2 hover:bg-white/15"><X className="h-4 w-4" /></Link> : <button onClick={() => setOpen(false)} title="Close" className="rounded-lg p-2 hover:bg-white/15"><X className="h-4 w-4" /></button>}
        </div>
      </div>
    </header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
      {loadingHistory && <div className="text-center text-xs text-slate-400">Restoring your conversation…</div>}
      {messages.map((m, i) => <div key={m.id || i} className={`group flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
        <div className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${m.role === "user" ? "whitespace-pre-wrap rounded-br-md bg-indigo-600 text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-700"}`}>
          {m.role === "user" ? m.content : <>
            {m.content ? <AssistantMarkdown content={m.content} /> : null}
            {m.streaming && <div className="flex items-center gap-2 text-xs text-slate-500"><Bot className="h-4 w-4 animate-pulse text-indigo-500" /> {m.status || "Writing…"}</div>}
            {m.insights?.map((insight, index) => <InsightCard key={`${insight.tool}-${index}`} insight={insight} onPrepareApproval={prepareApproval} />)}
            {m.pendingAction && <PendingActionCard action={m.pendingAction} onConfirm={() => confirmAction(m.pendingAction!)} onCancel={() => cancelAction(m.pendingAction!)} />}
            {m.actionResult && <ActionResultBadge result={m.actionResult} />}
            {m.choices && <select defaultValue="" onChange={(event) => { if (event.target.value) void send(event.target.value); }} className="mt-3 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-2 text-xs font-semibold text-indigo-700 outline-none focus:border-indigo-400"><option value="">Continue with…</option>{m.choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}</select>}
            {m.ticket && <a href={`/support?ticket=${m.ticket.id}`} className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"><MessageSquare className="h-3.5 w-3.5" /> Open chat</a>}
            {!m.streaming && i === messages.length - 1 && !m.ticket && (m.offerExpert || m.feedback === "DOWN" || needsContinuation(m.content) || (messages[i - 1]?.role === "user" && asksForExpert(messages[i - 1].content))) && <button type="button" disabled={escalating} onClick={() => void chatWithExpert()} className="mt-2 flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"><Headset className="h-3.5 w-3.5" /> {escalating ? "Connecting…" : "Chat with an expert"}</button>}
            {!m.streaming && m.content && <div className="mt-1.5 flex items-center gap-2 text-[10px] text-slate-400">
              <button onClick={() => navigator.clipboard?.writeText(m.content).then(() => toast.success("Copied"))} className="inline-flex items-center gap-1 opacity-0 transition group-hover:opacity-100 focus:opacity-100"><Copy className="h-3 w-3" /> Copy</button>
              {m.id && <>
                <button aria-label="Helpful" title="Helpful" onClick={() => void rate(m, "UP")} className={`rounded p-0.5 ${m.feedback === "UP" ? "text-emerald-600" : "hover:text-slate-600"}`}><ThumbsUp className="h-3.5 w-3.5" /></button>
                <button aria-label="Not helpful" title="Not helpful" onClick={() => void rate(m, "DOWN")} className={`rounded p-0.5 ${m.feedback === "DOWN" ? "text-rose-600" : "hover:text-slate-600"}`}><ThumbsDown className="h-3.5 w-3.5" /></button>
              </>}
            </div>}
            {noteFor && noteFor === m.id && <form onSubmit={(e) => { e.preventDefault(); void rate(m, "DOWN", note.trim() || undefined); }} className="mt-1.5 flex gap-1"><input autoFocus value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} placeholder="What was wrong? (optional)" className="min-w-0 flex-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] outline-none focus:border-indigo-300" /><button className="rounded-md bg-slate-800 px-2 py-1 text-[11px] font-semibold text-white">Send</button><button type="button" onClick={() => setNoteFor(undefined)} className="px-1 text-slate-400" aria-label="Close"><X className="h-3.5 w-3.5" /></button></form>}
          </>}
        </div>
      </div>)}
      <div ref={endRef} />
    </div>
    {showSuggestions && <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-white px-3 py-3">{suggestions.map((s) => <button key={s} onClick={() => void send(s)} className="rounded-full border border-indigo-100 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50">{s}</button>)}</div>}
    <div className="relative border-t border-slate-200 bg-white">
      {autocomplete.length > 0 && <div className="absolute bottom-full left-3 right-3 z-10 overflow-hidden rounded-2xl border border-indigo-100 bg-white p-1 shadow-xl shadow-slate-900/10">{autocomplete.map((item) => <button key={item} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setDraft(item)} className="block w-full rounded-xl px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-700">{item}</button>)}</div>}
      <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex items-end gap-2 p-3"><textarea value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 4000))} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} rows={1} placeholder="Ask about your HRMS…" aria-label="Message" className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /><button disabled={busy || !draft.trim()} aria-label="Send" className="rounded-xl bg-indigo-600 p-3 text-white disabled:opacity-40"><Send className="h-4 w-4" /></button></form>
    </div>
  </section>;

  return <>
    {fullScreen && <div className="absolute inset-0 z-40 flex min-h-full w-full overflow-hidden bg-white">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-50 md:flex" aria-label="Conversations">
        <div className="p-3"><button onClick={newConversation} className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700"><Plus className="h-4 w-4" /> New chat</button></div>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          {!history.length && <p className="px-2 py-4 text-center text-xs text-slate-400">Your conversations appear here.</p>}
          {history.map((row) => <div key={row.id} className={`group flex items-center gap-1 rounded-lg ${row.id === conversationId ? "bg-white shadow-sm" : "hover:bg-white"}`}>
            <button onClick={() => void openConversation(row.id)} className="flex min-w-0 flex-1 items-start gap-2 px-2.5 py-2 text-left"><MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" /><span className="min-w-0"><span className="block truncate text-xs font-semibold text-slate-700">{row.title || "Conversation"}</span><span className="block text-[10px] text-slate-400">{new Date(row.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span></span></button>
            <button onClick={() => void removeConversation(row.id)} title="Delete conversation" aria-label="Delete conversation" className="mr-1 rounded p-1 text-slate-300 opacity-0 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>)}
        </div>
      </aside>
      {chatPanel}
    </div>}
    {!fullScreen && open && chatPanel}
    {!fullScreen && <button title={open ? "Close AI Assistant" : "AI Assistant"} aria-label={open ? "Close Clocked AI Assistant" : "Open Clocked AI Assistant"} onClick={() => setOpen((v) => !v)} className="fixed bottom-5 right-5 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#334b6b] text-white shadow-lg shadow-slate-950/20 transition hover:-translate-y-0.5 hover:bg-[#293e5b] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300">
      {open ? <X className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
    </button>}
  </>;
}

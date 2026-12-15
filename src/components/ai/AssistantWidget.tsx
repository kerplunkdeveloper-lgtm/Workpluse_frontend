"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Copy, Maximize2, MessageCircle, Plus, Send, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { aiApi, attendanceApi } from "@/lib/api";
import { unwrapList } from "@/lib/utils";

type Insight = { tool: string; data: Record<string, any> };
type Message = { role: "user" | "assistant"; content: string; insights?: Insight[]; choices?: string[] };
type AssistantStatus = { enabled: boolean; providerConfigured: boolean; model: string; timeoutMs: number };
const suggestions = ["Give me today's exception briefing", "What is my attendance status?", "How many leaves are remaining?", "Why is my punch-in not working?"];
const promptLibrary = [...suggestions, "Show my last punch in and punch out", "Show yesterday's attendance", "Where do I apply for a shoot request?", "How do I submit a shoot settlement?", "Where can I review leave approvals?", "Show all pending approvals.", "Show pending leave approvals.", "How do I approve one request?", "Apply casual leave from 2026-12-01 to 2026-12-02 for personal work.", "Apply permission on 2026-12-01 for 2 hours for bank work.", "What are my total working hours this month?", "Is my leave approved?", "How do I download my payslip?", "Explain my salary deductions.", "What documents are required for onboarding?", "What is the company leave policy?", "How do I request work from home today?", "How do I review employee documents?", "What are the payroll processing steps?"];
const isTodayAbsentQuestion = (value: string) => /\b(absent|not present|did not come|didn't come)\b/i.test(value) && /\b(today|now|currently)\b/i.test(value) && /\b(who|which|all|list|show|people|employees|everyone|how many)\b/i.test(value);
const localToday = () => {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
};
const CONTINUE_OPTIONS = ["Show my last punch in and punch out", "Show all employees with code, branch, and status", "Show today's absent list", "Show today's attendance summary", "Show pending approvals"];
const needsContinuation = (content: string) => /couldn't find enough verified information|could not answer|temporarily unavailable|not configured|provider.*unavailable/i.test(content);

function InsightCard({ insight }: { insight: Insight }) {
  const data = insight.data || {};
  const employee = data.employee;
  const payroll = data.payslip;
  const summary = data.summary;
  const title = insight.tool.replace(/^get|^search/, "").replace(/([A-Z])/g, " $1").trim();
  if (insight.tool === "getDailyExceptionBriefing") {
    const counts = data.counts || {};
    return <div className="mt-2 rounded-xl border border-amber-100 bg-amber-50/70 p-2.5 text-xs"><p className="mb-1 font-semibold text-amber-900">Human review queue</p><p className="text-slate-700">{counts.total || 0} item(s): {counts.missingPunches || 0} missing punch-out(s), {counts.lateArrivals || 0} late arrival(s), {counts.pendingCorrections || 0} correction(s), {counts.securityReviews || 0} security review(s).</p>{data.items?.slice(0, 3).map((item: any) => <p key={item.sourceId} className="mt-1 text-slate-600">• {item.title}: {item.employee} — {item.nextAction}</p>)}</div>;
  }
  const fields = payroll ? [["Gross", payroll.grossSalary], ["Deductions", payroll.deductionsTotal], ["Net", payroll.netSalary], ["Status", payroll.status]]
    : summary ? [["Present", summary.presentDays], ["Absent", summary.absentDays], ["Late", summary.lateDays], ["Overtime", `${Math.round((summary.overtimeMinutes || 0) / 60 * 10) / 10} h`]]
      : employee ? [["Code", employee.employeeCode], ["Department", employee.department], ["Branch", employee.branch], ["Status", employee.status]] : [];
  if (!fields.length) return null;
  return <div className="mt-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-2.5 text-xs"><p className="mb-1 font-semibold text-indigo-800">{title}</p>{employee?.name && <p className="mb-1 text-slate-600">{employee.name}{data.payrollPeriod ? ` · ${data.payrollPeriod.month}/${data.payrollPeriod.year}` : ""}</p>}<div className="grid grid-cols-2 gap-1.5">{fields.filter(([, value]) => value !== null && value !== undefined).map(([label, value]) => <div key={label} className="rounded-lg bg-white px-2 py-1"><span className="text-slate-400">{label}</span><span className="ml-1 font-semibold text-slate-700">{String(value)}</span></div>)}</div></div>;
}

function ContinueDropdown({ choices, onChoose }: { choices: string[]; onChoose: (value: string) => void }) {
  return <select defaultValue="" onChange={(event) => { if (event.target.value) onChoose(event.target.value); }} className="mt-3 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-2 text-xs font-semibold text-indigo-700 outline-none focus:border-indigo-400">
    <option value="">Continue with…</option>
    {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
  </select>;
}

export default function AssistantWidget() {
  const pathname = usePathname();
  const fullScreen = pathname === "/assistant";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [conversationId, setConversationId] = useState<string>();
  const [serviceStatus, setServiceStatus] = useState<AssistantStatus>();
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", content: "Hello! I am your Clocked AI Assistant. I can help with attendance, leaves, payroll, policies, and HRMS features. How can I help?" }]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const hydratedHistory = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, open]);
  useEffect(() => {
    if (!open && !fullScreen) return;
    void aiApi.status().then((response) => setServiceStatus(response.data)).catch(() => setServiceStatus(undefined));
  }, [open, fullScreen]);
  useEffect(() => {
    if ((!open && !fullScreen) || hydratedHistory.current) return;
    hydratedHistory.current = true;
    setLoadingHistory(true);
    void aiApi.conversations()
      .then(async (response) => {
        const latest = response.data?.[0];
        if (!latest?.id) return;
        const conversation = await aiApi.messages(latest.id);
        const restored = (conversation.data?.messages || [])
          .filter((item: any) => item.role === "user" || item.role === "assistant")
          .map((item: any) => ({ role: item.role, content: item.content } as Message));
        if (restored.length) {
          setConversationId(latest.id);
          setMessages(restored);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingHistory(false));
  }, [open, fullScreen]);

  const send = async (value = draft) => {
    const text = value.trim();
    if (!text || busy) return;
    setDraft("");
    setMessages((m) => [...m, { role: "user", content: text }]);
    setBusy(true);
    try {
      const res = await aiApi.chat(text, conversationId);
      setConversationId(res.data?.conversationId);
      const message = res.data?.message || { role: "assistant", content: "I could not answer that." };
      setMessages((m) => [...m, needsContinuation(message.content) ? { ...message, choices: CONTINUE_OPTIONS } : message]);
    } catch (e: any) {
      if (isTodayAbsentQuestion(text)) {
        try {
          const date = localToday();
          const response = await attendanceApi.getHistory({ from: date, to: date, status: "ABSENT", page: 1, limit: 500 });
          const rows = unwrapList<any>(response);
          const names = rows.map((row) => {
            const employee = row.employee || {};
            const name = `${employee.firstName || "Employee"} ${employee.lastName || ""}`.trim();
            return `${name}${employee.employeeCode ? ` (${employee.employeeCode})` : ""}`;
          });
          const content = names.length ? `Today (${date}): ${names.length} employee(s) are absent. ${names.join(", ")}.` : `Today (${date}): no absent employees were found.`;
          setMessages((m) => [...m, { role: "assistant", content }]);
          return;
        } catch {
          // Fall through to the normal error message below.
        }
      }
      const content = e?.response?.data?.message || "The assistant is temporarily unavailable. Please try again.";
      setMessages((m) => [...m, { role: "assistant", content, choices: CONTINUE_OPTIONS }]);
    } finally { setBusy(false); }
  };

  const clear = () => { hydratedHistory.current = true; setConversationId(undefined); setMessages([{ role: "assistant", content: "New conversation started. What would you like to know?" }]); };
  const autocomplete = draft.trim().length > 0 ? promptLibrary.filter((item) => item.toLowerCase().includes(draft.trim().toLowerCase())).slice(0, 5) : [];

  return <>
    {(open || fullScreen) && <section aria-label="Clocked AI Assistant" className={fullScreen ? "absolute inset-0 z-40 flex min-h-full w-full flex-col overflow-hidden bg-white" : "fixed bottom-24 right-4 z-50 flex h-[min(680px,calc(100dvh-120px))] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-indigo-100 bg-white shadow-2xl shadow-indigo-950/20"}>
      <header className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-white">
        <div className="flex items-center justify-between"><div className="flex items-center gap-2"><span className="rounded-xl bg-white/15 p-2"><Sparkles className="h-4 w-4" /></span><div><p className="text-sm font-bold">Clocked AI Assistant</p><p className="text-[11px] text-indigo-100">{serviceStatus && (!serviceStatus.enabled || !serviceStatus.providerConfigured) ? "Configuration required" : "Secure, role-aware HRMS help"}</p></div></div><div className="flex items-center gap-1"><button onClick={clear} title="New conversation" className="rounded-lg p-2 hover:bg-white/15"><Plus className="h-4 w-4" /></button>{!fullScreen && <Link href="/assistant" title="Open full assistant" className="rounded-lg p-2 hover:bg-white/15"><Maximize2 className="h-4 w-4" /></Link>}{fullScreen ? <Link href="/dashboard" title="Exit full screen" className="rounded-lg p-2 hover:bg-white/15"><X className="h-4 w-4" /></Link> : <button onClick={() => setOpen(false)} title="Close" className="rounded-lg p-2 hover:bg-white/15"><X className="h-4 w-4" /></button>}</div></div>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">{loadingHistory && <div className="text-center text-xs text-slate-400">Restoring your last conversation…</div>}{messages.map((m, i) => <div key={i} className={`group flex ${m.role === "user" ? "justify-end" : "justify-start"}`}><div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${m.role === "user" ? "rounded-br-md bg-indigo-600 text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-700"}`}><div>{m.content}</div>{m.role === "assistant" && m.insights?.map((insight, insightIndex) => <InsightCard key={`${insight.tool}-${insightIndex}`} insight={insight} />)}{m.role === "assistant" && m.choices && <ContinueDropdown choices={m.choices} onChoose={(value) => void send(value)} />}{m.role === "assistant" && <button onClick={() => navigator.clipboard?.writeText(m.content).then(() => toast.success("Copied"))} className="mt-1 hidden items-center gap-1 text-[10px] text-slate-400 group-hover:flex"><Copy className="h-3 w-3" /> Copy</button>}</div></div>)}{busy && <div className="flex items-center gap-2 text-xs text-slate-500"><Bot className="h-4 w-4 text-indigo-500" /> Thinking...</div>}<div ref={endRef} /></div>
      {messages.length === 1 && <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-white px-3 py-3">{suggestions.map((s) => <button key={s} onClick={() => void send(s)} className="rounded-full border border-indigo-100 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50">{s}</button>)}</div>}
      <div className="relative border-t border-slate-200 bg-white">
        {autocomplete.length > 0 && <div className="absolute bottom-full left-3 right-3 z-10 overflow-hidden rounded-2xl border border-indigo-100 bg-white p-1 shadow-xl shadow-slate-900/10">{autocomplete.map((item) => <button key={item} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setDraft(item)} className="block w-full rounded-xl px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-700">{item}</button>)}</div>}
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex items-end gap-2 p-3"><textarea value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 4000))} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} rows={1} placeholder="Ask about your HRMS..." className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /><button disabled={busy || !draft.trim()} className="rounded-xl bg-indigo-600 p-3 text-white disabled:opacity-40"><Send className="h-4 w-4" /></button></form>
      </div>
    </section>}
    {!fullScreen && <button aria-label={open ? "Close Clocked AI Assistant" : "Open Clocked AI Assistant"} onClick={() => setOpen((v) => !v)} className="fixed bottom-5 right-5 z-50 inline-flex h-14 items-center gap-3 rounded-full bg-[#334b6b] px-6 text-white shadow-lg shadow-slate-950/20 transition hover:-translate-y-0.5 hover:bg-[#293e5b] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300">
      {open ? <X className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
      <span className="text-sm font-semibold">{open ? "Close AI Assistant" : "AI Assistant"}</span>
    </button>}
  </>;
}

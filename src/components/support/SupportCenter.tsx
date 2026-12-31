"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileWarning,
  LifeBuoy,
  Loader2,
  MessageCircle,
  MessageSquareText,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Ticket,
  X,
  Zap,
} from "lucide-react";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import { Trash2, Search as SearchIcon, SlidersHorizontal, MapPin as PinIcon, Check as CheckIcon } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { supportApi } from "@/lib/api";
import { Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, ThemeProvider, Typography } from "@mui/material";
import { createTheme } from "@mui/material/styles";

type TicketStatus = "OPEN" | "IN_PROGRESS" | "WAITING_ON_USER" | "RESOLVED" | "CLOSED";
type TicketPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";

interface SupportMessage {
  id: string;
  body: string;
  isInternal?: boolean;
  createdAt: string;
  author?: { id: string; name: string; role?: string; avatarUrl?: string | null } | null;
}

interface SupportTicket {
  id: string;
  reference: string;
  subject: string;
  description?: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  supportTeam?: string | null;
  requestType?: string | null;
  assetType?: string | null;
  expectedDeliveryDate?: string | null;
  sourcePage?: string | null;
  createdAt: string;
  updatedAt: string;
  requester?: { id: string; name: string; email?: string; avatarUrl?: string | null; branch?: { id: string; name: string } | null } | null;
  assignedTo?: { id: string; name: string; email?: string; avatarUrl?: string | null } | null;
  messages?: SupportMessage[];
}

const CATEGORIES = [
  ["BUG", "Bug or broken screen"],
  ["IT_SUPPORT", "IT support & equipment"],
  ["ATTENDANCE", "Attendance or avatar"],
  ["PAYROLL", "Payroll or payslip"],
  ["PROFILE", "Profile or account"],
  ["LEAVE", "Leave or approval"],
  ["EMPLOYEE", "Employee management"],
  ["BILLING", "Billing or subscription"],
  ["OTHER", "Other question"],
] as const;

const QUICK_ISSUES = [
  { icon: FileWarning, tone: "indigo", title: "Something is broken", description: "A page, button, or workflow is not working as expected.", subject: "A screen or workflow is not working", category: "BUG", priority: "NORMAL" as TicketPriority },
  { icon: Clock3, tone: "amber", title: "Attendance issue", description: "Punches, timesheets, or attendance history look wrong.", subject: "Attendance information is incorrect", category: "ATTENDANCE", priority: "HIGH" as TicketPriority },
  { icon: MessageCircle, tone: "violet", title: "Payroll question", description: "Payslips, salary calculations, or payroll records need attention.", subject: "I need help with payroll or payslip", category: "PAYROLL", priority: "NORMAL" as TicketPriority },
  { icon: Ticket, tone: "sky", title: "Request equipment", description: "Ask for a mouse, laptop, replacement, repair, or software. Opens the Equipment & purchase requests tab so you can track approval and delivery.", subject: "I need IT equipment or support", category: "IT_SUPPORT", priority: "NORMAL" as TicketPriority },
] as const;

const FAQS = [
  ["How do I report a bug?", "Select Report an issue, choose Bug or broken screen, explain what you expected and what happened, then submit. The current page and browser details are captured automatically."],
  ["What happens after I submit?", "Your request gets a reference number immediately. HR or an admin can assign it, reply, change the status, and keep the full conversation in one place."],
  ["What priority should I choose?", "Use Normal for everyday help, High when work is blocked, and Urgent only for a major outage affecting multiple people."],
  ["Can I add more information later?", "Yes. Open the ticket from Your requests and reply with screenshots, employee codes, timestamps, or reproduction steps."],
] as const;

const STATUS_META: Record<TicketStatus, { label: string; className: string }> = {
  OPEN: { label: "Open", className: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  IN_PROGRESS: { label: "In progress", className: "bg-amber-50 text-amber-700 ring-amber-200" },
  WAITING_ON_USER: { label: "Waiting for you", className: "bg-sky-50 text-sky-700 ring-sky-200" },
  RESOLVED: { label: "Resolved", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  CLOSED: { label: "Closed", className: "bg-slate-100 text-slate-600 ring-slate-200" },
};

const PRIORITY_META: Record<TicketPriority, { label: string; className: string }> = {
  LOW: { label: "Low", className: "text-slate-500" },
  NORMAL: { label: "Normal", className: "text-indigo-600" },
  HIGH: { label: "High", className: "text-amber-600" },
  URGENT: { label: "Urgent", className: "text-rose-600" },
};

const supportTheme = createTheme({
  palette: { primary: { main: "#4f46e5" }, secondary: { main: "#7c3aed" }, background: { default: "#f8fafc" } },
  shape: { borderRadius: 16 },
  typography: { fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", button: { textTransform: "none", fontWeight: 700 } },
});

const STATUS_TABS: [string, string][] = [["", "All"], ["OPEN", "Open"], ["IN_PROGRESS", "In progress"], ["WAITING_ON_USER", "Waiting"], ["RESOLVED", "Resolved"], ["CLOSED", "Closed"]];
const WORKFLOW_STEPS: [TicketStatus, string][] = [["OPEN", "Open"], ["IN_PROGRESS", "In progress"], ["RESOLVED", "Resolved"], ["CLOSED", "Closed"]];
const stepIndex = (status: TicketStatus) => status === "WAITING_ON_USER" ? 1 : Math.max(0, WORKFLOW_STEPS.findIndex(([value]) => value === status));
const initials = (name?: string) => (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
function Avatar({ name, src, className = "h-9 w-9", dark = false }: { name?: string; src?: string | null; className?: string; dark?: boolean }) {
  const fallback = <span className={`grid shrink-0 place-items-center rounded-full text-[11px] font-bold ${dark ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"} ${className}`}>{initials(name)}</span>;
  return src ? <AuthenticatedImage src={src} alt={name || "User"} className={`shrink-0 rounded-full object-cover ${className}`} fallback={fallback} /> : fallback;
}
const extractList = (response: any): SupportTicket[] => response?.data?.tickets || response?.tickets || [];
const extractTicket = (response: any): SupportTicket | null => response?.data || response || null;
const formatDate = (value?: string) => value ? new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

function StatusBadge({ status }: { status: TicketStatus }) {
  const meta = STATUS_META[status] || STATUS_META.OPEN;
  const color = status === "RESOLVED" ? "success" : status === "IN_PROGRESS" ? "warning" : status === "WAITING_ON_USER" ? "info" : status === "CLOSED" ? "default" : "primary";
  return <Chip size="small" label={meta.label} color={color} variant="outlined" sx={{ fontWeight: 800, fontSize: 11 }} />;
}

function TicketRow({ ticket, selected, showRequester, onClick }: { ticket: SupportTicket; selected: boolean; showRequester?: boolean; onClick: () => void }) {
  const priority = PRIORITY_META[ticket.priority] || PRIORITY_META.NORMAL;
  const dot = ticket.priority === "URGENT" ? "bg-rose-500" : ticket.priority === "HIGH" ? "bg-amber-500" : ticket.priority === "LOW" ? "bg-slate-300" : "bg-indigo-400";
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-start gap-3 border-l-4 px-4 py-3.5 text-left transition ${selected ? "border-indigo-600 bg-indigo-50/60" : "border-transparent hover:bg-slate-50"}`}>
      <Avatar name={ticket.requester?.name || ticket.subject} src={ticket.requester?.avatarUrl} />
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2"><span className="truncate text-sm font-bold text-slate-900">{ticket.subject}</span><StatusBadge status={ticket.status} /></span>
        <span className="mt-0.5 block truncate text-[11px] text-slate-500">{showRequester && ticket.requester ? `${ticket.requester.name}${ticket.requester.branch ? ` · ${ticket.requester.branch.name}` : ""} · ` : ""}{ticket.reference} · {ticket.category.replaceAll("_", " ")}</span>
        <span className="mt-1.5 flex items-center justify-between text-[11px]"><span className={`inline-flex items-center gap-1.5 font-bold ${priority.className}`}><span className={`h-1.5 w-1.5 rounded-full ${dot}`} />{priority.label}</span><span className="text-slate-400">{formatDate(ticket.updatedAt)}</span></span>
      </span>
    </button>
  );
}

export default function SupportCenter({ agentOnly = false }: { agentOnly?: boolean }) {
  const pathname = usePathname();
  const { user, role } = useAuth();
  const canManage = ["SUPER_ADMIN", "DEVELOPER", "COMPANY_ADMIN", "MANAGER", "HR"].includes(role || "");
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [queue, setQueue] = useState<SupportTicket[]>([]);
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [view, setView] = useState<"mine" | "queue">(agentOnly ? "queue" : "mine");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [replying, setReplying] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [internalReply, setInternalReply] = useState(false);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("BUG");
  const [priority, setPriority] = useState<TicketPriority>("NORMAL");
  const [requestType, setRequestType] = useState("NEW_EQUIPMENT");
  const [assetType, setAssetType] = useState("");
  const [assetGroup, setAssetGroup] = useState("COMPANY");
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [titleSearch, setTitleSearch] = useState("");
  const [nameFilter, setNameFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const router = useRouter();
  const activeTickets = view === "queue" ? queue : tickets;
  const branchOptions = useMemo(() => Array.from(new Map(activeTickets.filter((t) => t.requester?.branch).map((t) => [t.requester!.branch!.id, t.requester!.branch!.name])).entries()).sort((a, b) => a[1].localeCompare(b[1])), [activeTickets]);
  const nameOptions = useMemo(() => Array.from(new Set(activeTickets.map((t) => t.requester?.name).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b)), [activeTickets]);
  const assigneeOptions = useMemo(() => Array.from(new Map(activeTickets.filter((t) => t.assignedTo).map((t) => [t.assignedTo!.id, t.assignedTo!.name])).entries()).sort((a, b) => a[1].localeCompare(b[1])), [activeTickets]);
  const filteredTickets = useMemo(() => {
    const q = titleSearch.trim().toLowerCase();
    return activeTickets.filter((t) => (!q || t.subject.toLowerCase().includes(q) || t.reference.toLowerCase().includes(q)) && (!nameFilter || t.requester?.name === nameFilter) && (!branchFilter || t.requester?.branch?.id === branchFilter) && (!statusFilter || t.status === statusFilter) && (!priorityFilter || t.priority === priorityFilter) && (!assigneeFilter || (assigneeFilter === "__none" ? !t.assignedTo : t.assignedTo?.id === assigneeFilter)) && (!dateFrom || t.createdAt.slice(0, 10) >= dateFrom) && (!dateTo || t.createdAt.slice(0, 10) <= dateTo));
  }, [activeTickets, titleSearch, nameFilter, branchFilter, statusFilter, priorityFilter, assigneeFilter, dateFrom, dateTo]);
  const advancedActive = Boolean(nameFilter || priorityFilter || assigneeFilter || dateFrom || dateTo);
  const clearFilters = () => { setTitleSearch(""); setNameFilter(""); setBranchFilter(""); setStatusFilter(""); setPriorityFilter(""); setAssigneeFilter(""); setDateFrom(""); setDateTo(""); };
  const filtersActive = Boolean(titleSearch || nameFilter || branchFilter || statusFilter || priorityFilter || assigneeFilter || dateFrom || dateTo);
  const openCount = activeTickets.filter((ticket) => !["RESOLVED", "CLOSED"].includes(ticket.status)).length;
  const resolvedCount = activeTickets.filter((ticket) => ["RESOLVED", "CLOSED"].includes(ticket.status)).length;
  const supportEmail = "support@goclocked.com";

  const startTicket = (preset?: (typeof QUICK_ISSUES)[number]) => {
    // Equipment needs approval, cost and delivery tracking, which Company requests handles.
    if (preset?.category === "IT_SUPPORT") {
      router.replace("/support?tab=requests", { scroll: false });
      return;
    }
    if (preset) {
      setSubject(preset.subject);
      setDescription("");
      setCategory(preset.category);
      setPriority(preset.priority);
    }
    setShowCreate(true);
  };

  const loadTickets = async () => {
    setLoading(true);
    try {
      const [mineResponse, queueResponse] = await Promise.all([
        agentOnly ? Promise.resolve(null) : supportApi.list({ scope: "mine" }),
        canManage ? supportApi.list({ scope: "queue" }) : Promise.resolve(null),
      ]);
      if (mineResponse) setTickets(extractList(mineResponse));
      if (queueResponse) setQueue(extractList(queueResponse));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Support tickets could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadTickets(); }, [canManage, agentOnly]);

  const openTicket = async (ticket: SupportTicket) => {
    setDetailLoading(true);
    try {
      const response = await supportApi.get(ticket.id);
      setSelected(extractTicket(response));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Ticket details could not be loaded.");
    } finally {
      setDetailLoading(false);
    }
  };

  // Deep link from the AI Assistant's "Chat with an expert" button.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("ticket");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (id) void openTicket({ id } as SupportTicket);
  }, []);

  const submitTicket = async (event: FormEvent) => {
    event.preventDefault();
    if (!subject.trim() || !description.trim() || (category === "IT_SUPPORT" && !assetType.trim())) {
      toast.error(category === "IT_SUPPORT" ? "Tell us which equipment or IT service you need." : "Add a short subject and explain the issue.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await supportApi.create({
        subject: subject.trim(),
        description: category === "IT_SUPPORT"
          ? `${description.trim()}\n\nAsset group: ${assetGroup === "SHOOT" ? "Shoot equipment" : assetGroup === "COMPANY" ? "Company equipment" : "Other"}`
          : description.trim(),
        category,
        priority,
        ...(category === "IT_SUPPORT" ? { supportTeam: "IT_SUPPORT", requestType, assetType: assetType.trim() || undefined, expectedDeliveryDate: expectedDeliveryDate || undefined } : {}),
        sourcePage: pathname || "/support",
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
        metadata: typeof window !== "undefined" ? { viewport: `${window.innerWidth}x${window.innerHeight}`, language: navigator.language } : undefined,
      });
      const created = extractTicket(response);
      if (created) setSelected(created);
      setSubject("");
      setDescription("");
      setCategory("BUG");
      setPriority("NORMAL");
      setRequestType("NEW_EQUIPMENT");
      setAssetType("");
      setAssetGroup("COMPANY");
      setExpectedDeliveryDate("");
      setShowCreate(false);
      toast.success(`Ticket ${created?.reference || "created"}. Support will follow up here.`);
      await loadTickets();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Could not create support ticket.");
    } finally {
      setSubmitting(false);
    }
  };

  const sendReply = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !replyText.trim()) return;
    setReplying(true);
    try {
      await supportApi.reply(selected.id, replyText.trim(), internalReply);
      setReplyText("");
      setInternalReply(false);
      await openTicket(selected);
      await loadTickets();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Reply could not be sent.");
    } finally {
      setReplying(false);
    }
  };

  const updateTicket = async (payload: { status?: string; priority?: string; expectedDeliveryDate?: string | null }) => {
    if (!selected) return;
    try {
      await supportApi.update(selected.id, payload);
      await openTicket(selected);
      await loadTickets();
      toast.success("Ticket updated.");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Ticket could not be updated.");
    }
  };

  const deleteMessage = async (messageId: string) => {
    if (!selected || !window.confirm("Delete this message? This cannot be undone.")) return;
    try {
      await supportApi.deleteMessage(selected.id, messageId);
      setSelected({ ...selected, messages: (selected.messages || []).filter((m) => m.id !== messageId) });
      toast.success("Message deleted.");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Message could not be deleted.");
    }
  };

  const clearConversation = async () => {
    if (!selected || !window.confirm("Delete the entire conversation, including the original description? This cannot be undone.")) return;
    try {
      await supportApi.clearConversation(selected.id);
      setSelected({ ...selected, messages: [] });
      toast.success("Conversation cleared.");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Conversation could not be cleared.");
    }
  };

  const closeTicket = async () => {
    if (!selected) return;
    try {
      await supportApi.close(selected.id);
      await openTicket(selected);
      await loadTickets();
      toast.success("Ticket closed.");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Ticket could not be closed.");
    }
  };

  const activeMessages = useMemo(() => selected?.messages || [], [selected]);

  return (
    <ThemeProvider theme={supportTheme}>
    <div className="mx-auto w-full max-w-[1400px] space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-indigo-600"><LifeBuoy className="h-3.5 w-3.5" /> Support center</div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Help that follows every issue to resolution</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">Report attendance, payroll, profile or product problems. Each request keeps its history, owner, priority and status in one place.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a href="/assistant" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,.05)] transition hover:border-slate-300 hover:bg-slate-50"><Sparkles className="h-4 w-4 text-indigo-500" />Ask AI assistant</a>
          <button type="button" onClick={() => startTicket()} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(16,24,40,.1),0_6px_16px_-6px_rgba(79,70,229,.6)] transition hover:bg-indigo-500"><Plus className="h-4 w-4" />Report an issue</button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([
          { label: "Total tickets", value: activeTickets.length, hint: view === "queue" ? "In your workspace" : "Your history", icon: Ticket, tone: "text-indigo-600 bg-indigo-50", filter: "" },
          { label: "Open", value: activeTickets.filter((t) => t.status === "OPEN").length, hint: "Not yet picked up", icon: AlertCircle, tone: "text-sky-600 bg-sky-50", filter: "OPEN" },
          { label: view === "queue" ? "Waiting on user" : "Waiting on you", value: activeTickets.filter((t) => t.status === "WAITING_ON_USER").length, hint: "A reply is needed", icon: Clock3, tone: "text-amber-600 bg-amber-50", filter: "WAITING_ON_USER" },
          { label: "Resolved", value: activeTickets.filter((t) => t.status === "RESOLVED").length, hint: "Fixed, not yet closed", icon: CheckCircle2, tone: "text-emerald-600 bg-emerald-50", filter: "RESOLVED" },
        ] as const).map((kpi) => { const Icon = kpi.icon; const on = statusFilter === kpi.filter && kpi.filter !== ""; return <button key={kpi.label} type="button" onClick={() => setStatusFilter(kpi.filter)} className={`group rounded-2xl border bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,24,40,.04)] transition hover:border-indigo-200 hover:shadow-md ${on ? "border-indigo-300 ring-2 ring-indigo-100" : "border-slate-200"}`}><div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-500">{kpi.label}</span><span className={`grid h-8 w-8 place-items-center rounded-lg ${kpi.tone}`}><Icon className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">{kpi.value}</p><p className="mt-1 text-xs text-slate-400">{kpi.hint}</p></button>; })}
      </div>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,.04),0_12px_32px_-16px_rgba(16,24,40,.12)]">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><Ticket className="h-5 w-5" /></span>
            <div><h2 className="text-lg font-black leading-tight text-slate-900">{view === "queue" ? "Support queue" : "My requests"}</h2><p className="text-xs text-slate-500">{view === "queue" ? "Triage, assign and resolve issues from your workspace." : "Follow every request from report to resolution."}</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManage && <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold"><button type="button" onClick={() => setView("mine")} className={`rounded-lg px-3 py-1.5 ${view === "mine" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>My requests</button><button type="button" onClick={() => setView("queue")} className={`rounded-lg px-3 py-1.5 ${view === "queue" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>Queue</button></div>}
            <button type="button" onClick={() => startTicket()} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-500"><Plus className="h-3.5 w-3.5" />New ticket</button>
          </div>
        </div>

        <div className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 pt-2 sm:px-4" role="tablist" aria-label="Ticket status">
          {STATUS_TABS.map(([value, label]) => { const count = value ? activeTickets.filter((t) => t.status === value).length : activeTickets.length; const on = statusFilter === value; return <button key={value || "all"} type="button" role="tab" aria-selected={on} onClick={() => setStatusFilter(value)} className={`flex shrink-0 items-center gap-2 border-b-2 px-3 pb-2.5 pt-1.5 text-xs font-bold transition ${on ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{label}<span className={`rounded-full px-1.5 py-0.5 text-[10px] ${on ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"}`}>{count}</span></button>; })}
        </div>

        <div className="border-b border-slate-100 bg-slate-50/60 p-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1"><SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={titleSearch} onChange={(e) => setTitleSearch(e.target.value)} placeholder="Search by title or ticket no." aria-label="Search tickets by title" className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-400" /></div>
            {view === "queue" && <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} aria-label="Filter by branch" className={`rounded-xl border px-3 py-2 text-sm font-medium ${branchFilter ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600"}`}><option value="">All branches</option>{branchOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
            <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${showFilters || advancedActive ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600"}`}><SlidersHorizontal className="h-3.5 w-3.5" />Filters{advancedActive && <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />}</button>
            {filtersActive && <button type="button" onClick={clearFilters} className="text-xs font-bold text-indigo-600">Clear ({filteredTickets.length}/{activeTickets.length})</button>}
          </div>
          {showFilters && <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {view === "queue" && <select value={nameFilter} onChange={(e) => setNameFilter(e.target.value)} aria-label="Filter by name" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="">All names</option>{nameOptions.map((n) => <option key={n} value={n}>{n}</option>)}</select>}
            {view === "queue" && <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} aria-label="Filter by assignee" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="">All assignees</option><option value="__none">Unassigned</option>{assigneeOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Filter by priority" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="">All priorities</option>{["URGENT", "HIGH", "NORMAL", "LOW"].map((v) => <option key={v} value={v}>{v[0] + v.slice(1).toLowerCase()}</option>)}</select>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">From<input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} aria-label="Created from" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /></label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">To<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} aria-label="Created to" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /></label>
          </div>}
        </div>

        <div className="grid xl:grid-cols-[minmax(340px,0.8fr)_minmax(0,1.4fr)]">
          <div className="max-h-[520px] min-w-0 overflow-y-auto overscroll-contain border-slate-100 xl:h-[720px] xl:max-h-none xl:border-r">
            {loading ? <div className="space-y-2 p-4" aria-busy="true" aria-label="Loading support tickets">{[0, 1, 2, 3, 4].map((item) => <div key={item} className="skeleton-shimmer h-20 rounded-xl" />)}</div> : activeTickets.length === 0 ? <div className="px-6 py-14 text-center"><MessageSquareText className="mx-auto h-9 w-9 text-indigo-300" /><p className="mt-3 text-sm font-bold text-slate-800">No tickets yet</p><p className="mt-1 text-xs text-slate-500">Report an issue and the conversation stays attached to it.</p><button type="button" onClick={() => startTicket()} className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white">Create your first ticket</button></div> : filteredTickets.length === 0 ? <p className="px-6 py-12 text-center text-sm text-slate-500">No tickets match these filters.</p> : <div className="divide-y divide-slate-100">{filteredTickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} showRequester={view === "queue"} selected={selected?.id === ticket.id} onClick={() => void openTicket(ticket)} />)}</div>}
          </div>

          <div className="min-w-0 overflow-y-auto overscroll-contain p-5 sm:p-6 xl:h-[720px]">
            {!selected ? <div className="flex min-h-[430px] flex-col items-center justify-center text-center"><div className="grid h-16 w-16 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><LifeBuoy className="h-8 w-8" /></div><h2 className="mt-5 text-lg font-black text-slate-900">Select a ticket</h2><p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">Pick a request on the left to see its progress, conversation and owner.</p></div> : <div>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-black tracking-wider text-indigo-600">{selected.reference}</span><StatusBadge status={selected.status} /><span className={`text-[11px] font-bold ${(PRIORITY_META[selected.priority] || PRIORITY_META.NORMAL).className}`}>{(PRIORITY_META[selected.priority] || PRIORITY_META.NORMAL).label} priority</span></div><h2 className="mt-2 text-xl font-black text-slate-900">{selected.subject}</h2></div>
                <button type="button" onClick={() => setSelected(null)} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close ticket details"><X className="h-4 w-4" /></button>
              </div>

              <ol className="mt-5 grid grid-cols-4 gap-2" aria-label="Ticket progress">{WORKFLOW_STEPS.map(([value, label], index) => { const current = stepIndex(selected.status); const done = index < current; const active = index === current; const clickable = canManage && !active; const body = <><span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-black ${done ? "bg-emerald-500 text-white" : active ? "bg-indigo-600 text-white ring-4 ring-indigo-100" : "bg-slate-100 text-slate-400"}`}>{done ? <CheckIcon className="h-3.5 w-3.5" /> : index + 1}</span><span className={`mt-1.5 text-[11px] font-bold ${active ? "text-indigo-700" : done ? "text-slate-700" : "text-slate-400"}`}>{value === "IN_PROGRESS" && selected.status === "WAITING_ON_USER" ? "Waiting on user" : label}</span></>; return <li key={value} className="flex flex-col"><div className={`h-1 rounded-full ${done || active ? "bg-indigo-500" : "bg-slate-100"}`} />{clickable ? <button type="button" onClick={() => void updateTicket({ status: value })} className="mt-2 flex flex-col items-start rounded-lg text-left hover:opacity-80" title={`Move to ${label}`}>{body}</button> : <div className="mt-2 flex flex-col items-start">{body}</div>}</li>; })}</ol>

              <dl className="mt-5 grid gap-x-6 gap-y-3 rounded-2xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
                <div><dt className="font-semibold text-slate-400">Requester</dt><dd className="mt-0.5 flex flex-wrap items-center gap-1.5 font-bold text-slate-800"><Avatar name={selected.requester?.name} src={selected.requester?.avatarUrl} className="h-5 w-5" />{selected.requester?.name || "—"}{selected.requester?.branch && <span className="ml-1.5 inline-flex items-center gap-0.5 font-semibold text-slate-500"><PinIcon className="h-3 w-3" />{selected.requester.branch.name}</span>}</dd></div>
                <div><dt className="font-semibold text-slate-400">Owner</dt><dd className="mt-0.5 font-bold text-slate-800">{selected.assignedTo?.name || "Unassigned"}</dd></div>
                <div><dt className="font-semibold text-slate-400">Category</dt><dd className="mt-0.5 font-bold text-slate-800">{selected.category.replaceAll("_", " ")}</dd></div>
                <div><dt className="font-semibold text-slate-400">Created</dt><dd className="mt-0.5 font-bold text-slate-800">{formatDate(selected.createdAt)}{selected.sourcePage ? ` · ${selected.sourcePage}` : ""}</dd></div>
                {selected.category === "IT_SUPPORT" && <div className="sm:col-span-2 flex flex-wrap gap-2 font-semibold text-sky-800"><span className="rounded-full bg-sky-100 px-2.5 py-1">IT Support · {selected.requestType?.replaceAll("_", " ") || "Request"}</span>{selected.assetType && <span className="rounded-full bg-sky-100 px-2.5 py-1">{selected.assetType}</span>}{selected.expectedDeliveryDate && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">Needed by {formatDate(selected.expectedDeliveryDate)}</span>}</div>}
              </dl>

              {canManage && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3"><ShieldCheck className="h-4 w-4 text-indigo-600" /><span className="mr-1 text-xs font-bold text-slate-600">Agent controls</span><select value={selected.status} onChange={(event) => void updateTicket({ status: event.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700"><option value="OPEN">Open</option><option value="IN_PROGRESS">In progress</option><option value="WAITING_ON_USER">Waiting on user</option><option value="RESOLVED">Resolved</option><option value="CLOSED">Closed</option></select><select value={selected.priority} onChange={(event) => void updateTicket({ priority: event.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700"><option value="LOW">Low</option><option value="NORMAL">Normal</option><option value="HIGH">High</option><option value="URGENT">Urgent</option></select>{selected.category === "IT_SUPPORT" && <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">ETA <input type="date" value={selected.expectedDeliveryDate ? selected.expectedDeliveryDate.slice(0, 10) : ""} onChange={(event) => void updateTicket({ expectedDeliveryDate: event.target.value || null })} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700" /></label>}</div>}

              <div className="mt-6 flex items-center justify-between"><h3 className="text-xs font-black uppercase tracking-wider text-slate-400">Conversation</h3>{canManage && activeMessages.length > 0 && <button type="button" onClick={() => void clearConversation()} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" />Delete all</button>}</div>
              <div className="mt-3 space-y-3 pr-1">{detailLoading ? <div className="space-y-3" aria-busy="true" aria-label="Loading conversation">{[0, 1, 2].map((item) => <div key={item} className="skeleton-shimmer h-24 rounded-2xl" />)}</div> : activeMessages.map((message) => { const mine = message.author?.id === user?.id; return <div key={message.id} className={`flex gap-3 ${mine ? "flex-row-reverse" : ""}`}><Avatar name={message.author?.name} src={message.author?.avatarUrl} className="h-8 w-8" dark={mine} /><div className={`min-w-0 max-w-[85%] rounded-2xl px-4 py-3 ${message.isInternal ? "border border-amber-200 bg-amber-50" : mine ? "bg-indigo-50" : "bg-slate-50"}`}><div className="flex items-center justify-between gap-3"><span className="text-xs font-bold text-slate-700">{message.author?.name || "Support"}{message.isInternal && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-700">Internal</span>}</span><span className="flex items-center gap-2 text-[11px] text-slate-400">{formatDate(message.createdAt)}{(mine || canManage) && <button type="button" onClick={() => void deleteMessage(message.id)} className="rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete message" title="Delete message"><Trash2 className="h-3.5 w-3.5" /></button>}</span></div><p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-700">{message.body}</p></div></div>; })}</div>
              {selected.status !== "CLOSED" && <form onSubmit={sendReply} className="mt-5 rounded-2xl border border-slate-200 bg-white p-3 focus-within:border-indigo-400"><textarea value={replyText} onChange={(event) => setReplyText(event.target.value)} rows={3} placeholder={internalReply ? "Write an internal note for your support team…" : "Write a reply or add more details…"} className="w-full resize-none bg-transparent p-1 text-sm outline-none" /><div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><div className="flex items-center gap-3"><button type="button" onClick={() => void closeTicket()} className="text-xs font-bold text-slate-500 hover:text-rose-600">Close ticket</button>{canManage && <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500"><input type="checkbox" checked={internalReply} onChange={(event) => setInternalReply(event.target.checked)} className="rounded border-slate-300 text-indigo-600" /> Internal note</label>}</div><button type="submit" disabled={replying || !replyText.trim()} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{replying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} {internalReply ? "Add note" : "Send reply"}</button></div></form>}
            </div>}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,.04)] sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-indigo-600">Get help faster</p><h2 className="mt-1 text-lg font-semibold text-slate-900">What do you need help with?</h2></div><a href="/assistant" className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">Search help with AI →</a></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{QUICK_ISSUES.map((item) => { const Icon = item.icon; return <button key={item.title} type="button" onClick={() => startTicket(item)} className="group flex flex-col rounded-2xl border border-slate-200 p-4 text-left transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"><span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white"><Icon className="h-4 w-4" /></span><span className="mt-3 text-sm font-semibold text-slate-900">{item.title}</span><span className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{item.description}</span></button>; })}</div>
        <ol className="mt-5 grid gap-3 border-t border-slate-100 pt-5 md:grid-cols-3">{[["Describe", "Tell us what you expected, what happened and who is affected."], ["Track", "HR or an admin sets priority, assigns an owner and replies in the ticket."], ["Resolve", "Confirm the fix and close it. The full record stays for audit."]].map(([title, text], i) => <li key={title} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">{i + 1}</span><span><span className="block text-sm font-semibold text-slate-900">{title}</span><span className="mt-0.5 block text-xs leading-5 text-slate-500">{text}</span></span></li>)}</ol>
      </section>

       <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]"><div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="flex items-center gap-2"><BookOpen className="h-5 w-5 text-indigo-600" /><h2 className="text-lg font-black text-slate-900">Quick answers</h2></div><div className="mt-4 divide-y divide-slate-100">{FAQS.map(([question, answer], index) => <div key={question}><button type="button" onClick={() => setOpenFaq(openFaq === index ? null : index)} className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-bold text-slate-800"><span>{question}</span><ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${openFaq === index ? "rotate-180" : ""}`} /></button>{openFaq === index && <p className="-mt-1 pb-4 pr-6 text-xs leading-5 text-slate-500">{answer}</p>}</div>)}</div></div><div className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 p-5 shadow-sm sm:p-6"><div className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-indigo-600" /><h2 className="text-lg font-black text-indigo-950">Before you submit</h2></div><ul className="mt-4 space-y-3 text-xs leading-5 text-indigo-950/75"><li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Mention the employee code or ticket reference, never a password.</li><li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Tell us the exact page and approximate time of the problem.</li><li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Add the expected result and the actual result.</li><li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />For payroll issues, include the pay period but never bank credentials.</li></ul><a href="/assistant" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 text-xs font-bold text-indigo-700 shadow-sm ring-1 ring-indigo-100 hover:bg-indigo-50"><Sparkles className="h-4 w-4" /> Try AI guidance first</a>
        </div></section>

      {showCreate && <div className="fixed inset-0 z-[1300] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setShowCreate(false); }}>
        <div role="dialog" aria-modal="true" aria-labelledby="new-ticket-title" className="flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-[0_24px_64px_-16px_rgba(15,23,42,.45)] sm:max-h-[92dvh] sm:rounded-3xl">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><MessageSquareText className="h-5 w-5" /></span><div><h2 id="new-ticket-title" className="text-lg font-semibold text-slate-900">New support ticket</h2><p className="text-xs text-slate-500">A clear subject and steps to reproduce help us fix it faster.</p></div></div>
            <button type="button" onClick={() => !submitting && setShowCreate(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
          <form id="support-ticket-form" onSubmit={submitTicket} className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            <label className="block"><span className="text-xs font-semibold text-slate-700">Subject</span><input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={160} autoFocus placeholder="Example: Avatar is missing in Attendance" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" /></label>
            <div><span className="text-xs font-semibold text-slate-700">Category</span><div className="mt-1.5 flex flex-wrap gap-2">{CATEGORIES.map(([value, label]) => <button key={value} type="button" onClick={() => setCategory(value)} aria-pressed={category === value} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${category === value ? "border-indigo-600 bg-indigo-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700"}`}>{label}</button>)}</div></div>
            <div><span className="text-xs font-semibold text-slate-700">Priority</span><div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">{([["LOW", "Low", "General question", "bg-slate-300"], ["NORMAL", "Normal", "Needs help", "bg-indigo-400"], ["HIGH", "High", "Work is blocked", "bg-amber-500"], ["URGENT", "Urgent", "Major outage", "bg-rose-500"]] as const).map(([value, label, hint, dot]) => <button key={value} type="button" onClick={() => setPriority(value)} aria-pressed={priority === value} className={`rounded-xl border p-3 text-left transition ${priority === value ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-100" : "border-slate-200 bg-white hover:border-slate-300"}`}><span className="flex items-center gap-2 text-sm font-semibold text-slate-900"><span className={`h-2 w-2 rounded-full ${dot}`} />{label}</span><span className="mt-0.5 block text-[11px] text-slate-500">{hint}</span></button>)}</div></div>
            {category === "IT_SUPPORT" && <div className="grid gap-3 rounded-2xl border border-sky-100 bg-sky-50/60 p-4 sm:grid-cols-2">
              <label className="block"><span className="text-xs font-semibold text-slate-700">Request type</span><select value={requestType} onChange={(event) => setRequestType(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="NEW_EQUIPMENT">New equipment</option><option value="REPLACEMENT">Replacement</option><option value="REPAIR">Repair</option><option value="SOFTWARE_ACCESS">Software access</option><option value="OTHER">Other</option></select></label>
              <label className="block"><span className="text-xs font-semibold text-slate-700">Asset group</span><select value={assetGroup} onChange={(event) => setAssetGroup(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="COMPANY">Company equipment</option><option value="SHOOT">Shoot equipment</option><option value="OTHER">Other</option></select></label>
              <label className="block"><span className="text-xs font-semibold text-slate-700">What do you need?</span><input value={assetType} onChange={(event) => setAssetType(event.target.value)} placeholder="Camera, laptop, tripod…" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" /></label>
              <label className="block"><span className="text-xs font-semibold text-slate-700">Needed by <span className="font-normal text-slate-400">(optional)</span></span><input type="date" value={expectedDeliveryDate} onChange={(event) => setExpectedDeliveryDate(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" /></label>
            </div>}
            <label className="block"><span className="flex items-center justify-between text-xs font-semibold text-slate-700">{category === "IT_SUPPORT" ? "Request details" : "What happened?"}<span className="font-normal tabular-nums text-slate-400">{description.length}/5000</span></span><textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={5000} rows={6} placeholder={category === "IT_SUPPORT" ? "Explain why you need it, current device details, and any urgency…" : "Tell us what you expected, what happened, and how we can reproduce it…"} className="mt-1.5 w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm leading-6 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" /></label>
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400"><ShieldCheck className="h-3.5 w-3.5" />Page and browser details are attached automatically. Never include passwords.</p>
          </form>
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
            <button type="button" onClick={() => setShowCreate(false)} disabled={submitting} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Cancel</button>
            <button form="support-ticket-form" type="submit" disabled={submitting} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_-6px_rgba(79,70,229,.6)] hover:bg-indigo-500 disabled:opacity-60">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{submitting ? "Creating…" : "Create ticket"}</button>
          </div>
        </div>
      </div>}
    </div>
    </ThemeProvider>
  );
}

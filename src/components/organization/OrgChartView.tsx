"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock3,
  History,
  ChevronDown,
  ChevronRight,
  Crown,
  GitBranch,
  Layers,
  Loader2,
  Minus,
  Network,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { departmentsApi, employeesApi, orgChartApi } from "@/lib/api";
import { unwrapList, cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import PageHeader from "@/components/ui/PageHeader";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import EmptyState from "@/components/ui/EmptyState";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";

interface ChartMember {
  id: string;
  employeeId: string | null;
  name: string | null;
  avatarUrl?: string | null;
  designation?: string | null;
  department?: string | null;
  employeeCode?: string | null;
  label?: string | null;
  inNotice?: boolean;
  noticeUntil?: string | null;
}

interface ChartNode {
  id: string;
  parentId: string | null;
  title: string;
  color: string;
  note: string | null;
  sortOrder: number;
  members: ChartMember[];
  departmentId?: string | null;
  departmentName?: string | null;
  isOpen?: boolean;
  actingEmployeeId?: string | null;
  actingName?: string | null;
}

interface DepartmentOption { id: string; name: string }

interface HistoryRow {
  id: string;
  action: string;
  source: string;
  reason?: string | null;
  role?: string | null;
  employee?: string | null;
  performedBy: string;
  createdAt: string;
  previousValue?: any;
  newValue?: any;
}

const HISTORY_LABELS: Record<string, string> = {
  ASSIGNMENT_ADDED: "Assigned to role",
  ASSIGNMENT_ENDED: "Removed from role",
  ASSIGNMENT_RESTORED: "Rehired into role",
  LABEL_CHANGED: "Title on chart changed",
  ROLE_CREATED: "Role added",
  ROLE_UPDATED: "Role edited",
  ROLE_DELETED: "Role deleted",
  REPORTING_SYNCED: "Moved with reporting manager",
  REPORTING_SYNC_SKIPPED: "Reporting change not applied to chart",
  REPORTING_TRANSFERRED: "Reporting manager transferred",
  ACTING_SET: "Acting manager set",
  ACTING_CLEARED: "Acting manager cleared",
};

const PROFILE_ROLES = ["SUPER_ADMIN", "COMPANY_ADMIN", "DEPARTMENT_MANAGER", "TEAM_LEADER", "MANAGER", "HR"];
const TRANSFER_ROLES = ["SUPER_ADMIN", "COMPANY_ADMIN", "HR"];
const dayLabel = (value?: string | null) => (value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

interface EmployeeOption {
  id: string;
  firstName: string;
  lastName?: string | null;
  employeeCode?: string | null;
  designation?: string | null;
  status?: string | null;
}

// Literal class names so Tailwind can see them.
const COLORS: Record<string, { label: string; gradient: string; soft: string; swatch: string }> = {
  indigo: { label: "Indigo", gradient: "from-indigo-500 to-indigo-700", soft: "bg-indigo-50 text-indigo-700 border-indigo-100", swatch: "bg-indigo-500" },
  violet: { label: "Violet", gradient: "from-violet-500 to-violet-700", soft: "bg-violet-50 text-violet-700 border-violet-100", swatch: "bg-violet-500" },
  sky: { label: "Sky", gradient: "from-sky-500 to-sky-700", soft: "bg-sky-50 text-sky-700 border-sky-100", swatch: "bg-sky-500" },
  emerald: { label: "Green", gradient: "from-emerald-500 to-emerald-700", soft: "bg-emerald-50 text-emerald-700 border-emerald-100", swatch: "bg-emerald-500" },
  amber: { label: "Amber", gradient: "from-amber-400 to-amber-600", soft: "bg-amber-50 text-amber-700 border-amber-100", swatch: "bg-amber-500" },
  rose: { label: "Rose", gradient: "from-rose-500 to-rose-700", soft: "bg-rose-50 text-rose-700 border-rose-100", swatch: "bg-rose-500" },
  slate: { label: "Slate", gradient: "from-slate-500 to-slate-700", soft: "bg-slate-100 text-slate-700 border-slate-200", swatch: "bg-slate-500" },
};
const colorOf = (key?: string) => COLORS[key || ""] || COLORS.indigo;

const ROLE_SUGGESTIONS = [
  "Founder", "Co-Founder", "CEO", "General Manager", "Senior Manager", "Manager", "HR Manager", "HR Executive",
  "Operations Manager", "IT Head", "App Developer", "Web Developer", "Team Lead", "Designer", "Accounts Manager", "Sales Manager",
];

const EDIT_ROLES = ["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"];
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.4;

// Lines between boxes. Drawn with borders so they stay crisp at every zoom level.
const TREE_CSS = `
.oc-tree{--oc-line:#cbd5e1;--oc-gap:28px}
html[data-theme="dark"] .oc-tree{--oc-line:#3b4764}
.oc-tree ul{display:flex;justify-content:center;margin:0;padding:var(--oc-gap) 0 0;position:relative}
.oc-tree>ul{padding-top:0}
.oc-tree li{list-style:none;position:relative;display:flex;flex-direction:column;align-items:center;padding:var(--oc-gap) 12px 0}
.oc-tree>ul>li{padding-top:0}
.oc-tree li::before,.oc-tree li::after{content:"";position:absolute;top:0;right:50%;width:50%;height:var(--oc-gap);border-top:2px solid var(--oc-line)}
.oc-tree li::after{right:auto;left:50%;border-left:2px solid var(--oc-line)}
.oc-tree li:only-child{padding-top:0}
.oc-tree li:only-child::before,.oc-tree li:only-child::after{display:none}
.oc-tree li:first-child::before,.oc-tree li:last-child::after{border:0 none}
.oc-tree li:last-child::before{border-right:2px solid var(--oc-line);border-radius:0 14px 0 0}
.oc-tree li:first-child::after{border-radius:14px 0 0 0}
.oc-tree>ul>li::before,.oc-tree>ul>li::after{display:none}
.oc-tree ul ul::before{content:"";position:absolute;top:0;left:50%;height:var(--oc-gap);border-left:2px solid var(--oc-line)}
`;

function initialsOf(source: string) {
  return source
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function Avatar({ member, fallbackText, gradient, size }: { member?: ChartMember; fallbackText: string; gradient: string; size: number }) {
  const px = { width: size, height: size };
  return (
    <AuthenticatedImage
      src={member?.avatarUrl}
      alt={member?.name || fallbackText}
      style={px}
      className="shrink-0 rounded-full object-cover shadow-md ring-2 ring-white"
      fallback={
        <div style={{ ...px, fontSize: size * 0.34 }} className={cn("flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-bold text-white shadow-md ring-2 ring-white", gradient)}>
          {initialsOf(member?.name || fallbackText) || <Users className="h-4 w-4" />}
        </div>
      }
    />
  );
}

function buildChildren(nodes: ChartNode[]) {
  const map = new Map<string | null, ChartNode[]>();
  for (const node of nodes) {
    const key = node.parentId && nodes.some((n) => n.id === node.parentId) ? node.parentId : null;
    const list = map.get(key) || [];
    list.push(node);
    map.set(key, list);
  }
  for (const list of map.values()) list.sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
  return map;
}

function descendantIds(id: string, children: Map<string | null, ChartNode[]>) {
  const result = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const current = stack.pop()!;
    for (const child of children.get(current) || []) {
      if (!result.has(child.id)) {
        result.add(child.id);
        stack.push(child.id);
      }
    }
  }
  return result;
}

function countLevels(roots: ChartNode[], children: Map<string | null, ChartNode[]>) {
  let max = 0;
  const walk = (node: ChartNode, depth: number) => {
    max = Math.max(max, depth);
    for (const child of children.get(node.id) || []) walk(child, depth + 1);
  };
  roots.forEach((root) => walk(root, 1));
  return max;
}

interface CardProps {
  node: ChartNode;
  childCount: number;
  teamCount: number;
  collapsed: boolean;
  matched: boolean;
  dimmed: boolean;
  editing: boolean;
  onToggle: () => void;
  onFocus: () => void;
  onAdd: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onOpenProfile?: (employeeId: string) => void;
  onEditPerson?: (member: ChartMember) => void;
}

function NodeCard({ node, childCount, teamCount, collapsed, matched, dimmed, editing, onToggle, onFocus, onAdd, onEdit, onRemove, onOpenProfile, onEditPerson }: CardProps) {
  const color = colorOf(node.color);
  return (
    <div
      className={cn(
        "group relative w-[240px] overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-[0_1px_2px_rgba(15,23,42,0.06),0_8px_24px_-12px_rgba(15,23,42,0.18)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-12px_rgba(79,70,229,0.35)]",
        matched && "ring-2 ring-amber-400 ring-offset-2",
        dimmed && "opacity-40",
      )}
    >
      <div className={cn("h-1.5 w-full bg-gradient-to-r", color.gradient)} />
      <div className="px-3.5 pb-3 pt-3">
        <p className="truncate text-[13px] font-bold leading-tight text-slate-900" title={node.title}>{node.title}</p>
        {node.departmentName && <p className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400">{node.departmentName}</p>}
        {node.members.length === 0 ? (
          <div className="mt-2 flex items-center gap-2.5">
            <Avatar fallbackText={node.title} gradient={color.gradient} size={40} />
            <div className="min-w-0">
              <span className="inline-flex items-center rounded-full border border-dashed border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">Open position</span>
              {node.actingName && <p className="mt-1 truncate text-[11px] font-semibold text-indigo-700" title={`Acting: ${node.actingName}`}>Acting: {node.actingName}</p>}
            </div>
          </div>
        ) : (
          <div className={cn("mt-2 space-y-2", node.members.length > COMPACT_AFTER && "max-h-60 overflow-y-auto pr-1")}>
            {node.members.length > COMPACT_AFTER && <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{node.members.length} people</p>}
            {node.members.map((m) => (
              <div key={m.id} className="group/person flex items-center gap-2.5">
                <Avatar member={m} fallbackText={node.title} gradient={color.gradient} size={node.members.length > COMPACT_AFTER ? 30 : 40} />
                <div className="min-w-0 flex-1">
                  {m.employeeId && onOpenProfile ? (
                    <button type="button" onClick={() => onOpenProfile(m.employeeId as string)} className="block max-w-full truncate text-left text-[13px] font-semibold text-slate-800 hover:text-indigo-600 hover:underline" title={`Open ${m.name}'s profile`}>{m.name}</button>
                  ) : (
                    <p className="truncate text-[13px] font-semibold text-slate-800" title={m.name || undefined}>{m.name}</p>
                  )}
                  {m.label ? (
                    <span className="mt-0.5 inline-flex max-w-full items-center truncate rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">{m.label}</span>
                  ) : (
                    <p className="truncate text-[11px] text-slate-500">{m.designation || m.department || "Team member"}</p>
                  )}
                  {m.inNotice && (
                    <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800" title={m.noticeUntil ? `Last working day ${dayLabel(m.noticeUntil)}` : "Serving notice period"}>
                      <Clock3 className="h-2.5 w-2.5" />Notice period{m.noticeUntil ? ` · ${dayLabel(m.noticeUntil)}` : ""}
                    </span>
                  )}
                </div>
                {onEditPerson && (
                  <button type="button" onClick={() => onEditPerson(m)} title="Edit profile, title and role" aria-label={`Edit ${m.name}`} className="shrink-0 rounded-lg p-1.5 text-slate-300 opacity-0 transition hover:bg-slate-100 hover:text-indigo-600 focus:opacity-100 group-hover/person:opacity-100">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {node.note && <p className="line-clamp-2 border-t border-slate-100 px-3.5 py-2 text-[11px] leading-snug text-slate-500">{node.note}</p>}

      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-2 py-1.5">
        {childCount > 0 ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-white hover:text-indigo-600"
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span className="whitespace-nowrap">{childCount} direct · {teamCount} total</span>
          </button>
        ) : (
          <span className="px-1.5 text-[11px] font-medium text-slate-400">No team below</span>
        )}
        <div className="flex items-center gap-0.5">
          {childCount > 0 && (
            <button type="button" onClick={onFocus} title="View only this branch" aria-label={`View only the ${node.title} branch`} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-indigo-600">
              <GitBranch className="h-3.5 w-3.5" />
            </button>
          )}
          {editing && (
            <>
              <button type="button" onClick={onAdd} title="Add a box below" aria-label={`Add a box below ${node.title}`} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-emerald-600">
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={onEdit} title="Edit" aria-label={`Edit ${node.title}`} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-indigo-600">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={onRemove} title="Remove" aria-label={`Remove ${node.title}`} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-600">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface FormPerson { employeeId: string; personName: string; label: string }

const PERSON_LABELS = ["Owner", "Partner", "Managing Partner", "Co-founder", "Founder", "Director", "Company Admin"];
const COMPACT_AFTER = 4;
const LOGIN_ROLES: [string, string][] = [["EMPLOYEE", "Employee"], ["TEAM_LEADER", "Team leader"], ["DEPARTMENT_MANAGER", "Department manager"], ["MANAGER", "Manager"], ["HR", "HR"], ["FINANCE_PAYROLL_ADMIN", "Finance / payroll admin"], ["COMPANY_ADMIN", "Company admin"]];

interface FormState {
  id?: string;
  title: string;
  people: FormPerson[];
  parentId: string;
  departmentId: string;
  color: string;
  note: string;
}

const emptyForm = (parentId = ""): FormState => ({ title: "", people: [{ employeeId: "", personName: "", label: "" }], parentId, departmentId: "", color: "indigo", note: "" });

export default function OrgChartView() {
  const { role } = useAuth();
  const canEdit = !!role && EDIT_ROLES.includes(role);

  const [nodes, setNodes] = useState<ChartNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ChartNode | null>(null);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const router = useRouter();
  const canOpenProfiles = !!role && PROFILE_ROLES.includes(role);
  const canTransfer = !!role && TRANSFER_ROLES.includes(role);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [deptFilter, setDeptFilter] = useState("");
  const [vacantOnly, setVacantOnly] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [transfer, setTransfer] = useState<{ fromEmployeeId: string; toEmployeeId: string; mode: "ACTING" | "PERMANENT"; reason: string } | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [person, setPerson] = useState<{ member: ChartMember; label: string; designation: string; departmentId: string; role: string; original: { designation: string; departmentId: string; role: string }; loading: boolean } | null>(null);
  const [savingPerson, setSavingPerson] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await orgChartApi.list();
      setNodes(unwrapList(res) as ChartNode[]);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
      toast.error("The company chart could not be loaded. Please refresh and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Exits, rehires and reporting changes are made on other screens: refresh quietly when this tab is shown again and every minute.
  const quietRefresh = useCallback(async () => {
    try {
      const res = await orgChartApi.list();
      setNodes(unwrapList(res) as ChartNode[]);
    } catch {
      /* keep what is on screen */
    }
  }, []);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") void quietRefresh(); };
    const timer = window.setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick); };
  }, [quietRefresh]);

  useEffect(() => {
    if (!canEdit) return;
    departmentsApi.list().then((res: any) => setDepartments(unwrapList(res) as DepartmentOption[])).catch(() => setDepartments([]));
  }, [canEdit]);

  // Only the people who draw the chart need the employee list (for the "Person" picker).
  useEffect(() => {
    if (!canEdit) return;
    employeesApi
      .list({ limit: 500 })
      .then((res) => setEmployees(unwrapList(res) as EmployeeOption[]))
      .catch(() => setEmployees([]));
  }, [canEdit]);

  const children = useMemo(() => buildChildren(nodes), [nodes]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const roots = useMemo(() => children.get(null) || [], [children]);
  const teamSizes = useMemo(() => {
    const sizes = new Map<string, number>();
    for (const node of nodes) sizes.set(node.id, descendantIds(node.id, children).size);
    return sizes;
  }, [nodes, children]);

  const focusNode = focusId ? byId.get(focusId) || null : null;
  const visibleRoots = focusNode ? [focusNode] : roots;
  const levels = useMemo(() => countLevels(roots, children), [roots, children]);
  const peopleCount = useMemo(() => nodes.reduce((sum, n) => sum + n.members.length, 0), [nodes]);

  const search = query.trim().toLowerCase();
  const filterActive = !!search || !!deptFilter || vacantOnly;
  const departmentNames = useMemo(() => Array.from(new Set(nodes.map((n) => n.departmentName).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b)), [nodes]);
  const openCount = useMemo(() => nodes.filter((n) => n.members.length === 0).length, [nodes]);
  const activeEmployees = useMemo(() => employees.filter((e) => !["TERMINATED", "INACTIVE"].includes(String(e.status || ""))), [employees]);
  const matchedIds = useMemo(() => {
    if (!filterActive) return new Set<string>();
    return new Set(
      nodes
        .filter((n) => (!search || `${n.title} ${n.departmentName || ""} ${n.members.map((m) => `${m.name || ""} ${m.employeeCode || ""} ${m.department || ""} ${m.designation || ""}`).join(" ")}`.toLowerCase().includes(search)))
        .filter((n) => !deptFilter || n.departmentName === deptFilter)
        .filter((n) => !vacantOnly || n.members.length === 0)
        .map((n) => n.id),
    );
  }, [nodes, search, deptFilter, vacantOnly, filterActive]);

  const breadcrumb = useMemo(() => {
    const trail: ChartNode[] = [];
    let cursor = focusNode;
    for (let i = 0; cursor && i < 50; i += 1) {
      trail.unshift(cursor);
      cursor = cursor.parentId ? byId.get(cursor.parentId) || null : null;
    }
    return trail;
  }, [focusNode, byId]);

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const editingId = form?.id;
  const parentOptions = useMemo(() => {
    const blocked = editingId ? new Set([editingId, ...descendantIds(editingId, children)]) : new Set<string>();
    return nodes.filter((n) => !blocked.has(n.id));
  }, [editingId, nodes, children]);

  const openAdd = (parentId = "") => setForm(emptyForm(parentId));
  const openEdit = (node: ChartNode) =>
    setForm({
      id: node.id,
      title: node.title,
      people: node.members.length ? node.members.map((m) => ({ employeeId: m.employeeId || "", personName: m.employeeId ? "" : m.name || "", label: m.label || "" })) : [{ employeeId: "", personName: "", label: "" }],
      parentId: node.parentId || "",
      departmentId: node.departmentId || "",
      color: node.color,
      note: node.note || "",
    });

  const save = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!form) return;
    if (!form.title.trim()) {
      toast.error("Enter the role or title for this box.");
      return;
    }
    const payload = {
      title: form.title.trim(),
      members: form.people
        .map((p) => ({ employeeId: p.employeeId || null, personName: p.employeeId ? null : p.personName.trim() || null, label: p.label.trim() || null }))
        .filter((p) => p.employeeId || p.personName),
      parentId: form.parentId || null,
      departmentId: form.departmentId || null,
      color: form.color,
      note: form.note.trim() || null,
    };
    setSaving(true);
    try {
      const res = form.id ? await orgChartApi.update(form.id, payload) : await orgChartApi.create(payload);
      if (res?.success === false) throw new Error(res.message);
      toast.success(form.id ? "Chart updated" : "Box added to the chart");
      setForm(null);
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not save this box.");
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    setSaving(true);
    try {
      await orgChartApi.remove(removeTarget.id);
      toast.success("Box removed");
      if (focusId && (focusId === removeTarget.id || descendantIds(removeTarget.id, children).has(focusId))) setFocusId(null);
      setRemoveTarget(null);
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not remove this box.");
    } finally {
      setSaving(false);
    }
  };

  // New joiners are placed by the server; this catches up people who were hired before.
  const autoArrange = async () => {
    if (!window.confirm("Add everyone who is not on the chart yet, under their department? People already on the chart are not moved.")) return;
    setSaving(true);
    try {
      const { added, withoutDepartment, chartFull } = (await orgChartApi.autoArrange()).data;
      toast.success(added ? `Added ${added} ${added === 1 ? "person" : "people"} to the chart.` : "Nobody new to add.");
      if (withoutDepartment) toast.warning(`${withoutDepartment} without a department. Set it in their profile.`);
      if (chartFull) toast.warning(`The chart is full, so ${chartFull} could not be added.`);
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not arrange the chart.");
    } finally {
      setSaving(false);
    }
  };

  // A starter layout so a new company is not faced with a blank page. Editable like any other box.
  const addSample = async () => {
    setSaving(true);
    try {
      const make = async (title: string, color: string, parentId?: string) => {
        const res = await orgChartApi.create({ title, color, parentId: parentId || null });
        return res?.data?.id as string;
      };
      const founder = await make("Founder", "amber");
      const manager = await make("Manager", "indigo", founder);
      await make("HR Manager", "rose", founder);
      const it = await make("IT Head", "sky", founder);
      await make("Operations Manager", "emerald", manager);
      await make("App Developer", "violet", it);
      await make("Web Developer", "violet", it);
      toast.success("Sample structure added. Rename the boxes and attach your people.");
      setEditing(true);
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not add the sample structure.");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const res = await orgChartApi.history({ limit: 150 });
      setHistory(unwrapList(res) as HistoryRow[]);
    } catch {
      toast.error("The change history could not be loaded.");
    } finally {
      setHistoryLoading(false);
    }
  };

  const submitTransfer = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!transfer) return;
    if (!transfer.fromEmployeeId || !transfer.toEmployeeId) {
      toast.error("Choose the outgoing manager and the person taking over.");
      return;
    }
    setTransferring(true);
    try {
      const res = await orgChartApi.transfer({ ...transfer, reason: transfer.reason.trim() || undefined });
      toast.success(transfer.mode === "ACTING" ? "Acting manager assigned." : `Reporting lines moved for ${res?.data?.moved ?? 0} people.`);
      setTransfer(null);
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not hand over the team.");
    } finally {
      setTransferring(false);
    }
  };

  const openPerson = async (member: ChartMember) => {
    setPerson({ member, label: member.label || "", designation: "", departmentId: "", role: "", original: { designation: "", departmentId: "", role: "" }, loading: !!member.employeeId });
    if (!member.employeeId) return;
    try {
      const res = await employeesApi.getById(member.employeeId);
      const e = res?.data || res;
      const original = { designation: e?.designation || "", departmentId: e?.departmentId || e?.department?.id || "", role: e?.user?.role || "" };
      setPerson((cur) => (cur && cur.member.id === member.id ? { ...cur, ...original, original, loading: false } : cur));
    } catch {
      toast.error("The profile could not be loaded.");
      setPerson(null);
    }
  };

  const savePerson = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!person) return;
    setSavingPerson(true);
    try {
      if ((person.label.trim() || "") !== (person.member.label || "")) await orgChartApi.updateMember(person.member.id, { label: person.label.trim() || null });
      if (person.member.employeeId) {
        const changes: Record<string, string> = {};
        if (person.designation.trim() !== person.original.designation) changes.designation = person.designation.trim();
        if (person.departmentId !== person.original.departmentId) changes.departmentId = person.departmentId;
        if (canTransfer && person.role && person.role !== person.original.role) changes.role = person.role;
        if (Object.keys(changes).length) await employeesApi.update(person.member.employeeId, changes);
      }
      toast.success("Profile updated.");
      setPerson(null);
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not update this profile.");
    } finally {
      setSavingPerson(false);
    }
  };

  const renderBranch = (node: ChartNode): React.ReactNode => {
    const kids = children.get(node.id) || [];
    const isCollapsed = collapsed.has(node.id) && !filterActive;
    return (
      <li key={node.id}>
        <NodeCard
          node={node}
          childCount={kids.length}
          teamCount={teamSizes.get(node.id) || 0}
          collapsed={isCollapsed}
          matched={matchedIds.has(node.id)}
          dimmed={filterActive && !matchedIds.has(node.id)}
          onEditPerson={canEdit ? (m) => void openPerson(m) : undefined}
          onOpenProfile={canOpenProfiles ? (id) => router.push(`/employees?profile=${encodeURIComponent(id)}`) : undefined}
          editing={editing && canEdit}
          onToggle={() => toggle(node.id)}
          onFocus={() => setFocusId(node.id)}
          onAdd={() => openAdd(node.id)}
          onEdit={() => openEdit(node)}
          onRemove={() => setRemoveTarget(node)}
        />
        {kids.length > 0 && !isCollapsed && <ul>{kids.map(renderBranch)}</ul>}
      </li>
    );
  };

  const stats = [
    { label: "Roles on the chart", value: nodes.length, icon: Layers, tone: "from-indigo-500 to-indigo-600" },
    { label: "People placed", value: peopleCount, icon: Users, tone: "from-emerald-500 to-emerald-600" },
    { label: "Levels", value: levels, icon: Network, tone: "from-violet-500 to-violet-600" },
    { label: "Top-level teams", value: roots.length, icon: Crown, tone: "from-amber-400 to-amber-500" },
    { label: "Open positions", value: openCount, icon: Clock3, tone: "from-rose-400 to-rose-500" },
  ];

  return (
    <div className="space-y-5">
      <style>{TREE_CSS}</style>
      <PageHeader
        icon={Network}
        title="Company structure"
        description="Who is who in the company, from the founder down to every team. Everyone can view the chart; admins, HR and managers draw it."
        actions={
          canEdit ? (
            <>
              {canTransfer && (
                <button type="button" onClick={() => setTransfer({ fromEmployeeId: "", toEmployeeId: "", mode: "ACTING", reason: "" })} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600">
                  <ArrowRightLeft className="h-4 w-4" />
                  Hand over team
                </button>
              )}
              <button type="button" onClick={() => { setShowHistory(true); void loadHistory(); }} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600">
                <History className="h-4 w-4" />
                History
              </button>
              <button type="button" disabled={saving} onClick={() => void autoArrange()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-60">
                <Sparkles className="h-4 w-4" />
                Add by department
              </button>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition",
                  editing ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-600",
                )}
              >
                <Pencil className="h-4 w-4" />
                {editing ? "Done editing" : "Edit chart"}
              </button>
              <button
                type="button"
                onClick={() => openAdd(focusNode?.id || "")}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition hover:from-indigo-500 hover:to-indigo-400"
              >
                <Plus className="h-4 w-4" />
                Add role
              </button>
            </>
          ) : undefined
        }
      />

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white py-24 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-500" /> Loading the company chart…
        </div>
      ) : loadFailed && nodes.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white">
          <EmptyState
            icon={<Network className="h-6 w-6" />}
            title="The chart could not be loaded"
            description="Check your connection and try again."
            action={<button type="button" onClick={() => { setLoading(true); void load(); }} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">Try again</button>}
          />
        </div>
      ) : nodes.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-gradient-to-b from-white to-slate-50">
          <EmptyState
            className="py-20"
            icon={<Network className="h-6 w-6" />}
            title={canEdit ? "Draw your company structure" : "The company chart is not set up yet"}
            description={
              canEdit
                ? "Start with the founder, then add managers, HR, IT and every team below. Employees will see it here as a flow chart."
                : "Your HR team has not published the company structure yet. Please check back soon."
            }
            action={
              canEdit ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => openAdd()} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-500">
                    <Plus className="h-4 w-4" /> Add the first role
                  </button>
                  <button type="button" disabled={saving} onClick={addSample} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-60">
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Start with a sample
                  </button>
                </div>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {stats.map((stat) => (
              <div key={stat.label} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md", stat.tone)}>
                  <stat.icon className="h-[18px] w-[18px]" />
                </span>
                <div>
                  <p className="text-xl font-bold leading-none text-slate-900">{stat.value}</p>
                  <p className="mt-1 text-[11px] font-medium text-slate-500">{stat.label}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <nav aria-label="Branch" className="flex min-w-0 flex-wrap items-center gap-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFocusId(null)}
                  className={cn("rounded-lg px-2.5 py-1.5 transition", focusNode ? "text-slate-500 hover:bg-slate-100 hover:text-indigo-600" : "bg-indigo-50 text-indigo-700")}
                >
                  Whole company
                </button>
                {breadcrumb.map((crumb, index) => (
                  <React.Fragment key={crumb.id}>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                    <button
                      type="button"
                      onClick={() => setFocusId(crumb.id)}
                      className={cn("max-w-[160px] truncate rounded-lg px-2.5 py-1.5 transition", index === breadcrumb.length - 1 ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-100 hover:text-indigo-600")}
                    >
                      {crumb.title}
                    </button>
                  </React.Fragment>
                ))}
              </nav>

              <div className="flex flex-wrap items-center gap-2">
                <label className="relative">
                  <span className="sr-only">Find a role or person</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Find a role or person"
                    className="w-52 rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-8 text-xs text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                  />
                  {query && (
                    <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </label>
                {departmentNames.length > 0 && (
                  <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} aria-label="Filter by department" className="w-40 !py-2 text-xs">
                    <option value="">All departments</option>
                    {departmentNames.map((d) => <option key={d} value={d}>{d}</option>)}
                  </Select>
                )}
                <button type="button" onClick={() => setVacantOnly((v) => !v)} aria-pressed={vacantOnly} className={cn("inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition", vacantOnly ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 bg-white text-slate-600 hover:border-amber-300")}>
                  Open positions{openCount ? ` (${openCount})` : ""}
                </button>
                {(deptFilter || vacantOnly) && (
                  <button type="button" onClick={() => { setDeptFilter(""); setVacantOnly(false); }} className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">Clear filters</button>
                )}
                <div className="flex items-center rounded-xl border border-slate-200 bg-white">
                  <button type="button" onClick={() => setCollapsed(new Set())} title="Expand all" aria-label="Expand all" className="rounded-l-xl p-2 text-slate-500 hover:bg-slate-50 hover:text-indigo-600"><ChevronsUpDown className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => setCollapsed(new Set(nodes.filter((n) => (children.get(n.id) || []).length > 0).map((n) => n.id)))} title="Collapse all" aria-label="Collapse all" className="rounded-r-xl border-l border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-indigo-600"><ChevronsDownUp className="h-3.5 w-3.5" /></button>
                </div>
                <div className="flex items-center rounded-xl border border-slate-200 bg-white">
                  <button type="button" onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - 0.1).toFixed(2)))} disabled={zoom <= MIN_ZOOM} aria-label="Zoom out" className="rounded-l-xl p-2 text-slate-500 hover:bg-slate-50 hover:text-indigo-600 disabled:opacity-40">
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => setZoom(1)} className="min-w-[3rem] border-x border-slate-200 px-2 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50" title="Reset zoom">
                    {Math.round(zoom * 100)}%
                  </button>
                  <button type="button" onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + 0.1).toFixed(2)))} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" className="rounded-r-xl p-2 text-slate-500 hover:bg-slate-50 hover:text-indigo-600 disabled:opacity-40">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {filterActive && matchedIds.size === 0 && (
              <p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-700">Nothing on the chart matches these filters.</p>
            )}

            <div
              className="relative max-h-[70vh] min-h-[420px] overflow-auto bg-[radial-gradient(circle_at_1px_1px,rgba(100,116,139,0.18)_1px,transparent_0)] [background-size:22px_22px] p-8"
              tabIndex={0}
              aria-label="Company structure chart"
            >
              <div className="oc-tree mx-auto w-max min-w-full" style={{ zoom }}>
                <ul>{visibleRoots.map(renderBranch)}</ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500">
              <span className="font-semibold text-slate-600">Colours</span>
              {Object.entries(COLORS).map(([key, c]) => (
                <span key={key} className="inline-flex items-center gap-1.5">
                  <span className={cn("h-2.5 w-2.5 rounded-full", c.swatch)} />
                  {c.label}
                </span>
              ))}
              <span className="ml-auto hidden sm:inline">Tip: use the branch icon on any box to see only that team.</span>
            </div>
          </div>
        </>
      )}

      {form && (
        <Modal
          onClose={() => setForm(null)}
          title={form.id ? "Edit role" : "Add role"}
          description="Each box is a role. Link a real employee, or leave the person empty for an open position."
          icon={<Network className="h-5 w-5" />}
          busy={saving}
          onSubmit={save}
          footer={
            <>
              <button type="button" onClick={() => setForm(null)} disabled={saving} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
              <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-500 disabled:opacity-60">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {form.id ? "Save changes" : "Add to chart"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Role / title *</span>
              <input
                list="org-chart-roles"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                maxLength={80}
                autoFocus
                placeholder="e.g. Founder, HR Manager, Web Developer"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
              <datalist id="org-chart-roles">{ROLE_SUGGESTIONS.map((r) => <option key={r} value={r} />)}</datalist>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Department <span className="font-normal text-slate-400">(optional, used for the department filter)</span></span>
              <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} className="w-full">
                <option value="">No department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Reports to</span>
              <Select value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })} className="w-full">
                <option value="">Top of the chart</option>
                {parentOptions.map((n) => (
                  <option key={n.id} value={n.id}>{n.title}{n.members[0]?.name ? ` · ${n.members[0].name}${n.members.length > 1 ? ` +${n.members.length - 1}` : ""}` : ""}</option>
                ))}
              </Select>
            </label>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">People in this role <span className="font-normal text-slate-400">(add more than one, e.g. two founders)</span></span>
              <div className="space-y-2">
                {form.people.map((person, index) => (
                  <div key={index} className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Select
                        value={person.employeeId}
                        aria-label={`Employee ${index + 1}`}
                        onChange={(e) => setForm({ ...form, people: form.people.map((p, i) => (i === index ? { employeeId: e.target.value, personName: "", label: p.label } : p)) })}
                        className="w-full"
                      >
                        <option value="">Choose an employee…</option>
                        {activeEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {[emp.firstName, emp.lastName].filter(Boolean).join(" ")}{emp.employeeCode ? ` (${emp.employeeCode})` : ""}
                          </option>
                        ))}
                      </Select>
                      {!person.employeeId && (
                        <input
                          value={person.personName}
                          onChange={(e) => setForm({ ...form, people: form.people.map((p, i) => (i === index ? { ...p, personName: e.target.value } : p)) })}
                          maxLength={80}
                          aria-label={`Name ${index + 1}`}
                          placeholder="…or type a name (not an employee here)"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                        />
                      )}
                      <input
                        list="org-chart-person-labels"
                        value={person.label}
                        onChange={(e) => setForm({ ...form, people: form.people.map((p, i) => (i === index ? { ...p, label: e.target.value } : p)) })}
                        maxLength={40}
                        aria-label={`Title on the chart ${index + 1}`}
                        placeholder="Title shown on the chart (Owner, Partner…) — optional"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    {form.people.length > 1 && (
                      <button type="button" aria-label="Remove this person" onClick={() => setForm({ ...form, people: form.people.filter((_, i) => i !== index) })} className="mt-1 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {form.people.length < 40 && (
                <button type="button" onClick={() => setForm({ ...form, people: [...form.people, { employeeId: "", personName: "", label: "" }] })} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-500">
                  <Plus className="h-3.5 w-3.5" /> Add another person
                </button>
              )}
              <datalist id="org-chart-person-labels">{PERSON_LABELS.map((l) => <option key={l} value={l} />)}</datalist>
              <p className="mt-1.5 text-[11px] text-slate-400">Leave empty for an open position. The title is for the chart only; it does not change anyone's login role.</p>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Colour</span>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Box colour">
                {Object.entries(COLORS).map(([key, c]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={form.color === key}
                    aria-label={c.label}
                    title={c.label}
                    onClick={() => setForm({ ...form, color: key })}
                    className={cn("h-8 w-8 rounded-full transition", c.swatch, form.color === key ? "ring-2 ring-offset-2 ring-slate-900" : "opacity-70 hover:opacity-100")}
                  />
                ))}
              </div>
            </div>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Short note <span className="font-normal text-slate-400">(optional)</span></span>
              <textarea
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                maxLength={300}
                rows={2}
                placeholder="What this role looks after"
                className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </label>
          </div>
        </Modal>
      )}

      {person && (
        <Modal
          onClose={() => setPerson(null)}
          title={`Edit ${person.member.name || "person"}`}
          description="The title is shown on the chart. Designation, department and login role update the employee's profile."
          icon={<Pencil className="h-5 w-5" />}
          busy={savingPerson}
          onSubmit={savePerson}
          footer={
            <>
              <button type="button" onClick={() => setPerson(null)} disabled={savingPerson} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
              <button type="submit" disabled={savingPerson || person.loading} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-500 disabled:opacity-60">{savingPerson && <Loader2 className="h-4 w-4 animate-spin" />}Save</button>
            </>
          }
        >
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Title on the chart</span>
              <input list="org-chart-person-labels" value={person.label} onChange={(e) => setPerson({ ...person, label: e.target.value })} maxLength={40} placeholder="Owner, Partner, Co-founder…" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20" />
              <datalist id="org-chart-person-labels">{PERSON_LABELS.map((l) => <option key={l} value={l} />)}</datalist>
            </label>
            {person.member.employeeId ? (
              person.loading ? (
                <div className="flex items-center gap-2 py-4 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Loading profile…</div>
              ) : (
                <>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">Designation</span>
                    <input value={person.designation} onChange={(e) => setPerson({ ...person, designation: e.target.value })} maxLength={80} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20" />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">Department</span>
                    <Select value={person.departmentId} onChange={(e) => setPerson({ ...person, departmentId: e.target.value })} className="w-full">
                      <option value="">No department</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </Select>
                  </label>
                  {canTransfer && person.role && !["SUPER_ADMIN", "DEVELOPER"].includes(person.role) && (
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">Login role</span>
                      <Select value={person.role} onChange={(e) => setPerson({ ...person, role: e.target.value })} className="w-full">
                        {LOGIN_ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </Select>
                      <span className="mt-1 block text-[11px] text-slate-400">Changes what this person can open and approve. You cannot change your own role.</span>
                    </label>
                  )}
                </>
              )
            ) : (
              <p className="text-xs text-slate-500">This person was typed in by name, so only the chart title can be changed.</p>
            )}
          </div>
        </Modal>
      )}

      {showHistory && (
        <Modal onClose={() => setShowHistory(false)} title="Chart change history" description="Every manual and automatic change, newest first. Records are kept even after people leave." icon={<History className="h-5 w-5" />} size="xl">
          {historyLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Loading…</div>
          ) : history.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No changes recorded yet.</p>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
              {history.map((h) => (
                <li key={h.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{HISTORY_LABELS[h.action] || h.action}</span>
                    {h.role && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{h.role}</span>}
                    {h.employee && <span className="text-slate-600">{h.employee}</span>}
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", h.source === "AUTO" ? "bg-sky-50 text-sky-700" : "bg-indigo-50 text-indigo-700")}>{h.source === "AUTO" ? "Automatic" : "Manual"}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {new Date(h.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })} · by {h.performedBy}{h.reason ? ` · ${h.reason.replace(/^EXIT_COMPLETED.*/, "Exit completed").replaceAll("_", " ").toLowerCase()}` : ""}
                  </p>
                  {(h.previousValue || h.newValue) && (
                    <p className="mt-1 break-words rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-500">
                      {h.previousValue ? `Before: ${JSON.stringify(h.previousValue)}` : ""}{h.previousValue && h.newValue ? "  →  " : ""}{h.newValue ? `After: ${JSON.stringify(h.newValue)}` : ""}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {transfer && (
        <Modal
          onClose={() => setTransfer(null)}
          title="Hand over a manager's team"
          description="When a manager leaves, either name an acting manager for their role, or move their direct reports to someone else."
          icon={<ArrowRightLeft className="h-5 w-5" />}
          busy={transferring}
          onSubmit={submitTransfer}
          footer={
            <>
              <button type="button" onClick={() => setTransfer(null)} disabled={transferring} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
              <button type="submit" disabled={transferring} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-500 disabled:opacity-60">{transferring && <Loader2 className="h-4 w-4 animate-spin" />}Confirm handover</button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {([["ACTING", "Acting manager", "Shown on the role while it is open. Reporting lines stay as they are."], ["PERMANENT", "Transfer reporting", "Direct reports now report to the new person, and the chart follows."]] as const).map(([mode, label, hint]) => (
                <button key={mode} type="button" onClick={() => setTransfer({ ...transfer, mode })} aria-pressed={transfer.mode === mode} className={cn("rounded-xl border p-3 text-left transition", transfer.mode === mode ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-100" : "border-slate-200 hover:border-slate-300")}>
                  <span className="block text-sm font-semibold text-slate-900">{label}</span>
                  <span className="mt-0.5 block text-[11px] text-slate-500">{hint}</span>
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Outgoing manager *</span>
              <Select value={transfer.fromEmployeeId} onChange={(e) => setTransfer({ ...transfer, fromEmployeeId: e.target.value })} className="w-full">
                <option value="">Choose…</option>
                {employees.map((emp) => <option key={emp.id} value={emp.id}>{[emp.firstName, emp.lastName].filter(Boolean).join(" ")}{emp.employeeCode ? ` (${emp.employeeCode})` : ""}{emp.status && emp.status !== "ACTIVE" ? ` · ${emp.status.replaceAll("_", " ").toLowerCase()}` : ""}</option>)}
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">{transfer.mode === "ACTING" ? "Acting manager *" : "New reporting manager *"}</span>
              <Select value={transfer.toEmployeeId} onChange={(e) => setTransfer({ ...transfer, toEmployeeId: e.target.value })} className="w-full">
                <option value="">Choose an active employee…</option>
                {activeEmployees.filter((emp) => emp.id !== transfer.fromEmployeeId).map((emp) => <option key={emp.id} value={emp.id}>{[emp.firstName, emp.lastName].filter(Boolean).join(" ")}{emp.employeeCode ? ` (${emp.employeeCode})` : ""}</option>)}
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Reason <span className="font-normal text-slate-400">(kept in the history)</span></span>
              <input value={transfer.reason} onChange={(e) => setTransfer({ ...transfer, reason: e.target.value })} maxLength={300} placeholder="e.g. Manager resigned, last day 31 Dec" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20" />
            </label>
          </div>
        </Modal>
      )}

      {removeTarget && (
        <Modal
          onClose={() => setRemoveTarget(null)}
          title="Remove from chart?"
          size="sm"
          busy={saving}
          footer={
            <>
              <button type="button" onClick={() => setRemoveTarget(null)} disabled={saving} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">Keep it</button>
              <button type="button" onClick={confirmRemove} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Remove
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-slate-600">
            <strong className="text-slate-900">{removeTarget.title}</strong>
            {removeTarget.members.length ? ` (${removeTarget.members.map((m) => m.name).join(", ")})` : ""} will be removed from the chart
            {(teamSizes.get(removeTarget.id) || 0) > 0 ? `, together with the ${teamSizes.get(removeTarget.id)} role${teamSizes.get(removeTarget.id) === 1 ? "" : "s"} below it` : ""}.
            No employee record is changed.
          </p>
        </Modal>
      )}
    </div>
  );
}

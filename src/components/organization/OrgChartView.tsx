"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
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
import { employeesApi, orgChartApi } from "@/lib/api";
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
}

interface ChartNode {
  id: string;
  parentId: string | null;
  title: string;
  color: string;
  note: string | null;
  sortOrder: number;
  members: ChartMember[];
}

interface EmployeeOption {
  id: string;
  firstName: string;
  lastName?: string | null;
  employeeCode?: string | null;
  designation?: string | null;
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
}

function NodeCard({ node, childCount, teamCount, collapsed, matched, dimmed, editing, onToggle, onFocus, onAdd, onEdit, onRemove }: CardProps) {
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
        {node.members.length === 0 ? (
          <div className="mt-2 flex items-center gap-2.5">
            <Avatar fallbackText={node.title} gradient={color.gradient} size={40} />
            <p className="text-xs italic text-slate-400">Open position</p>
          </div>
        ) : (
          <div className="mt-2 space-y-2">
            {node.members.map((m) => (
              <div key={m.id} className="flex items-center gap-2.5">
                <Avatar member={m} fallbackText={node.title} gradient={color.gradient} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-slate-800" title={m.name || undefined}>{m.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{m.designation || m.department || "Team member"}</p>
                </div>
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

interface FormPerson { employeeId: string; personName: string }

interface FormState {
  id?: string;
  title: string;
  people: FormPerson[];
  parentId: string;
  color: string;
  note: string;
}

const emptyForm = (parentId = ""): FormState => ({ title: "", people: [{ employeeId: "", personName: "" }], parentId, color: "indigo", note: "" });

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
  const matchedIds = useMemo(() => {
    if (!search) return new Set<string>();
    return new Set(nodes.filter((n) => `${n.title} ${n.members.map((m) => `${m.name || ""} ${m.department || ""}`).join(" ")}`.toLowerCase().includes(search)).map((n) => n.id));
  }, [nodes, search]);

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
      people: node.members.length ? node.members.map((m) => ({ employeeId: m.employeeId || "", personName: m.employeeId ? "" : m.name || "" })) : [{ employeeId: "", personName: "" }],
      parentId: node.parentId || "",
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
        .map((p) => ({ employeeId: p.employeeId || null, personName: p.employeeId ? null : p.personName.trim() || null }))
        .filter((p) => p.employeeId || p.personName),
      parentId: form.parentId || null,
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

  const renderBranch = (node: ChartNode): React.ReactNode => {
    const kids = children.get(node.id) || [];
    const isCollapsed = collapsed.has(node.id) && !search;
    return (
      <li key={node.id}>
        <NodeCard
          node={node}
          childCount={kids.length}
          teamCount={teamSizes.get(node.id) || 0}
          collapsed={isCollapsed}
          matched={matchedIds.has(node.id)}
          dimmed={!!search && !matchedIds.has(node.id)}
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
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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

            {search && matchedIds.size === 0 && (
              <p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-700">Nothing on the chart matches &ldquo;{query.trim()}&rdquo;.</p>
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
                        onChange={(e) => setForm({ ...form, people: form.people.map((p, i) => (i === index ? { employeeId: e.target.value, personName: "" } : p)) })}
                        className="w-full"
                      >
                        <option value="">Choose an employee…</option>
                        {employees.map((emp) => (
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
                    </div>
                    {form.people.length > 1 && (
                      <button type="button" aria-label="Remove this person" onClick={() => setForm({ ...form, people: form.people.filter((_, i) => i !== index) })} className="mt-1 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {form.people.length < 12 && (
                <button type="button" onClick={() => setForm({ ...form, people: [...form.people, { employeeId: "", personName: "" }] })} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-500">
                  <Plus className="h-3.5 w-3.5" /> Add another person
                </button>
              )}
              <p className="mt-1.5 text-[11px] text-slate-400">Leave empty for an open position.</p>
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

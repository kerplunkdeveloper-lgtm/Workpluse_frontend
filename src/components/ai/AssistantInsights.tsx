"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Coins, MessageSquareWarning, RefreshCw, ThumbsDown, ThumbsUp, Users, Wrench } from "lucide-react";
import { toast } from "sonner";
import { aiApi } from "@/lib/api";

type Overview = {
  period: { from: string; to: string };
  settings: { enabled: boolean; monthlyBudget: number | null; canEdit: boolean };
  limits: { monthlyTokenLimit: number | null; dailyMessageLimit: number | null };
  usage: { inputTokens: number; outputTokens: number; totalTokens: number; estimatedCost: number; requests: number; activeUsers: number; tokenLimitUsedPercent: number | null };
  topUsers: { user: string; role: string | null; requests: number; tokens: number }[];
  tools: { tool: string; success: number; failed: number }[];
  recentFailures: { id: string; tool: string; at: string; user: string }[];
  feedback: { up: number; down: number };
  downVoted: { id: string; question: string | null; answer: string; note: string | null; at: string }[];
};

const fmt = (value: number) => new Intl.NumberFormat().format(Math.round(value || 0));
const toolName = (value: string) => value.replace(/:confirmed$/, " (confirmed)").replace(/^get|^search/, "").replace(/([A-Z])/g, " $1").trim();

export default function AssistantInsights() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [budget, setBudget] = useState("");
  const [saving, setSaving] = useState(false);

  // State changes happen only after the request settles; `loading` starts true
  // for the first load and `refresh` sets it for later ones.
  const load = useCallback(async () => {
    try {
      const response = await aiApi.adminOverview();
      setError("");
      setData(response.data);
      setBudget(response.data?.settings?.monthlyBudget == null ? "" : String(response.data.settings.monthlyBudget));
    } catch (err: any) {
      setError(err?.response?.data?.message || "Could not load AI insights.");
    } finally { setLoading(false); }
  }, []);
  const refresh = () => { setLoading(true); void load(); };

  useEffect(() => { void load(); }, [load]);

  const save = async (patch: { enabled?: boolean; monthlyBudget?: number | null }) => {
    setSaving(true);
    try {
      await aiApi.updateSettings(patch);
      toast.success("AI settings saved");
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not save AI settings.");
    } finally { setSaving(false); }
  };

  if (loading && !data) return <div className="p-8 text-sm text-slate-500">Loading AI insights…</div>;
  if (error) return <div className="mx-auto max-w-3xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">{error}</div>;
  if (!data) return null;

  const satisfaction = data.feedback.up + data.feedback.down ? Math.round((data.feedback.up / (data.feedback.up + data.feedback.down)) * 100) : null;
  const stat = (icon: ReactNode, name: string, value: string, hint?: string) => <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="flex items-center gap-2 text-xs font-semibold text-slate-500">{icon}{name}</p><p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>{hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}</div>;

  return <div className="mx-auto max-w-6xl space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><Link href="/assistant" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700"><ArrowLeft className="h-3.5 w-3.5" /> AI Assistant</Link><h1 className="mt-1 text-2xl font-bold text-slate-900">AI Assistant insights</h1><p className="text-sm text-slate-500">This month: {data.period.from} to {data.period.to}</p></div>
      <button onClick={refresh} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {stat(<Coins className="h-4 w-4" />, "Estimated cost", `$${data.usage.estimatedCost.toFixed(2)}`, data.settings.monthlyBudget ? `Budget $${data.settings.monthlyBudget}` : "No budget set")}
      {stat(<Wrench className="h-4 w-4" />, "Tokens used", fmt(data.usage.totalTokens), data.limits.monthlyTokenLimit ? `${data.usage.tokenLimitUsedPercent}% of ${fmt(data.limits.monthlyTokenLimit)} monthly limit` : "No monthly token limit")}
      {stat(<Users className="h-4 w-4" />, "Active users", fmt(data.usage.activeUsers), `${fmt(data.usage.requests)} AI answers`)}
      {stat(<ThumbsUp className="h-4 w-4" />, "Helpful answers", satisfaction == null ? "—" : `${satisfaction}%`, `${data.feedback.up} up · ${data.feedback.down} down`)}
    </div>

    {data.settings.canEdit && <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-bold text-slate-900">Settings</h2>
      <div className="mt-3 flex flex-wrap items-end gap-6">
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={data.settings.enabled} disabled={saving} onChange={(e) => void save({ enabled: e.target.checked })} className="h-4 w-4 rounded border-slate-300" /> AI Assistant on for this organization</label>
        <form onSubmit={(e) => { e.preventDefault(); void save({ monthlyBudget: budget.trim() === "" ? null : Number(budget) }); }} className="flex items-end gap-2">
          <label className="text-xs font-semibold text-slate-500">Monthly budget (USD, empty = none)<input value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="mt-1 block w-40 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-400" /></label>
          <button disabled={saving} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Save</button>
        </form>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">When the budget is reached, questions that need the AI model are paused until next month. Quick answers like today&apos;s attendance keep working.</p>
    </section>}

    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><ThumbsDown className="h-4 w-4 text-rose-500" /> Answers marked not helpful</h2>
        {!data.downVoted.length ? <p className="mt-3 text-sm text-slate-400">No down-voted answers yet.</p> : <ul className="mt-3 space-y-3">{data.downVoted.map((row) => <li key={row.id} className="rounded-xl bg-slate-50 p-3 text-xs"><p className="font-semibold text-slate-800">Q: {row.question || "—"}</p><p className="mt-1 line-clamp-3 text-slate-600">A: {row.answer}</p>{row.note && <p className="mt-1 text-rose-700">Feedback: {row.note}</p>}<p className="mt-1 text-[10px] text-slate-400">{new Date(row.at).toLocaleString()}</p></li>)}</ul>}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><MessageSquareWarning className="h-4 w-4 text-amber-500" /> Tool calls this month</h2>
        {!data.tools.length ? <p className="mt-3 text-sm text-slate-400">No tool calls yet.</p> : <table className="mt-3 w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="py-1 font-medium">Tool</th><th className="py-1 text-right font-medium">OK</th><th className="py-1 text-right font-medium">Failed</th></tr></thead><tbody className="divide-y divide-slate-100">{data.tools.map((row) => <tr key={row.tool}><td className="py-1.5 text-slate-700">{toolName(row.tool)}</td><td className="py-1.5 text-right">{row.success}</td><td className={`py-1.5 text-right ${row.failed ? "font-semibold text-rose-600" : ""}`}>{row.failed}</td></tr>)}</tbody></table>}
        {data.recentFailures.length > 0 && <><h3 className="mt-4 text-xs font-bold text-slate-700">Recent failures</h3><ul className="mt-2 space-y-1 text-xs text-slate-600">{data.recentFailures.slice(0, 8).map((row) => <li key={row.id}>{toolName(row.tool)} · {row.user} · {new Date(row.at).toLocaleString()}</li>)}</ul></>}
      </section>
    </div>

    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-bold text-slate-900">Top users</h2>
      {!data.topUsers.length ? <p className="mt-3 text-sm text-slate-400">No usage yet this month.</p> : <table className="mt-3 w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="py-1 font-medium">User</th><th className="py-1 font-medium">Role</th><th className="py-1 text-right font-medium">Answers</th><th className="py-1 text-right font-medium">Tokens</th></tr></thead><tbody className="divide-y divide-slate-100">{data.topUsers.map((row, index) => <tr key={`${row.user}-${index}`}><td className="py-1.5 text-slate-700">{row.user}</td><td className="py-1.5 text-slate-500">{row.role || "—"}</td><td className="py-1.5 text-right">{fmt(row.requests)}</td><td className="py-1.5 text-right">{fmt(row.tokens)}</td></tr>)}</tbody></table>}
    </section>
  </div>;
}

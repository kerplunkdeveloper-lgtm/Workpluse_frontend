"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { assetsApi } from "@/lib/api";
import { toast } from "sonner";
import { Laptop, Plus, RefreshCw, ClipboardList, FolderTree } from "lucide-react";

type Category = { id: string; name: string; parentId?: string | null; approvalStatus?: string; active?: boolean };
type AssetRow = { id: string; name: string; category: string; ownershipType: string; approvalStatus: string; assetCode: string; createdAt: string; rejectedReason?: string | null; approvals?: Array<{ stage: string; decision: string }> };
const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100";

export function MyAssetsPanel() {
  const router = useRouter();
  const { role, user } = useAuth();
  const employeeId = user?.employee?.id;
  const canReviewAssets = ["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"].includes(String(role));
  const canManageAssetCategories = ["SUPER_ADMIN", "COMPANY_ADMIN", "HR"].includes(String(role));
  const canSubmitAssets = Boolean(employeeId);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<AssetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [categoryRequest, setCategoryRequest] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [form, setForm] = useState({ name: "", categoryId: "", ownershipType: "EMPLOYEE_OWNED", brand: "", modelNumber: "", serialNumber: "", purchaseDate: "", purchaseCost: "", warrantyExpiry: "", condition: "GOOD", usagePurpose: "", notes: "" });
  async function load() {
    setLoading(true);
    try { const [c, a] = await Promise.all([assetsApi.getCategories(), employeeId ? assetsApi.getMySubmissions() : Promise.resolve({ data: [] })]); setCategories(c.data || []); setItems(a.data || []); }
    catch { toast.error("Could not load your assets"); }
    finally { setLoading(false); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [employeeId]);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true);
    try { await assetsApi.submitSelf({ ...form, purchaseCost: form.purchaseCost || undefined, purchaseDate: form.purchaseDate || undefined, warrantyExpiry: form.warrantyExpiry || undefined }); toast.success("Asset sent for approval"); setFormOpen(false); setForm({ name: "", categoryId: "", ownershipType: "EMPLOYEE_OWNED", brand: "", modelNumber: "", serialNumber: "", purchaseDate: "", purchaseCost: "", warrantyExpiry: "", condition: "GOOD", usagePurpose: "", notes: "" }); await load(); }
    catch (error: any) { toast.error(error?.response?.data?.message || "Could not submit this asset"); }
    finally { setSaving(false); }
  }
  async function resubmit(item: AssetRow) {
    const name = window.prompt("Update the asset name if needed", item.name);
    if (!name?.trim()) return;
    const notes = window.prompt("Update asset notes or add the requested correction", item.rejectedReason || "");
    if (notes === null) return;
    try { await assetsApi.resubmit(item.id, { name, notes }); toast.success("Asset resubmitted for approval"); await load(); }
    catch (error: any) { toast.error(error?.response?.data?.message || "Could not resubmit this asset"); }
  }
  async function requestCategory() {
    if (!categoryName.trim()) return;
    try { await assetsApi.createCategory({ name: categoryName.trim() }); toast.success("Category request sent to HR"); setCategoryName(""); setCategoryRequest(false); }
    catch (error: any) { toast.error(error?.response?.data?.message || "Could not request category"); }
  }
  const availableCategories = categories.filter(category => category.active !== false && (!category.approvalStatus || category.approvalStatus === "APPROVED"));
  const categoryLabel = (category: Category) => {
    const parent = categories.find(candidate => candidate.id === category.parentId);
    return parent ? `${parent.name} / ${category.name}` : category.name;
  };
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Laptop className="h-5 w-5" /></div><div><h2 className="text-lg font-bold text-slate-900">Asset requests & registration</h2><p className="mt-1 text-sm text-slate-500">Submit equipment and follow the company review process.</p></div></div><div className="flex flex-wrap items-center gap-2">{canReviewAssets && <button type="button" onClick={() => router.push("/asset-approvals")} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"><ClipboardList size={17} />Review requests</button>}{canManageAssetCategories && <button type="button" onClick={() => router.push("/asset-categories")} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><FolderTree size={17} />Categories & settings</button>}<button onClick={load} className="rounded-xl border border-slate-200 p-2.5 text-slate-600" aria-label="Refresh asset requests"><RefreshCw size={18} /></button>{canSubmitAssets && <button onClick={() => setFormOpen(!formOpen)} className="flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"><Plus size={17} /> Add asset</button>}</div></header>
    {formOpen && canSubmitAssets && <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-3"><h2 className="sm:col-span-2 lg:col-span-3 text-lg font-semibold">Register an asset</h2>
      <label className="text-sm font-medium text-slate-700">Asset name *<input required maxLength={120} className={`${inputClass} mt-1`} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
      <label className="text-sm font-medium text-slate-700">Category *<select required className={`${inputClass} mt-1`} value={form.categoryId} onChange={e => setForm({ ...form, categoryId: e.target.value })}><option value="">Choose category</option>{availableCategories.map(c => <option key={c.id} value={c.id}>{categoryLabel(c)}</option>)}</select><button type="button" onClick={() => setCategoryRequest(!categoryRequest)} className="mt-1 text-xs font-semibold text-indigo-700">Request a new category</button></label>
      {categoryRequest && <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3"><label className="flex-1 text-sm font-medium text-slate-700">New category name<input className={`${inputClass} mt-1`} value={categoryName} onChange={e => setCategoryName(e.target.value)} maxLength={100} /></label><button type="button" onClick={requestCategory} className="rounded-xl border border-indigo-200 px-4 py-2.5 text-sm font-semibold text-indigo-700">Send request</button></div>}
      <label className="text-sm font-medium text-slate-700">Ownership *<select className={`${inputClass} mt-1`} value={form.ownershipType} onChange={e => setForm({ ...form, ownershipType: e.target.value })}><option value="EMPLOYEE_OWNED">Employee owned (BYOD)</option><option value="COMPANY_OWNED">Company owned</option><option value="RENTED">Rented / third-party</option></select></label>
      <label className="text-sm font-medium text-slate-700">Brand<input className={`${inputClass} mt-1`} value={form.brand} onChange={e => setForm({ ...form, brand: e.target.value })} /></label>
      <label className="text-sm font-medium text-slate-700">Model<input className={`${inputClass} mt-1`} value={form.modelNumber} onChange={e => setForm({ ...form, modelNumber: e.target.value })} /></label>
      <label className="text-sm font-medium text-slate-700">Serial number<input className={`${inputClass} mt-1`} value={form.serialNumber} onChange={e => setForm({ ...form, serialNumber: e.target.value })} /></label>
      <label className="text-sm font-medium text-slate-700">Purchase date<input type="date" className={`${inputClass} mt-1`} value={form.purchaseDate} onChange={e => setForm({ ...form, purchaseDate: e.target.value })} /></label>
      <label className="text-sm font-medium text-slate-700">Purchase value<input type="number" min="0" step="0.01" className={`${inputClass} mt-1`} value={form.purchaseCost} onChange={e => setForm({ ...form, purchaseCost: e.target.value })} /></label>
      <label className="text-sm font-medium text-slate-700">Warranty expiry<input type="date" className={`${inputClass} mt-1`} value={form.warrantyExpiry} onChange={e => setForm({ ...form, warrantyExpiry: e.target.value })} /></label>
      <label className="text-sm font-medium text-slate-700 sm:col-span-2">Work use<input className={`${inputClass} mt-1`} value={form.usagePurpose} onChange={e => setForm({ ...form, usagePurpose: e.target.value })} placeholder="How is this used for work?" /></label>
      <label className="text-sm font-medium text-slate-700 sm:col-span-2 lg:col-span-3">Notes<textarea className={`${inputClass} mt-1`} rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></label>
      <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3"><button type="button" onClick={() => setFormOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button><button disabled={saving} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Submitting…" : "Submit for approval"}</button></div>
    </form>}
    {canSubmitAssets && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 px-5 py-4"><h3 className="font-semibold text-slate-900">Your asset submissions</h3><p className="mt-1 text-xs text-slate-500">Follow approval status and respond to correction requests.</p></div>{loading ? <div className="space-y-3 p-5" aria-busy="true">{[1,2,3].map(i => <div key={i} className="skeleton-shimmer h-14 rounded-xl" />)}</div> : items.length ? <div className="divide-y divide-slate-100">{items.map(item => { const pendingStage = item.approvals?.find(approval => approval.decision === "PENDING")?.stage; return <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><div className="font-semibold text-slate-900">{item.name}</div><div className="mt-1 text-xs text-slate-500">{item.category} · {item.ownershipType.replaceAll("_", " ")} · {item.assetCode}</div>{pendingStage && <p className="mt-1 text-xs font-medium text-indigo-700">Waiting for {pendingStage === "ADMIN" ? "HR / company admin" : "manager"} review. Another eligible reviewer must approve your submission.</p>}{item.rejectedReason && <p className="mt-1 text-sm text-amber-700">Reviewer: {item.rejectedReason}</p>}</div><div className="flex items-center gap-2"><span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">{item.approvalStatus.replaceAll("_", " ")}</span>{["REJECTED", "CORRECTION_REQUIRED"].includes(item.approvalStatus) && <button onClick={() => resubmit(item)} className="rounded-xl border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-700">Correct & resubmit</button>}</div></div>; })}</div> : <div className="px-6 py-12 text-center"><Laptop className="mx-auto text-slate-300" /><p className="mt-3 font-semibold text-slate-700">No assets registered yet</p><p className="mt-1 text-sm text-slate-500">Use Add asset to submit equipment for review.</p></div>}</section>}
  </div>;
}


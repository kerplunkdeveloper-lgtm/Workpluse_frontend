"use client";

import { useEffect, useState } from "react";
import { MapPin, Save, Loader2, Clock3, ArrowUpRight, Plane, ShieldCheck, Plus, Trash2, X, Pencil } from "lucide-react";
import { branchesApi, policyApi, travelAllowancesApi } from "@/lib/api";
import { toast } from "sonner";

type LocationRow = { id: string; name: string; address?: string | null; latitude?: number | string | null; longitude?: number | string | null; travelHours?: number | string | null };

const unwrap = (response: any) => response?.data?.data ?? response?.data ?? response;
const messageOf = (error: any) => error?.response?.data?.message || error?.message || "Could not save travel policy";

export default function TravelAllowanceSettings() {
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [multiplier, setMultiplier] = useState("1");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null);
  const [locationDraft, setLocationDraft] = useState({ name: "", address: "" });
  const [savingLocationId, setSavingLocationId] = useState<string | null>(null);
  const [newLocation, setNewLocation] = useState({ name: "", address: "", travelHours: "0" });

  const load = async () => {
    setLoading(true);
    try {
      const payload = unwrap(await travelAllowancesApi.locations());
      setLocations(Array.isArray(payload?.locations) ? payload.locations.map((location: LocationRow) => ({ ...location, travelHours: location.travelHours ?? 0 })) : []);
      setEnabled(payload?.enabled !== false);
      setMultiplier(String(payload?.multiplier ?? 1));
    } catch (error) { toast.error(messageOf(error)); }
    finally { setLoading(false); }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const updateHours = (id: string, value: string) => setLocations((current) => current.map((row) => row.id === id ? { ...row, travelHours: value } : row));
  const saveLocationDetails = async (row: LocationRow) => {
    const name = locationDraft.name.trim();
    if (!name) return toast.error("Enter a location name.");
    setSavingLocationId(row.id);
    try {
      const result = await branchesApi.update(row.id, { name, address: locationDraft.address.trim() });
      if (result?.success === false) throw new Error(result?.message || "Could not update location");
      toast.success(`${name} updated.`);
      setEditingLocationId(null);
      await load();
    } catch (error) { toast.error(messageOf(error)); }
    finally { setSavingLocationId(null); }
  };
  const addLocation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAdding(true);
    try {
      const travelHours = Number(newLocation.travelHours);
      if (!Number.isFinite(travelHours) || travelHours < 0 || travelHours > 24) {
        toast.error("Travel hours must be between 0 and 24.");
        return;
      }
      const result = await branchesApi.create({ name: newLocation.name, address: newLocation.address, travelDestination: true, radiusMeters: 200 });
      if (result?.success === false) throw new Error(result?.message || "Could not add destination");
      const createdLocation = unwrap(result);
      if (!createdLocation?.id) throw new Error("Location was created, but its ID was not returned. Refresh and set its travel hours in the list.");
      try {
        const hoursResult = await travelAllowancesApi.saveLocations([{ branchId: createdLocation.id, travelHours }]);
        if (hoursResult?.success === false) throw new Error(hoursResult?.message || "Could not save travel hours");
      } catch (error) {
        setNewLocation({ name: "", address: "", travelHours: "0" });
        setAddOpen(false);
        await load();
        toast.error(`Location added, but travel hours were not saved: ${messageOf(error)}`);
        return;
      }
      toast.success("Location and travel hours added.");
      setNewLocation({ name: "", address: "", travelHours: "0" });
      setAddOpen(false);
      await load();
    } catch (error) { toast.error(messageOf(error)); }
    finally { setAdding(false); }
  };
  const removeLocation = async (row: LocationRow) => {
    if (!window.confirm(`Remove ${row.name} from shoot travel destinations? The branch and employee assignments will remain.`)) return;
    try {
      const result = await travelAllowancesApi.removeLocation(row.id);
      if (result?.success === false) throw new Error(result?.message || "Could not remove destination");
      toast.success(`${row.name} removed from shoot travel destinations. The branch is unchanged.`);
      await load();
    } catch (error) { toast.error(messageOf(error)); }
  };
  const save = async () => {
    const multiplierValue = Number(multiplier);
    if (!Number.isFinite(multiplierValue) || multiplierValue < 0 || multiplierValue > 10) return toast.error("Multiplier must be between 0 and 10.");
    setSaving(true);
    try {
      const policyResult = await policyApi.update({ travelAllowanceEnabled: enabled, travelAllowanceMultiplier: multiplierValue });
      if (policyResult?.success === false) throw new Error(policyResult?.message || "Could not save policy settings");
      const result = await travelAllowancesApi.saveLocations(locations.map((row) => ({
        branchId: row.id,
        travelHours: row.travelHours === "" || row.travelHours == null ? null : Number(row.travelHours),
      })));
      if (result?.success === false) throw new Error(result?.message || "Could not save location travel hours");
      toast.success("Travel allowance policy saved");
      await load();
    } catch (error) { toast.error(messageOf(error)); }
    finally { setSaving(false); }
  };

  return (
    <section id="travel-allowance-policy" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_32px_-24px_rgba(15,23,42,0.22)] sm:p-6" aria-labelledby="travel-allowance-heading">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="rounded-2xl bg-sky-600 p-2.5 text-white"><Plane className="h-5 w-5" /></span>
          <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-sky-700">Company travel policy</p><h2 id="travel-allowance-heading" className="mt-1 text-lg font-bold text-slate-950">Location-based travel allowance</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">Use your existing branch locations as destinations. Employees choose a location and the configured travel hours fill in automatically.</p></div>
        </div>
        <button type="button" onClick={() => void save()} disabled={saving || loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{saving ? "Saving…" : "Save travel policy"}
        </button>
      </header>

      <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_220px]">
        <label className="flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
          <span><strong className="block text-sm text-slate-900">Enable travel allowance claims</strong><small className="mt-1 block text-xs text-slate-500">Employees can request, complete and submit a trip for approval.</small></span>
          <input aria-label="Enable travel allowance claims" type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="h-5 w-5 accent-indigo-600" />
        </label>
        <label className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3"><span className="block text-xs font-bold text-slate-700">Allowance multiplier</span><span className="mt-2 flex items-center gap-2"><input type="number" min="0" max="10" step="0.25" value={multiplier} onChange={(event) => setMultiplier(event.target.value)} className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" /><span className="text-xs font-semibold text-slate-500">×</span></span></label>
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-3 sm:px-4"><p className="text-[9px] font-bold uppercase tracking-wide text-slate-500 sm:text-[10px] sm:tracking-wider">Configured branch destinations · Travel hours</p><button type="button" onClick={() => setAddOpen((value) => !value)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50">{addOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}{addOpen ? "Close" : "Add location"}</button></div>
        {addOpen && <form onSubmit={addLocation} className="grid gap-3 border-b border-slate-100 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3"><label className="text-xs font-semibold text-slate-600">Location name<input required maxLength={100} value={newLocation.name} onChange={(event) => setNewLocation((value) => ({ ...value, name: event.target.value }))} placeholder="e.g. Madurai" className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-semibold text-slate-600">Address<input required value={newLocation.address} onChange={(event) => setNewLocation((value) => ({ ...value, address: event.target.value }))} placeholder="Enter location address" className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-semibold text-slate-600">Travel hours<input required type="number" min="0" max="24" step="0.25" value={newLocation.travelHours} onChange={(event) => setNewLocation((value) => ({ ...value, travelHours: event.target.value }))} placeholder="0" className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><div className="sm:col-span-2 lg:col-span-3"><button disabled={adding} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white disabled:opacity-50">{adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add location</button></div></form>}
        <div className="max-h-[28rem] overflow-y-auto overscroll-contain">
        {loading ? <div className="space-y-2 p-4" aria-busy="true">{[0, 1, 2].map((item) => <div key={item} className="skeleton-shimmer h-14 rounded-xl" />)}</div> : locations.length === 0 ? <div className="px-4 py-8 text-center text-sm text-slate-500">Add destination locations in Branches & Geofences first.</div> : <div className="divide-y divide-slate-100">{locations.map((row) => {
          const hasCoordinates = row.latitude != null && row.longitude != null;
          const mapUrl = hasCoordinates ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${row.latitude},${row.longitude}`)}` : null;
          return <div key={row.id} className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
            <div className="flex min-w-[220px] flex-1 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><MapPin className="h-4 w-4" /></span>{editingLocationId === row.id ? <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2"><label className="min-w-0 text-[10px] font-semibold text-slate-500">Location name<input autoFocus required maxLength={100} value={locationDraft.name} onChange={(event) => setLocationDraft((value) => ({ ...value, name: event.target.value }))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" /></label><label className="min-w-0 text-[10px] font-semibold text-slate-500">Address<input value={locationDraft.address} onChange={(event) => setLocationDraft((value) => ({ ...value, address: event.target.value }))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" /></label></div> : <div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{row.name}</p><p className="truncate text-[11px] text-slate-500">{row.address || "Branch location"}{mapUrl ? <a href={mapUrl} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-0.5 font-semibold text-indigo-600 hover:underline">Map<ArrowUpRight className="h-3 w-3" /></a> : ""}</p></div>}</div>
            <div className="ml-auto flex items-center gap-2"><label className="relative w-36 shrink-0 sm:w-48"><span className="sr-only">Travel hours for {row.name}</span><Clock3 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input type="number" min="0" max="24" step="0.25" value={row.travelHours ?? 0} onChange={(event) => updateHours(row.id, event.target.value)} placeholder="0" className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-2 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" /></label>{editingLocationId === row.id ? <><button type="button" disabled={savingLocationId === row.id} onClick={() => void saveLocationDetails(row)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50">{savingLocationId === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}Save</button><button type="button" disabled={savingLocationId === row.id} onClick={() => setEditingLocationId(null)} aria-label={`Cancel editing ${row.name}`} title="Cancel" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button></> : <button type="button" onClick={() => { setLocationDraft({ name: row.name, address: row.address || "" }); setEditingLocationId(row.id); }} aria-label={`Edit ${row.name}`} title="Edit location details" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-indigo-600 hover:bg-indigo-50"><Pencil className="h-4 w-4" /></button>}<button type="button" onClick={() => void removeLocation(row)} aria-label={`Delete ${row.name}`} title="Delete destination" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button></div>
          </div>;
        })}</div>}
        </div>
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3.5 py-3 text-xs leading-5 text-emerald-950"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /><p>Allowance uses the employee’s payroll salary basis, payroll-day divisor and assigned shift hours. Travel hours never enter overtime calculations. Default multiplier is 1×.</p></div>
    </section>
  );
}

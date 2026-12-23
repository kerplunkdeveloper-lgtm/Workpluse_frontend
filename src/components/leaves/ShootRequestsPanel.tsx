"use client";
import { useEffect, useState } from "react";
import { CalendarDays, Check, Loader2, MapPin, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { attendanceApi, correctionsApi, shootRequestsApi, travelAllowancesApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { unwrapList } from "@/lib/utils";
import RegularizationModal from "@/components/attendance/RegularizationModal";
import DatePicker from "@/components/ui/DatePicker";

const statusClass: Record<string, string> = { PENDING: "bg-amber-50 text-amber-700", APPROVED: "bg-emerald-50 text-emerald-700", REJECTED: "bg-rose-50 text-rose-700", CANCELLED: "bg-slate-100 text-slate-600" };
const CUSTOM_LOCATION = "__CUSTOM_SHOOT_LOCATION__";
const prettyDate = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function ShootRequestsPanel({ canReview }: { canReview: boolean }) {
  const { user } = useAuth();
  const [mine, setMine] = useState<any[]>([]); const [team, setTeam] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);
  const [date, setDate] = useState(""); const [shootName, setShootName] = useState(""); const [location, setLocation] = useState(""); const [locationChoice, setLocationChoice] = useState(""); const [travelHours, setTravelHours] = useState("4"); const [travelLocations, setTravelLocations] = useState<any[]>([]); const [startTime, setStartTime] = useState("09:00"); const [endTime, setEndTime] = useState("18:00"); const [note, setNote] = useState(""); const [editingId, setEditingId] = useState<string | null>(null);
  const employeeId = user?.employee?.id;
  const [correctionAttendance, setCorrectionAttendance] = useState<any | null>(null);
  const [corrections, setCorrections] = useState<any[]>([]);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const load = async () => {
    setLoading(true);
    try {
      const results = await Promise.all([
        shootRequestsApi.getMine(),
        correctionsApi.getMyCorrections(),
        canReview ? shootRequestsApi.getAll({ status: "PENDING" }) : Promise.resolve(null),
        canReview ? shootRequestsApi.getAll({ status: "CANCELLATION_PENDING" }) : Promise.resolve(null),
        travelAllowancesApi.locations().catch(() => null),
      ]);
      setMine(unwrapList(results[0]));
      setCorrections(unwrapList(results[1]));
      const travelData = results[4]?.data?.data ?? results[4]?.data ?? results[4];
      setTravelLocations(Array.isArray(travelData?.locations) ? travelData.locations.filter((item: any) => item?.isActive !== false) : []);
      if (results[2] || results[3]) setTeam([...unwrapList(results[2]), ...unwrapList(results[3])]);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Could not load shoot requests");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [canReview, employeeId]);
  const resetForm = () => { setEditingId(null); setDate(""); setShootName(""); setLocation(""); setLocationChoice(""); setTravelHours("4"); setStartTime("09:00"); setEndTime("18:00"); setNote(""); };
  const editRequest = (request: any) => { const existingLocation = travelLocations.find((item) => String(item.name).trim().toLocaleLowerCase() === String(request.location || "").trim().toLocaleLowerCase()); setEditingId(request.id); setDate(String(request.date).slice(0, 10)); setShootName(request.shootName || ""); setLocation(request.location || ""); setLocationChoice(existingLocation?.id || CUSTOM_LOCATION); setTravelHours(String(request.travelHours ?? existingLocation?.travelHours ?? 4)); setStartTime(request.startTime || "09:00"); setEndTime(request.endTime || "18:00"); setNote(request.note || ""); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const addAnother = (request: any) => { setEditingId(null); setDate(String(request.date).slice(0, 10)); setShootName(""); setLocation(""); setLocationChoice(""); setTravelHours("4"); setStartTime("09:00"); setEndTime("18:00"); setNote(""); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const submit = async (e: React.FormEvent) => { e.preventDefault(); if (!date || !shootName.trim() || !location.trim()) return toast.error("Date, shoot name and location are required"); const effectiveTravelHours = hasConfiguredTravel ? configuredTravelHours : Number(travelHours); if (!Number.isFinite(effectiveTravelHours) || effectiveTravelHours > 24 || (!hasConfiguredTravel && effectiveTravelHours <= 0)) return toast.error("Travel OT hours must be between 0.01 and 24"); if (endTime <= startTime) return toast.error("Shoot end time must be after start time"); setSaving(true); try { const payload = { date, shootName, location, travelHours: effectiveTravelHours, startTime, endTime, note: note || undefined }; if (editingId) { await shootRequestsApi.update(editingId, payload); toast.success("Shoot request updated"); } else { await shootRequestsApi.create(payload); toast.success("Shoot request sent for admin approval"); } resetForm(); load(); } catch (e: any) { toast.error(e?.response?.data?.message || "Could not save shoot request"); } finally { setSaving(false); } };
  const review = async (id: string, status: "APPROVED" | "REJECTED") => { try { const response = await shootRequestsApi.review(id, { status }); toast.success(status === "APPROVED" ? `${Number(response?.data?.travelHours || 0)}h Travel OT credited for each participant` : "Shoot request rejected"); load(); } catch (e: any) { toast.error(e?.response?.data?.message || "Could not review request"); } };
  const reviewCancellation = async (id: string, status: "APPROVED" | "REJECTED") => { try { await shootRequestsApi.cancelReview(id, { status }); toast.success(`Shoot cancellation ${status.toLowerCase()}`); load(); } catch (e: any) { toast.error(e?.response?.data?.message || "Could not review cancellation"); } };
  const cancel = async (id: string) => { try { await shootRequestsApi.cancel(id); toast.success("Shoot request cancelled"); load(); } catch (e: any) { toast.error(e?.response?.data?.message || "Could not cancel request"); } };  const openShootCorrection = async (request: any) => {
    try {
      const dateKey = String(request.date).slice(0, 10);
      const response = await attendanceApi.getHistory({ from: dateKey, to: dateKey, limit: 20 });
      const rows = unwrapList<any>(response);
      const attendance = rows.find((row) => row.employeeId === employeeId && String(row.date).slice(0, 10) === dateKey);
      if (!attendance?.checkIn || !attendance?.checkOut) {
        toast.error("Complete Shoot Out before requesting a shoot-time change.");
        return;
      }
      setCorrectionAttendance(attendance);
      setCorrectionOpen(true);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Could not load the completed shoot attendance");
    }
  };
  const correctionFor = (request: any) => corrections.find((correction) => String(correction.date).slice(0, 10) === String(request.date).slice(0, 10));
  const selectedTravelLocation = travelLocations.find((item) => item.id === locationChoice);
  const hasConfiguredTravel = selectedTravelLocation?.travelHours != null;
  const configuredTravelHours = Number(selectedTravelLocation?.travelHours || 0);
  return <div className="space-y-5">
    {!canReview && <>
      <form onSubmit={submit} className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-5 space-y-4"><div><h3 className="font-bold text-slate-900">Request off-site shoot</h3><p className="mt-1 text-xs text-slate-600">Submit before the shoot. After approval, configured travel hours are added to each participant Travel OT log.</p></div><div className="grid gap-3 md:grid-cols-3"><label className="block text-xs font-semibold text-slate-600">Date<DatePicker value={date} onChange={setDate} placeholder="DD/MM/YYYY" ariaLabel="Shoot date" required className="mt-1" /></label><label className="text-xs font-semibold text-slate-600">Shoot name<input value={shootName} onChange={e => setShootName(e.target.value)} placeholder="Project / scene" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /></label><div className="text-xs font-semibold text-slate-600"><label htmlFor="shoot-location-choice">Location<select id="shoot-location-choice" value={locationChoice} onChange={(event) => { const value = event.target.value; setLocationChoice(value); const savedLocation = travelLocations.find((item) => item.id === value); setLocation(savedLocation?.name || ""); setTravelHours(savedLocation?.travelHours == null ? "4" : String(savedLocation.travelHours)); }} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="">Select a travel location</option>{travelLocations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}<option value={CUSTOM_LOCATION}>Custom location</option></select></label>{locationChoice === CUSTOM_LOCATION && <label className="mt-2 block">Custom shoot location<input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Enter shoot location" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /></label>}</div></div>{!(hasConfiguredTravel && configuredTravelHours <= 0) && <div className="rounded-xl border border-indigo-100 bg-white px-3 py-2.5">{configuredTravelHours > 0 ? <p className="text-xs font-semibold text-indigo-800">Travel OT on approval: {configuredTravelHours} hours (configured for this location)</p> : <label className="block text-xs font-semibold text-slate-600">Travel hours for this location<input type="number" min="0.01" max="24" step="any" required value={travelHours} onChange={(event) => setTravelHours(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" placeholder="For example, 2" /></label>}</div>}<label className="block text-xs font-semibold text-slate-600">Note (optional)<textarea value={note} onChange={e => setNote(e.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /></label><button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Send for approval</button></form>
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden"><div className="border-b border-slate-100 px-5 py-4"><h3 className="font-bold text-slate-900">My shoot requests</h3></div>{loading ? <div className="space-y-2 p-5" aria-busy="true" aria-label="Loading shoot requests">{[0, 1, 2].map((item) => <div key={item} className="skeleton-shimmer h-16 rounded-xl" />)}</div> : mine.length ? <div className="divide-y divide-slate-100">{mine.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-semibold text-slate-900">{r.shootName}</p><p className="mt-1 text-xs text-slate-500 flex items-center gap-2"><CalendarDays className="h-3.5 w-3.5" />{prettyDate(r.date)} <MapPin className="h-3.5 w-3.5" />{r.location} · {Number(r.travelHours || 0)}h Travel OT</p></div><div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${statusClass[r.status] || "bg-slate-100 text-slate-600"}`}>{r.status}</span>{r.status === "PENDING" && <button type="button" onClick={() => cancel(r.id)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50">Cancel</button>}{r.status === "APPROVED" && !r.cancellationRequested && <button type="button" onClick={() => cancel(r.id)} className="rounded-lg border border-amber-200 px-2.5 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-50">Request cancellation</button>}{r.status === "APPROVED" && r.cancellationRequested && <span className="text-[11px] font-semibold text-amber-700">Cancellation pending</span>}{r.status === "APPROVED" && <button type="button" onClick={() => openShootCorrection(r)} className="rounded-lg border border-indigo-200 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50">Edit shoot time</button>}</div></div>)}</div> : <p className="p-6 text-sm text-slate-500">No shoot requests yet.</p>}</section>
    </>}
    {canReview && <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden"><div className="border-b border-slate-100 px-5 py-4"><h3 className="font-bold text-slate-900">Pending shoot approvals</h3></div>{team.length ? <div className="divide-y divide-slate-100">{team.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-semibold text-slate-900">{r.employee?.firstName} {r.employee?.lastName} · {r.shootName}</p><p className="mt-1 text-xs text-slate-500">{prettyDate(r.date)} · {r.location} · {Number(r.travelHours || 0)}h Travel OT{r.note ? ` · ${r.note}` : ""}</p></div><div className="flex flex-wrap gap-2">{r.cancellationRequested ? <><button type="button" onClick={() => reviewCancellation(r.id, "APPROVED")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><Check className="h-3.5 w-3.5" />Approve cancellation</button><button type="button" onClick={() => reviewCancellation(r.id, "REJECTED")} className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"><X className="h-3.5 w-3.5" />Reject cancellation</button></> : <><button type="button" onClick={() => review(r.id, "APPROVED")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><Check className="h-3.5 w-3.5" />Approve request</button><button type="button" onClick={() => review(r.id, "REJECTED")} className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"><X className="h-3.5 w-3.5" />Reject request</button></>}</div></div>)}</div> : <p className="p-6 text-sm text-slate-500">No pending shoot approvals.</p>}</section>}
    {!canReview && mine.some((request) => ["PENDING", "APPROVED"].includes(request.status)) && <section className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4"><p className="text-xs font-bold text-indigo-900">Same-day shoot actions</p><p className="mt-1 text-xs text-indigo-700">Approved shoots stay unchanged. Use Add another shoot to submit a separate shoot on the same date.</p><div className="mt-3 flex flex-wrap gap-2">{mine.filter((request) => request.status === "PENDING").map((request) => <button key={`edit-${request.id}`} type="button" onClick={() => editRequest(request)} className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50">Edit pending: {request.shootName}</button>)}{mine.filter((request) => request.status === "APPROVED").map((request) => <button key={`add-${request.id}`} type="button" onClick={() => addAnother(request)} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-500">Add another shoot: {prettyDate(request.date)}</button>)}</div></section>}
    <RegularizationModal attendance={correctionAttendance} isOpen={correctionOpen} onClose={() => { setCorrectionOpen(false); setCorrectionAttendance(null); }} onSuccess={() => { load(); }} />
  </div>;
}

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ImagePlus, Loader2, Megaphone, Pencil, Pin, PinOff, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { announcementsApi, celebrationTemplatesApi, employeesApi } from "@/lib/api";
import { todayLocalKey, unwrapList } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import Modal from "@/components/ui/Modal";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import CelebrationBanner from "@/components/dashboard/CelebrationBanner";
import PostSocial from "@/components/dashboard/PostSocial";
import CelebrationGroupBanner from "@/components/dashboard/CelebrationGroupBanner";
import { groupNotices, momentsFor, type CelebrationEntry, type Notice as Announcement } from "@/lib/celebrationGroups";
import { buildMoments, buildNewJoinerMoments, type CelebrationPerson } from "@/lib/celebrations";
import { backgroundOf, emptySaved, readSavedTemplates } from "@/lib/celebrationTemplates";

const CARD = "rounded-3xl border border-slate-200/90 bg-white shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)]";
const INPUT =
  "w-full rounded-xl bg-white px-3 py-2.5 text-sm text-slate-900 ring-1 ring-slate-200 placeholder:text-slate-400 transition hover:ring-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_MB = 5;
// The board shows images full width and at most 384px tall, so a wide banner fills it without side gaps.
const IDEAL_WIDTH = 1600;
const IDEAL_HEIGHT = 450;
const errorOf = (err: any, fallback: string) => err?.response?.data?.message || err?.message || fallback;

const when = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Company notice board: everyone reads, HR and admins post. Hidden entirely when there is nothing to show to an employee. */
export default function AnnouncementsCard() {
  const { role, user } = useAuth();
  const canPost = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN" || role === "MANAGER" || role === "HR";
  const isAdmin = role === "SUPER_ADMIN" || role === "COMPANY_ADMIN";
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [people, setPeople] = useState<CelebrationPerson[]>([]);
  const [templates, setTemplates] = useState(emptySaved);
  const orgId = String(user?.organization?.id || user?.organizationId || "org");
  const companyName = user?.organization?.name || "Your company";
  const logoUrl = user?.organization?.logoUrl || null;
  const entries = useMemo(() => groupNotices(items), [items]);
  // Changes when someone new appears on a card, so their photo is fetched without a page reload.
  const celebrantKey = entries.flatMap((e) => (e.type === "celebration" ? e.celebrants.map((c) => c.name) : [])).join("|");

  // Load the same organization-wide templates used by the Celebrations page.
  useEffect(() => {
    let cancelled = false;
    void celebrationTemplatesApi.get()
      .then((response) => {
        if (cancelled) return;
        const next = response?.data?.templates || readSavedTemplates(orgId);
        setTemplates(next);
      })
      .catch(() => { if (!cancelled) setTemplates(readSavedTemplates(orgId)); });
    return () => { cancelled = true; };
  }, [orgId]);

  // Photos, roles and departments come from the celebrations feed, only fetched when a celebration is on the board.
  useEffect(() => {
    if (!celebrantKey) return;
    let cancelled = false;
    employeesApi
      .celebrations()
      .then((response) => {
        if (!cancelled) setPeople(Array.isArray(response?.data) ? response.data : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [celebrantKey]);

  const todaysMoments = useMemo(() => buildMoments(people).filter((moment) => moment.daysAway === 0), [people]);
  const joinerMoments = useMemo(() => buildNewJoinerMoments(people), [people]);
  const load = useCallback(async () => {
    try {
      const response = await announcementsApi.list();
      const announcements = Array.isArray(response?.data)
        ? response.data as Announcement[]
        : unwrapList<Announcement>(response);
      setItems(announcements);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();

    // Keep an already-open employee dashboard current after HR/admin posts a notice.
    const refreshOnFocus = () => void load();
    const refreshTimer = window.setInterval(() => void load(), 30000);
    window.addEventListener("focus", refreshOnFocus);

    return () => {
      window.clearInterval(refreshTimer);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, [load]);

  // A celebration card can stand for several notices, so pin and delete act on all of them.
  const togglePin = async (targets: Announcement[], pinned: boolean) => {
    try {
      await Promise.all(targets.map((item) => announcementsApi.update(item.id, { pinned })));
    } catch (err) {
      toast.error(errorOf(err, "Could not update the announcement."));
    }
    void load();
  };

  const remove = async (targets: Announcement[], question: string) => {
    if (!window.confirm(question)) return;
    try {
      await Promise.all(targets.map((item) => announcementsApi.remove(item.id)));
      toast.success("Announcement deleted.");
    } catch (err) {
      toast.error(errorOf(err, "Could not delete the announcement."));
    }
    void load();
  };

  if (loading) return <div className={`${CARD} skeleton-shimmer h-28`} aria-busy="true" />;
  if (failed && !canPost) return null;
  if (!items.length && !canPost) return null;

  const visible = showAll ? entries : entries.slice(0, 3);
  const mayChange = (targets: Announcement[]) => canPost && (isAdmin || targets.every((item) => item.createdByUserId === user?.id));

  const actions = (targets: Announcement[], pinned: boolean, question: string, button: string) => (
    <>
      <button type="button" onClick={() => void togglePin(targets, !pinned)} aria-label={pinned ? "Unpin" : "Pin to top"} title={pinned ? "Unpin" : "Pin to top"} className={`rounded-lg p-1.5 transition hover:text-indigo-600 ${button}`}>
        {pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
      </button>
      <button type="button" onClick={() => void remove(targets, question)} aria-label="Delete announcement" title="Delete" className={`rounded-lg p-1.5 transition hover:text-rose-600 ${button}`}>
        <Trash2 className="h-4 w-4" />
      </button>
    </>
  );

  const surface = (pinned: boolean, expired?: boolean) =>
    `overflow-hidden rounded-2xl ring-1 ${pinned ? "bg-indigo-50/60 ring-indigo-200" : "bg-slate-50/70 ring-slate-200/70"} ${expired ? "opacity-60" : ""}`;

  const posted = (item: Announcement) => (
    <>
      Posted {when(item.createdAt)}
      {item.expiresAt && !item.isExpired ? ` · until ${when(item.expiresAt)}` : ""}
    </>
  );

  const celebrationCard = (entry: CelebrationEntry<Announcement>) => {
    // A welcome post stays up for a day and the person may have started earlier or start soon, so it is not limited to today.
    const moments = momentsFor(entry, entry.kind === "New joiner" ? joinerMoments : todaysMoments);
    const people = moments.length === 1 ? moments[0].name : `${moments.length} people`;
    // On the company's own artwork the pin/delete buttons go below it, so they hide nothing.
    const ownDesign = templates[entry.kind].styleId === "photoFrame" && Boolean(backgroundOf(templates[entry.kind]));
    const deletePrompt = `Delete the ${entry.kind.toLowerCase()} card for ${people}? This cannot be undone.`;
    return (
      <li key={entry.key} className={`wp-dark-surface ${surface(entry.pinned, entry.isExpired)}`}>
        <PostSocial items={entry.items} me={user?.id} celebration onChanged={() => void load()}>
          {moments.length === 1 ? (
            <CelebrationBanner moment={moments[0]} template={templates[entry.kind]} companyName={companyName} logoUrl={logoUrl} />
          ) : (
            <CelebrationGroupBanner kind={entry.kind} moments={moments} template={templates[entry.kind]} companyName={companyName} logoUrl={logoUrl} />
          )}
          {!ownDesign && mayChange(entry.items) && (
            <div className="absolute right-3 top-3 z-10 flex items-center gap-1">
              {actions(entry.items, entry.pinned, deletePrompt, "bg-white/85 text-slate-500 backdrop-blur hover:bg-white")}
            </div>
          )}
        </PostSocial>
        <p className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[11px] text-slate-400 sm:px-5">
          {entry.pinned && <Pin className="h-3.5 w-3.5 text-indigo-600" aria-label="Pinned" />}
          <span>{posted(entry.items[0])}</span>
          {entry.isExpired && <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Expired</span>}
          {ownDesign && mayChange(entry.items) && <span className="ml-auto flex items-center gap-1">{actions(entry.items, entry.pinned, deletePrompt, "text-slate-500 hover:bg-slate-100")}</span>}
        </p>
      </li>
    );
  };

  return (
    <section className={`${CARD} p-5 sm:p-6`} aria-labelledby="announcements-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600"><Megaphone className="h-5 w-5" /></span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-600">Notice board</p>
            <h2 id="announcements-title" className="text-lg font-semibold tracking-tight text-slate-950">Announcements</h2>
          </div>
        </div>
        {canPost && (
          <button type="button" onClick={() => setComposing(true)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 active:scale-[0.98]">
            <Plus className="h-4 w-4" /> Post
          </button>
        )}
      </div>

      {failed ? (
        <p className="mt-4 text-sm text-slate-500">Announcements could not be loaded. <button type="button" onClick={() => void load()} className="font-semibold text-indigo-600 underline">Retry</button></p>
      ) : items.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">Nothing posted yet. Share a policy change, event or office notice with your team.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {visible.map((entry) => {
            if (entry.type === "celebration") return celebrationCard(entry);
            const { item } = entry;
            const editable = mayChange([item]);
            const name = item.title || "this post";
            return (
              <li key={entry.key} className={`relative ${surface(item.pinned, item.isExpired)}`}>
                <PostSocial items={[item]} me={user?.id} onChanged={() => void load()}>
                <div className="min-w-0 p-4 sm:p-5">
                  {/* The buttons share a row with the title only, so the message and image keep the full width. */}
                  {(editable || item.pinned || item.title || item.isExpired) && (
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <p className="flex min-w-0 flex-wrap items-center gap-2 break-words text-sm font-semibold text-slate-950">
                        {item.pinned && <Pin className="h-3.5 w-3.5 text-indigo-600" aria-label="Pinned" />}
                        {item.title && <span className="min-w-0 break-words">{item.title}</span>}
                        {item.isExpired && <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Expired</span>}
                      </p>
                      {editable && (
                        <div className="-mr-1.5 -mt-1.5 flex shrink-0 items-center gap-0.5">
                          <button type="button" onClick={() => setEditing(item)} aria-label="Edit announcement" title="Edit" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-indigo-600">
                            <Pencil className="h-4 w-4" />
                          </button>
                          {actions([item], item.pinned, `Delete "${name}"? This cannot be undone.`, "text-slate-400 hover:bg-white")}
                        </div>
                      )}
                    </div>
                  )}
                  {item.body && <p className="whitespace-pre-line break-words text-sm leading-6 text-slate-600">{item.body}</p>}
                  {item.imageUrl && <AuthenticatedImage src={item.imageUrl} alt={item.title || "Announcement image"} className="mt-3 max-h-96 w-full rounded-xl bg-white object-contain ring-1 ring-slate-200" />}
                  <p className="mt-2 text-[11px] text-slate-400">{posted(item)}</p>
                </div>
                </PostSocial>
              </li>
            );
          })}
        </ul>
      )}

      {entries.length > 3 && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm font-semibold text-indigo-600 hover:text-indigo-700">
          {showAll ? "Show fewer" : `Show all ${entries.length}`}
        </button>
      )}

      {(composing || editing) && (
        <Composer
          editing={editing}
          onClose={() => { setComposing(false); setEditing(null); }}
          onPosted={() => {
            setComposing(false);
            setEditing(null);
            void load();
          }}
        />
      )}
    </section>
  );
}

/** Tells the author how the chosen image will look. A different size can still be posted. */
function SizeCheck({ width, height }: { width: number; height: number }) {
  const ratio = width / height / (IDEAL_WIDTH / IDEAL_HEIGHT);
  const problem =
    ratio < 0.85 ? "too tall, so it will show with empty space on the sides"
    : ratio > 1.15 ? "very wide, so it will look short and small on phones"
    : width < 1200 ? "small, so it may look blurry"
    : "";
  return (
    <span role="status" className={`block rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${problem ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
      Your image is {width} × {height} px: {problem || "good fit"}.
    </span>
  );
}

function Composer({ editing, onClose, onPosted }: { editing: Announcement | null; onClose: () => void; onPosted: () => void }) {
  const initialExpiry = editing?.expiresAt ? todayLocalKey(new Date(editing.expiresAt)) : "";
  const [form, setForm] = useState({ title: editing?.title || "", body: editing?.body || "", expiresAt: initialExpiry, pinned: editing?.pinned || false, notify: true });
  const [removeImage, setRemoveImage] = useState(false);
  const currentImage = !removeImage ? editing?.imageUrl : null;
  const [saving, setSaving] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const empty = !form.title.trim() && !form.body.trim() && !image && !currentImage;
  const preview = useMemo(() => (image ? URL.createObjectURL(image) : ""), [image]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return void toast.error("Choose a JPG, PNG, WEBP or GIF image.");
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) return void toast.error(`Image must be ${MAX_IMAGE_MB} MB or smaller.`);
    setSize(null);
    setImage(file);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const today = todayLocalKey();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    // End of the chosen day, so "until 31 Oct" includes 31 Oct.
    const expiresAt = form.expiresAt ? new Date(`${form.expiresAt}T23:59:59`).toISOString() : null;
    const content = { title: form.title, body: form.body, pinned: form.pinned };
    try {
      if (editing) {
        const res = await announcementsApi.update(editing.id, {
          ...content,
          removeImage: removeImage && !image,
          // Sent only when changed, so an expired post can still be edited. "" clears it.
          ...(form.expiresAt !== initialExpiry ? { expiresAt: expiresAt ?? "" } : {}),
        }, image);
        if (!res?.success) throw new Error(res?.message);
        toast.success("Announcement updated.");
        return onPosted();
      }
      const res = await announcementsApi.create({ ...content, notify: form.notify, expiresAt }, image);
      if (!res?.success) throw new Error(res?.message);
      const notified = res.data?.notified ?? 0;
      toast.success(notified ? `Posted and sent to ${notified} ${notified === 1 ? "person" : "people"}.` : "Announcement posted.");
      onPosted();
    } catch (err) {
      toast.error(errorOf(err, editing ? "Could not update the announcement." : "Could not post the announcement."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal z={60} onClose={onClose}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="compose-title" onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="compose-title" className="text-base font-semibold text-slate-950">{editing ? "Edit announcement" : "New announcement"}</h2>
            <p className="mt-0.5 text-sm text-slate-500">Everyone in your company will see this on their dashboard.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600">Title (optional)</span>
          <input autoFocus maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Office closed for Diwali" className={INPUT} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600">Message (optional)</span>
          <textarea rows={4} maxLength={2000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className={INPUT} />
          <span className="block text-right text-[11px] text-slate-400">{form.body.length} / 2000</span>
        </label>
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-slate-600">Image (optional)</span>
          {image ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Selected image preview" onLoad={(e) => setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} className="max-h-48 w-full rounded-xl bg-slate-50 object-contain ring-1 ring-slate-200" />
              <button type="button" onClick={() => setImage(null)} aria-label="Remove image" className="absolute right-2 top-2 rounded-lg bg-white/90 p-1.5 text-slate-500 shadow hover:text-rose-600"><X className="h-4 w-4" /></button>
            </div>
          ) : currentImage ? (
            <div className="relative">
              <AuthenticatedImage src={currentImage} alt="Current image" className="max-h-48 w-full rounded-xl bg-slate-50 object-contain ring-1 ring-slate-200" />
              <button type="button" onClick={() => setRemoveImage(true)} aria-label="Remove image" className="absolute right-2 top-2 rounded-lg bg-white/90 p-1.5 text-slate-500 shadow hover:text-rose-600"><X className="h-4 w-4" /></button>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-4 text-sm font-medium text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600 focus-within:ring-2 focus-within:ring-indigo-500">
              <ImagePlus className="h-4 w-4" /> Add image
              <input type="file" accept={IMAGE_TYPES.join(",")} onChange={pickImage} className="sr-only" />
            </label>
          )}
          <span className="block text-[11px] text-slate-500">
            Best size: <b className="font-semibold text-slate-700">{IDEAL_WIDTH} × {IDEAL_HEIGHT} px</b> (wide banner). Keep text near the centre and large enough to read on a phone.
          </span>
          <span className="block text-[11px] text-slate-400">JPG, PNG, WEBP or GIF, up to {MAX_IMAGE_MB} MB.</span>
          {image && size && <SizeCheck {...size} />}
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600">Show until (optional)</span>
          <input type="date" min={today} value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className={INPUT} />
        </label>
        <div className="space-y-2 text-sm text-slate-700">
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-indigo-600" /> Pin to the top</label>
          {!editing && <label className="flex items-center gap-2"><input type="checkbox" checked={form.notify} onChange={(e) => setForm({ ...form, notify: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-indigo-600" /> Send a notification to everyone</label>}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-10 rounded-xl px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">Cancel</button>
          <button disabled={saving || empty} className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} {editing ? "Save changes" : "Post announcement"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

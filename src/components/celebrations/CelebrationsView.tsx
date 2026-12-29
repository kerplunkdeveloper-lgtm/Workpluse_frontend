"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import RoyalPortraitCard from "@/components/celebrations/RoyalPortraitCard";
import { Cake, CalendarDays, Check, Download, HandHeart, ImagePlus, Loader2, RotateCcw, Search, Share2, Sparkles, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { celebrationTemplatesApi, employeesApi } from "@/lib/api";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import {
  buildMoments,
  buildNewJoinerMoments,
  defaultMessage,
  isSampleMoment,
  mergeMoments,
  sampleMoment,
  momentWhen,
  personInitials,
  type CelebrationPerson,
  type Moment,
  type MomentKind,
} from "@/lib/celebrations";
import { CARD_STYLES, dataUrlToFile, defaultBackground, fileToBackground, overlayCss, styleFits } from "@/lib/celebrationCard";
import { isDesign } from "@/lib/celebrationDesigns";
import DesignedCard from "@/components/celebrations/DesignedCard";
import {
  downloadMomentCard,
  emptySaved,
  hasSavedTemplates,
  KIND_NOUN,
  momentKindLabel,
  momentSubtitle,
  readSavedTemplates,
  writeSavedTemplates,
  type SavedTemplates as Saved,
  type Template,
} from "@/lib/celebrationTemplates";

type Filter = "all" | MomentKind;
type Kind = MomentKind;

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "Birthday", label: "Birthday template" },
  { kind: "Work anniversary", label: "Work anniversary template" },
  { kind: "New joiner", label: "New joiner template" },
];

export default function CelebrationsView() {
  const { user } = useAuth();
  const orgId = String(user?.organization?.id || user?.organizationId || "org");
  const companyName = user?.organization?.name || "Your company";
  const logoUrl = user?.organization?.logoUrl || null;

  const [people, setPeople] = useState<CelebrationPerson[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Template being edited with a made-up person, because nobody has that occasion right now. */
  const [sampleKind, setSampleKind] = useState<Kind | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Saved>(emptySaved);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [photoFailed, setPhotoFailed] = useState<Record<string, boolean>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setStatus("loading");
    try {
      const response = await employeesApi.celebrations();
      setPeople(Array.isArray(response?.data) ? response.data : []);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    // Fetch on mount; the state updates happen after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Templates now live on the organization. Migrate an older browser's local copy once
  // when the organization has no server-side template yet.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await celebrationTemplatesApi.get();
        let next = result?.data?.templates as Saved | undefined;
        if (!result?.data?.saved && hasSavedTemplates(orgId)) {
          next = readSavedTemplates(orgId);
          for (const kind of KINDS.map(({ kind }) => kind)) {
            const background = next[kind].background;
            if (background?.startsWith("data:image/")) {
              const file = dataUrlToFile(background, `${kind.toLowerCase().replace(/\s+/g, "-")}-background.jpg`);
              const uploaded = await celebrationTemplatesApi.uploadBackground(kind, file);
              next[kind] = { ...next[kind], background: (uploaded.data as Saved)[kind].background };
            }
          }
          const uploaded = await celebrationTemplatesApi.save(next);
          next = uploaded.data as Saved;
        }
        if (!cancelled) {
          const templates = next || emptySaved();
          setSaved(templates);
          writeSavedTemplates(orgId, templates);
        }
      } catch {
        if (!cancelled) setSaved(readSavedTemplates(orgId));
      }
    })();
    return () => { cancelled = true; };
  }, [orgId]);

  const persistAll = (next: Saved) => {
    setSaved(next);
    if (!writeSavedTemplates(orgId, next)) {
      toast.error("Your browser could not save this template (storage is full or blocked).");
    }
    saveQueue.current = saveQueue.current.catch(() => undefined).then(async () => {
      await celebrationTemplatesApi.save(next);
    }).catch(() => { toast.error("Could not sync the celebration template. Check your connection and try again."); });
  };
  /** Change one occasion's template, leaving the other untouched. */
  const updateTemplate = (kind: Kind, patch: Partial<Template>) =>
    persistAll({ ...saved, [kind]: { ...saved[kind], ...patch } });

  const moments = useMemo(() => mergeMoments(buildMoments(people), buildNewJoinerMoments(people)), [people]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return moments.filter(
      (m) =>
        (filter === "all" || m.kind === filter) &&
        (!q || `${m.name} ${m.person.department || ""} ${m.person.designation || ""}`.toLowerCase().includes(q)),
    );
  }, [moments, filter, search]);

  // With no real person to preview (an empty workspace, or no recent joiner), edit the template on a sample card.
  const selected: Moment = sampleKind
    ? sampleMoment(sampleKind)
    : (moments.find((m) => m.id === selectedId) ?? visible[0] ?? moments[0] ?? sampleMoment("Birthday"));
  const isSample = isSampleMoment(selected);
  const pickMoment = (id: string) => { setSampleKind(null); setSelectedId(id); };

  const counts = useMemo(
    () => ({
      today: moments.filter((m) => m.daysAway === 0).length,
      week: moments.filter((m) => m.daysAway >= 0 && m.daysAway <= 7).length,
      birthdays: moments.filter((m) => m.kind === "Birthday").length,
      anniversaries: moments.filter((m) => m.kind === "Work anniversary").length,
      joiners: moments.filter((m) => m.kind === "New joiner").length,
    }),
    [moments],
  );

  const message = messages[selected.id] ?? defaultMessage(selected, companyName);
  // The template being edited and previewed is the one for the selected person's occasion.
  const editingKind: Kind = selected.kind;
  const template = saved[editingKind];
  const isPortraitTemplate = template.orientation === "portrait";
  const isAnnouncementTemplate = template.variant === "announcement";
  const background = template.background || defaultBackground(editingKind);
  const isRoyalPortrait = isPortraitTemplate && template.styleId === "royalPortrait";
  const designed = isDesign(template.styleId);
  const firstOfKind = (kind: Kind) => moments.find((m) => m.kind === kind);
  /** Copies this occasion's look to the other two, so a company can use one design everywhere. */
  const useSameForAll = () => {
    const next = { ...saved };
    for (const { kind } of KINDS) if (kind !== editingKind) next[kind] = { ...template };
    persistAll(next);
    toast.success(`The ${KIND_NOUN[editingKind]} design now applies to every card type`);
  };
  const photoUrl = !isSample && !photoFailed[selected.id] ? selected.person.photoUrl : null;
  const subtitle = momentSubtitle(selected);
  const kindLabel = momentKindLabel(selected);

  const onUpload = async (file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await fileToBackground(file, template.orientation);
      const optimizedFile = dataUrlToFile(dataUrl, file.name.replace(/\.[^.]+$/, ".jpg"));
      const response = await celebrationTemplatesApi.uploadBackground(editingKind, optimizedFile);
      const next = response.data as Saved;
      setSaved(next);
      writeSavedTemplates(orgId, next);
      toast.success(`Background updated for all ${KIND_NOUN[editingKind]} cards`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not use that image.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  /** Downloads one person's card from the saved default template for their occasion. */
  const downloadFor = async (moment: Moment, customMessage?: string) => {
    setBusy(true);
    setBusyId(moment.id);
    try {
      const { skippedRemote } = await downloadMomentCard(
        moment,
        { companyName, logoUrl: logoFailed ? null : logoUrl },
        saved,
        customMessage,
        photoFailed[moment.id] ? null : moment.person.photoUrl,
      );
      if (skippedRemote) toast.warning("Card saved without the photo/logo: their image host blocks downloads.");
      else toast.success(`${moment.name}'s card downloaded`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the card.");
    } finally {
      setBusy(false);
      setBusyId(null);
    }
  };
  const download = () => downloadFor(selected, message);

  const share = async () => {
    const data = { title: `${selected.kind} · ${selected.name}`, text: message };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(message);
        toast.success("Message copied to clipboard");
      }
    } catch {
      /* the person closed the share sheet */
    }
  };

  return (
    <main className="wp-main-canvas min-h-full p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1450px]">
        <div className="mb-7">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            <Sparkles className="h-4 w-4" /> People moments
          </div>
          <h1>Celebrations</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Birthdays, work anniversaries and new-joiner welcomes from your employee records. Pick a person, customize each card type once, and download it ready to share.
          </p>
        </div>

        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Metric icon={<CalendarDays className="h-5 w-5" />} label="Today" value={counts.today} note="celebrations" tone="bg-indigo-50 text-indigo-600" />
          <Metric icon={<Users className="h-5 w-5" />} label="Next 7 days" value={counts.week} note="moments" tone="bg-emerald-50 text-emerald-600" />
          <Metric icon={<Cake className="h-5 w-5" />} label="Birthdays" value={counts.birthdays} note="in the next 12 months" tone="bg-pink-50 text-pink-600" />
          <Metric icon={<Trophy className="h-5 w-5" />} label="Anniversaries" value={counts.anniversaries} note="in the next 12 months" tone="bg-amber-50 text-amber-600" />
          <Metric icon={<HandHeart className="h-5 w-5" />} label="New joiners" value={counts.joiners} note="joined in the last 30 days" tone="bg-teal-50 text-teal-600" />
        </div>

        {status === "loading" && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading team celebrations">{Array.from({ length: 6 }, (_, index) => <div key={index} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="skeleton-shimmer h-5 w-1/2 rounded-md" /><div className="mt-4 skeleton-shimmer h-4 w-3/4 rounded-md" /><div className="mt-5 skeleton-shimmer h-36 rounded-xl" /></div>)}</div>
        )}

        {status === "error" && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center text-sm text-rose-800">
            Could not load celebrations.{" "}
            <button onClick={() => void load(true)} className="font-bold underline">Try again</button>
          </div>
        )}

        {status === "ready" && moments.length === 0 && (
          <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 text-center">
            <Cake className="mx-auto h-8 w-8 text-slate-300" />
            <h2 className="mt-3">No upcoming moments yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              Add a date of birth and date of joining to your employees&apos; profiles (Employees, then edit a profile) and their birthdays and work anniversaries will appear here. An anniversary shows once a full year is completed. Recent joiners get a welcome card for 30 days.
            </p>
          </div>
        )}

        {status === "ready" && (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--wp-card-shadow)]">
              <div className="space-y-3 border-b border-slate-100 p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2>Upcoming moments</h2>
                  <span className="text-xs text-slate-400">{visible.length} shown</span>
                </div>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people, team or role" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-indigo-400" />
                </div>
                <div className="flex flex-wrap gap-2">
                  {([["all", "All"], ["Birthday", "Birthdays"], ["Work anniversary", "Anniversaries"], ["New joiner", "New joiners"]] as const).map(([id, label]) => (
                    <button key={id} onClick={() => setFilter(id)} className={`rounded-full px-3 py-1 text-xs font-bold transition ${filter === id ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="max-h-[640px] divide-y divide-slate-100 overflow-y-auto">
                {visible.map((m) => (
                  <div key={m.id} className={`flex items-center transition hover:bg-indigo-50/50 ${selected.id === m.id ? "bg-indigo-50/70" : ""}`}>
                  <button onClick={() => pickMoment(m.id)} className="flex min-w-0 flex-1 items-center gap-3 p-4 text-left">
                    <Avatar moment={m} failed={!!photoFailed[m.id]} onFail={() => setPhotoFailed((p) => ({ ...p, [m.id]: true }))} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <span className="truncate">{m.name}</span>
                        {selected.id === m.id && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600" />}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-slate-500">
                        {[m.person.designation, m.person.department].filter(Boolean).join(" · ") || "No role set"}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className={`block text-xs font-bold ${m.daysAway === 0 ? "text-amber-600" : "text-slate-700"}`}>{momentWhen(m)}</span>
                      <span className="mt-1 block text-[10px] text-slate-400">{m.kind === "Birthday" ? "Birthday" : m.kind === "New joiner" ? "New joiner" : `${m.years} year${m.years === 1 ? "" : "s"}`}</span>
                    </span>
                  </button>
                  <button
                    onClick={() => void downloadFor(m, selected.id === m.id ? message : undefined)}
                    disabled={busy}
                    aria-label={`Download ${m.name}'s ${KIND_NOUN[m.kind]} card`}
                    title="Download card with your default template"
                    className="mr-3 grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-indigo-300 hover:bg-white hover:text-indigo-700 disabled:opacity-50"
                  >
                    {busyId === m.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  </button>
                  </div>
                ))}
                {!visible.length && <div className="p-8 text-center text-sm text-slate-500">No moments match.</div>}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--wp-card-shadow)]">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2>Card template</h2>
                  <p className="mt-1 text-xs text-slate-500">Your company logo and name are added automatically.</p>
                  {isSample && <p className="mt-2 inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">Sample preview: nobody has this occasion right now. Your template is saved and used when someone does.</p>}
                </div>
                {/* Each occasion has its own template: pick which one you are setting up. */}
                <div role="tablist" aria-label="Template to edit" className="flex max-w-full flex-wrap rounded-xl bg-slate-100 p-1">
                  {KINDS.map(({ kind, label }) => {
                    const target = firstOfKind(kind);
                    const active = editingKind === kind;
                    return (
                      <button
                        key={kind}
                        role="tab"
                        aria-selected={active}
                        title={target ? undefined : "Nobody has this occasion right now. You can still set up the template on a sample card."}
                        onClick={() => (target ? pickMoment(target.id) : setSampleKind(kind))}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${active ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl shadow-lg ring-1 ring-slate-900/10">
                <div className={`relative mx-auto w-full ${isPortraitTemplate ? "max-w-[380px]" : "max-w-[760px]"}`} style={{ containerType: "inline-size", aspectRatio: template.orientation === "portrait" ? (isRoyalPortrait && template.format === "status" ? "630 / 1120" : "630 / 945") : "1200 / 630", backgroundColor: isRoyalPortrait ? "#071bc4" : undefined, backgroundImage: isRoyalPortrait || designed ? undefined : `url(${background})`, backgroundSize: "cover", backgroundPosition: "center", fontFamily: '"Segoe UI", system-ui, sans-serif' }}>
                  {designed ? (
                    <DesignedCard input={{ background, styleId: template.styleId, orientation: template.orientation, variant: template.variant, kindLabel, name: selected.name, subtitle, message: isAnnouncementTemplate ? "" : message, companyName, dateLabel: momentWhen(selected), logoUrl: logoFailed ? null : logoUrl, photoUrl, initials: personInitials(selected.name) }} />
                  ) : isRoyalPortrait ? (
                    <RoyalPortraitCard kindLabel={kindLabel} name={selected.name} subtitle={subtitle} message={message} dateLabel={selected ? momentWhen(selected) : ""} companyName={companyName} logoUrl={logoFailed ? null : logoUrl} photoUrl={photoUrl} initials={personInitials(selected.name)} announcement={isAnnouncementTemplate} status={template.format === "status"} onLogoError={() => setLogoFailed(true)} onPhotoError={() => setPhotoFailed((p) => ({ ...p, [selected.id]: true }))} />
                  ) : (
                  <>
                  <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: overlayCss(template.styleId, Boolean(template.background)) }} />
                  <div className="absolute min-w-0 overflow-hidden text-white" style={{ inset: "5.3cqw", display: "flex", flexDirection: "column", justifyContent: isPortraitTemplate ? "center" : "flex-start", textAlign: isPortraitTemplate ? "center" : "left", paddingBottom: isPortraitTemplate ? "6cqw" : 0 }}>
                    {isRoyalPortrait && <div className="pointer-events-none absolute left-0 right-0 top-[8cqw] font-semibold leading-none text-amber-300" style={{ fontSize: "5.4cqw" }}>{editingKind === "Work anniversary" ? "Happy Anniversary" : "Happy Birthday"}</div>}
                    <div className="flex w-fit max-w-full min-w-0 items-center" style={{ gap: "1.2cqw", justifyContent: isPortraitTemplate ? "center" : "flex-start", marginTop: isPortraitTemplate ? 0 : "4cqw" }}>
                      <span className="grid shrink-0 place-items-center overflow-hidden bg-white/90" style={{ width: "6cqw", height: "6cqw", borderRadius: "1.5cqw" }}>
                        {logoUrl && !logoFailed ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <AuthenticatedImage src={logoUrl} alt={`${companyName} logo`} className="h-full w-full object-contain p-[0.5cqw]" onError={() => setLogoFailed(true)} />
                        ) : (
                          <span className="font-extrabold text-indigo-700" style={{ fontSize: "2.3cqw" }}>{companyName.slice(0, 2).toUpperCase()}</span>
                        )}
                      </span>
                      <span className="min-w-0 truncate font-bold uppercase tracking-wide text-white" style={{ fontSize: "2.1cqw" }}>{companyName}</span>
                    </div>

                    <div className={`flex items-center ${isPortraitTemplate ? "" : `absolute left-0 right-0 ${isAnnouncementTemplate ? "top-1/2" : "top-[35%]"} -translate-y-1/2 flex-col text-center`}`} style={{ marginTop: isPortraitTemplate ? "3.2cqw" : 0, gap: "1.2cqw", flexDirection: "column" }}>
                      <span className="grid shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white bg-white/95 font-extrabold text-indigo-800 shadow-xl shadow-slate-950/20" style={{ width: "clamp(58px, 13cqw, 104px)", height: "clamp(58px, 13cqw, 104px)", fontSize: "clamp(20px, 3.5cqw, 28px)" }}>
                        {photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <AuthenticatedImage src={photoUrl} alt={selected.name} className="h-full w-full object-contain p-[0.5cqw]" onError={() => setPhotoFailed((p) => ({ ...p, [selected.id]: true }))} />
                        ) : (
                          personInitials(selected.name)
                        )}
                      </span>
                      <div className="min-w-0 w-full">
                        <p className="font-bold uppercase text-white/85" style={{ fontSize: "clamp(11px, 2cqw, 15px)", letterSpacing: "0.18em" }}>{kindLabel}</p>
                        <h3 className="truncate font-extrabold leading-tight drop-shadow-sm" style={{ fontSize: "clamp(20px, 5.3cqw, 40px)", color: isAnnouncementTemplate ? "#ffffff" : "#ffd23f" }}>{selected.name}</h3>
                        {subtitle && <p className="truncate font-semibold text-white" style={{ fontSize: "clamp(12px, 2.3cqw, 18px)" }}>{subtitle}</p>}
                      </div>
                    </div>

                    {!isAnnouncementTemplate && <p className={`line-clamp-3 break-words font-bold text-white ${isPortraitTemplate ? "" : "absolute bottom-[7cqw] left-0 right-0 mx-auto max-w-[82%] text-center"}`} style={{ marginTop: isPortraitTemplate ? "5cqw" : 0, fontSize: isPortraitTemplate ? "2.6cqw" : "clamp(13px, 1.9cqw, 16px)", lineHeight: 1.25, paddingBottom: isPortraitTemplate ? "4cqw" : 0 }}>{message}</p>}
                    <p className="absolute bottom-0 left-0 right-0 text-center font-extrabold tracking-wide text-white drop-shadow-sm" style={{ fontSize: "clamp(14px, 2.5cqw, 18px)" }}>▲ {selected ? momentWhen(selected) : ""}</p>
                  </div>
                  </>
                  )}
                </div>
              </div>

              <div className="mt-5 grid gap-5 border-t border-slate-100 pt-5 lg:grid-cols-2">
                <div>
                  <p className="mb-3 rounded-lg bg-indigo-50 px-3 py-2 text-[11px] font-semibold leading-4 text-indigo-800">
                    Editing the <strong>{editingKind === "Work anniversary" ? "work anniversary" : editingKind === "New joiner" ? "new joiner (welcome)" : "birthday"}</strong> template. It applies to every {KIND_NOUN[editingKind]} card.
                  </p>
                  <p className="mb-2 text-xs font-bold text-slate-700">Card style</p>
                  <div className="flex flex-wrap gap-2">
                    {CARD_STYLES.filter((s) => styleFits(s.id, template.orientation)).map((s) => (
                      <button key={s.id} onClick={() => updateTemplate(editingKind, { styleId: s.id })} className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${template.styleId === s.id ? "border-indigo-500 bg-indigo-50 text-indigo-800" : "border-slate-200 text-slate-600 hover:border-indigo-200"}`}>{s.name}</button>
                    ))}
                  </div>

                  <p className="mb-2 mt-4 text-xs font-bold text-slate-700">Card orientation</p>
                  <div className="flex flex-wrap gap-2">
                    {([["landscape", "Landscape", "Wide, 1200 × 630"], ["portrait", "Portrait", "Tall, for stories and status"]] as const).map(([orientation, label, hint]) => (
                      <button
                        key={orientation}
                        aria-pressed={template.orientation === orientation}
                        onClick={() => {
                          if (template.orientation === orientation) return;
                          // Royal has one layout per orientation, so switching keeps the same look.
                          const styleId = orientation === "portrait"
                            ? template.styleId === "elegant" || template.styleId === "confetti" ? template.styleId : "royalPortrait"
                            : template.styleId === "royalPortrait" ? "royalLandscape" : template.styleId;
                          updateTemplate(editingKind, { orientation, styleId });
                        }}
                        className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${template.orientation === orientation ? "border-indigo-500 bg-indigo-50 text-indigo-800" : "border-slate-200 text-slate-600 hover:border-indigo-200"}`}
                      >
                        {label}
                        <span className="block text-[10px] font-normal text-slate-500">{hint}</span>
                      </button>
                    ))}
                  </div>
                  {isRoyalPortrait && (
                    <>
                      <p className="mb-2 mt-4 text-xs font-bold text-slate-700">Portrait size</p>
                      <div className="flex flex-wrap gap-2">
                        {([["card", "Standard", "2:3, 630 × 945"], ["status", "WhatsApp status", "9:16, 1080 × 1920"]] as const).map(([format, label, hint]) => (
                          <button key={format} type="button" aria-pressed={template.format === format} onClick={() => updateTemplate(editingKind, { format })} className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${template.format === format ? "border-indigo-500 bg-indigo-50 text-indigo-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                            {label}
                            <span className="block text-[10px] font-normal text-slate-500">{hint}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <p className="mb-2 mt-4 text-xs font-bold text-slate-700">Card format</p>
                  <div className="flex flex-wrap gap-2">
                    {([['announcement', 'Announcement'], ['celebration', 'Full celebration']] as const).map(([variant, label]) => (
                      <button key={variant} onClick={() => updateTemplate(editingKind, { variant })} className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${template.variant === variant ? "border-indigo-500 bg-indigo-50 text-indigo-800" : "border-slate-200 text-slate-600 hover:border-indigo-200"}`}>
                        {label}
                      </button>
                    ))}
                  </div>

                  <p className="mb-2 mt-4 text-xs font-bold text-slate-700">Background</p>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => fileInput.current?.click()} className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 hover:border-indigo-400 hover:text-indigo-700"><ImagePlus className="h-3.5 w-3.5" /> Upload background</button>
                    {template.background && (
                      <button onClick={() => updateTemplate(editingKind, { background: null })} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"><RotateCcw className="h-3.5 w-3.5" /> Use default</button>
                    )}
                    <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0])} />
                  </div>
                  <p className="mt-2 text-[11px] leading-4 text-slate-400">
                    {designed || isRoyalPortrait ? "This design has its own artwork. Choose Brand default, Warm sunrise or Midnight to use an uploaded background." : template.background ? "Using your custom background." : "Using the default background."}
                  </p>
                  <button onClick={useSameForAll} className="mt-3 text-[11px] font-bold text-indigo-600 hover:underline">
                    Use this style and background for the other card types too
                  </button>
                </div>

                <div>
                  {isAnnouncementTemplate ? (
                    <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-900">
                      <p className="font-bold">Compact announcement format</p>
                      <p className="mt-1 text-xs leading-5 text-emerald-800">Uses a smaller employee photo and keeps the card clean for phone announcements. The personal-message section is hidden.</p>
                    </div>
                  ) : (
                    <>
                      <label htmlFor="celebration-message" className="mb-2 block text-xs font-bold text-slate-700">Personal message</label>
                      <textarea id="celebration-message" value={message} onChange={(e) => setMessages((prev) => ({ ...prev, [selected.id]: e.target.value }))} rows={5} maxLength={280} className="w-full resize-none rounded-xl border border-slate-200 p-3 text-sm leading-5 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
                      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                        <button onClick={() => setMessages((prev) => { const next = { ...prev }; delete next[selected.id]; return next; })} className="font-semibold text-indigo-600 hover:underline">Reset message</button>
                        <span>{message.length}/280</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <button onClick={() => void share()} disabled={isSample} className="disabled:opacity-50 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"><Share2 className="h-3.5 w-3.5" /> {typeof navigator !== "undefined" && "share" in navigator ? "Share" : "Copy message"}</button>
                <button onClick={() => void download()} disabled={busy || isSample} title={isSample ? "Download is available once a real person has this occasion" : undefined} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Download card (PNG)</button>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}

function Metric({ icon, label, value, note, tone }: { icon: React.ReactNode; label: string; value: number; note: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--wp-card-shadow)]">
      <span className={`mb-4 grid h-9 w-9 place-items-center rounded-xl ${tone}`}>{icon}</span>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        <strong className="text-2xl font-black tracking-tight text-slate-900">{value}</strong>
        <span className="text-[11px] text-slate-400">{note}</span>
      </div>
    </div>
  );
}

function Avatar({ moment, failed, onFail }: { moment: Moment; failed: boolean; onFail: () => void }) {
  const photo = !failed ? moment.person.photoUrl : null;
  return (
    <span className={`grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl text-xs font-black text-white ${moment.kind === "Birthday" ? "bg-pink-500" : moment.kind === "New joiner" ? "bg-teal-500" : "bg-indigo-500"}`}>
      {photo ? (
        <AuthenticatedImage src={photo} alt="" className="h-full w-full object-cover" onError={onFail} />
      ) : (
        personInitials(moment.name)
      )}
    </span>
  );
}

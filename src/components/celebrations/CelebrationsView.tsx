"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import RoyalPortraitCard from "@/components/celebrations/RoyalPortraitCard";
import { Cake, Check, Download, ImagePlus, Loader2, RotateCcw, Search, Share2 } from "lucide-react";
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
import { CARD_STYLES, dataUrlToFile, defaultBackground, DEFAULT_CIRCLE, fileToBackground, overlayCss, styleFits } from "@/lib/celebrationCard";
import { isDesign } from "@/lib/celebrationDesigns";
import DesignedCard from "@/components/celebrations/DesignedCard";
import {
  backgroundOf,
  circleOf,
  customDesignDateLabel,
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
  { kind: "Birthday", label: "Birthday" },
  { kind: "Work anniversary", label: "Anniversary" },
  { kind: "New joiner", label: "Welcome" },
];

/** Thumbnail colour for each card style in the picker. */
const SWATCHES: Record<string, string> = {
  default: "linear-gradient(160deg,#475569,#0f172a)",
  sunrise: "linear-gradient(160deg,#fb923c,#be123c)",
  midnight: "linear-gradient(160deg,#1e293b,#020617)",
  royalPortrait: "linear-gradient(160deg,#1f3df0,#0716a6)",
  royalLandscape: "linear-gradient(160deg,#1f3df0,#0716a6)",
  elegant: "linear-gradient(160deg,#fff7e2,#d4ac52)",
  confetti: "linear-gradient(135deg,#fde68a,#f9a8d4 50%,#a5b4fc)",
  photoFrame: "linear-gradient(160deg,#2235c9,#0c1445)",
};

export default function CelebrationsView() {
  const { user } = useAuth();
  const orgId = String(user?.organization?.id || user?.organizationId || "org");
  const companyName = user?.organization?.name || "Your company";
  const logoUrl = user?.organization?.logoUrl || null;

  const [people, setPeople] = useState<CelebrationPerson[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [filter, setFilter] = useState<Filter>("all");
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Template being edited with a made-up person, because nobody has that occasion right now. */
  const [sampleKind, setSampleKind] = useState<Kind | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Saved>(emptySaved);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveTimer = useRef<number | undefined>(undefined);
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
            for (const [field, orientation] of [["background", "landscape"], ["portraitBackground", "portrait"]] as const) {
              const picture = next[kind][field];
              if (!picture?.startsWith("data:image/")) continue;
              const file = dataUrlToFile(picture, `${kind.toLowerCase().replace(/\s+/g, "-")}-${orientation}.jpg`);
              const uploaded = await celebrationTemplatesApi.uploadBackground(kind, file, orientation);
              next[kind] = { ...next[kind], [field]: (uploaded.data as Saved)[kind][field] };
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
    // Pictures arrive through the upload endpoint, so only a removal (null) is sent. A slider
    // drag changes the template many times: one save follows the last change.
    const payload = Object.fromEntries(Object.entries(next).map(([kind, template]) => [kind, Object.fromEntries(Object.entries(template).filter(([key, value]) => !(/background/i.test(key) && value)))]));
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveQueue.current = saveQueue.current.catch(() => undefined).then(async () => {
        await celebrationTemplatesApi.save(payload);
      }).catch(() => { toast.error("Could not sync the celebration template. Check your connection and try again."); });
    }, 400);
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
  const customBackground = backgroundOf(template);
  const background = customBackground || defaultBackground(editingKind);
  const isRoyalPortrait = isPortraitTemplate && template.styleId === "royalPortrait";
  const designed = isDesign(template.styleId);
  const framed = template.styleId === "photoFrame";
  const circle = circleOf(template) || DEFAULT_CIRCLE[template.orientation];
  const moveCircle = (patch: Partial<typeof circle>) =>
    updateTemplate(editingKind, { [isPortraitTemplate ? "portraitCircle" : "circle"]: { ...circle, ...patch } });
  const firstOfKind = (kind: Kind) => moments.find((m) => m.kind === kind);
  /** Copies this occasion's look to the other two, so a company can use one design everywhere. */
  const useSameForAll = () => {
    const next = { ...saved };
    const { styleId, orientation, format, variant } = template;
    for (const { kind } of KINDS) if (kind !== editingKind) next[kind] = { ...saved[kind], styleId, orientation, format, variant };
    persistAll(next);
    toast.success(`The ${KIND_NOUN[editingKind]} style now applies to every occasion`);
  };
  const photoUrl = !isSample && !photoFailed[selected.id] ? selected.person.photoUrl : null;
  const subtitle = momentSubtitle(selected);
  const kindLabel = momentKindLabel(selected);

  const onUpload = async (file?: File) => {
    if (!file) return;
    try {
      // Keep uploaded artwork as the background and overlay live employee and occasion details.
      const { dataUrl, orientation, circle } = await fileToBackground(file);
      const optimizedFile = dataUrlToFile(dataUrl, file.name.replace(/\.[^.]+$/, ".jpg"));
      const response = await celebrationTemplatesApi.uploadBackground(editingKind, optimizedFile, orientation);
      const next = response.data as Saved;
      persistAll({ ...next, [editingKind]: { ...next[editingKind], orientation, styleId: "photoFrame", format: "card", [orientation === "portrait" ? "portraitCircle" : "circle"]: circle } });
      if (circle) toast.success(`Your ${orientation} design is ready. The photo goes into its white circle.`);
      else toast.success(`Your ${orientation} design is ready. Use the sliders to place the photo.`);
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

  const toneOf = (kind: Kind) => (kind === "Birthday" ? "bg-rose-500" : kind === "New joiner" ? "bg-teal-500" : "bg-indigo-500");
  const occasionOf = (m: Moment) => (m.kind === "Birthday" ? "Birthday" : m.kind === "New joiner" ? "New joiner" : `${m.years} year${m.years === 1 ? "" : "s"}`);
  const swatchOf = (id: string) => {
    if (id === "photoFrame" && template.portraitBackground) return `url(${template.portraitBackground})`;
    if (id === "default" && customBackground) return `url(${customBackground})`;
    return SWATCHES[id] ?? SWATCHES.default;
  };
  const changeOrientation = (orientation: "landscape" | "portrait") => {
    if (template.orientation === orientation) return;
    // An uploaded design comes back as it was.
    if (orientation === "portrait" ? template.portraitBackground : template.background) {
      updateTemplate(editingKind, { orientation, styleId: "photoFrame" });
      return;
    }
    // Royal has one layout per orientation, so switching keeps the same look.
    const styleId = orientation === "portrait"
      ? template.styleId === "elegant" || template.styleId === "confetti" ? template.styleId : "royalPortrait"
      : framed || template.styleId === "royalPortrait" ? "royalLandscape" : template.styleId;
    updateTemplate(editingKind, { orientation, styleId });
  };

  return (
    <main className="wp-main-canvas min-h-full p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <header className="wp-dark-surface overflow-hidden rounded-3xl bg-[#0c1445] px-5 py-6 text-white sm:px-8 sm:py-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-white">Celebrations</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-indigo-100/80">Pick a teammate, check their card, download it. Each occasion keeps its own design.</p>
            </div>
            {status === "ready" && (
              <p className="text-sm text-indigo-100/80">
                <strong className="mr-1.5 text-3xl font-bold tabular-nums text-[#f2c14e]">{counts.today}</strong>today
                <strong className="ml-5 mr-1.5 text-3xl font-bold tabular-nums text-white">{counts.week}</strong>in the next 7 days
              </p>
            )}
          </div>
        </header>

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
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
            <Cake className="mx-auto h-8 w-8 text-slate-300" />
            <h2 className="mt-3">No upcoming moments yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              Add a date of birth and date of joining to your employees&apos; profiles (Employees, then edit a profile) and their birthdays and work anniversaries will appear here. An anniversary shows once a full year is completed. Recent joiners get a welcome card for 30 days.
            </p>
          </div>
        )}

        {status === "ready" && (
          <div className="space-y-6">
            <section aria-label="Choose a person" className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {([["all", "All", moments.length], ["Birthday", "Birthdays", counts.birthdays], ["Work anniversary", "Anniversaries", counts.anniversaries], ["New joiner", "New joiners", counts.joiners]] as const).map(([id, label, count]) => (
                    <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${filter === id ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{label}<span className="tabular-nums opacity-70">{count}</span></button>
                  ))}
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, team or role" aria-label="Search people" className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-400" />
                </div>
              </div>

              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {(showAll ? visible : visible.slice(0, 8)).map((m) => {
                  const active = selected.id === m.id;
                  return (
                    <li key={m.id} className={`flex items-center rounded-2xl border transition ${active ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-indigo-300"}`}>
                      <button onClick={() => pickMoment(m.id)} aria-pressed={active} className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left">
                        <span className="relative shrink-0">
                          <Avatar moment={m} failed={!!photoFailed[m.id]} onFail={() => setPhotoFailed((p) => ({ ...p, [m.id]: true }))} />
                          <span aria-hidden="true" className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${toneOf(m.kind)}`} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-900">{m.name}</span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500">{[m.person.designation, m.person.department].filter(Boolean).join(" · ") || "No role set"}</span>
                          <span className={`mt-0.5 block truncate text-xs font-semibold ${m.daysAway === 0 ? "text-amber-600" : "text-slate-400"}`}>{occasionOf(m)}, {momentWhen(m).toLowerCase()}</span>
                        </span>
                      </button>
                      <button
                        onClick={() => void downloadFor(m, active ? message : undefined)}
                        disabled={busy}
                        aria-label={`Download ${m.name}'s ${KIND_NOUN[m.kind]} card`}
                        title="Download card with your saved design"
                        className="mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white hover:text-indigo-700 disabled:opacity-50"
                      >
                        {busyId === m.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {!visible.length && <p className="py-6 text-center text-sm text-slate-500">{search.trim() ? "No one matches your search." : "No one in this list right now."}</p>}
              {visible.length > 8 && (
                <button onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm font-semibold text-indigo-600 hover:underline">{showAll ? "Show fewer" : `Show all ${visible.length}`}</button>
              )}
            </section>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_380px]">
            <section aria-label="Card preview" className="wp-dark-surface overflow-hidden rounded-3xl bg-[#0c1445] text-white lg:sticky lg:top-4">
              {/* Each occasion has its own template: pick which one you are setting up. */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4">
                <div role="tablist" aria-label="Template to edit" className="flex max-w-full flex-wrap gap-1 rounded-xl bg-white/5 p-1">
                  {KINDS.map(({ kind, label }) => {
                    const target = firstOfKind(kind);
                    const active = editingKind === kind;
                    return (
                      <button
                        key={kind}
                        role="tab"
                        aria-selected={active}
                        title={target ? undefined : "Nobody has this occasion right now. You can still set up the design on a sample card."}
                        onClick={() => (target ? pickMoment(target.id) : setSampleKind(kind))}
                        className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${active ? "bg-[#f2c14e] text-[#0c1445]" : "text-indigo-100/80 hover:bg-white/10"}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-indigo-100/60">{isPortraitTemplate ? "Portrait" : "Landscape"} card for {selected.name}</p>
              </div>

              <div className="bg-[radial-gradient(70%_60%_at_50%_35%,rgba(70,100,255,0.35),transparent)] px-4 py-7 sm:px-8 sm:py-10">
                <div className={`mx-auto w-full overflow-hidden rounded-2xl shadow-[0_30px_70px_-20px_rgba(0,0,0,0.75)] ring-1 ring-white/15 ${isPortraitTemplate ? "max-w-[360px]" : "max-w-[760px]"}`}>
                <div className={`relative mx-auto w-full ${isPortraitTemplate ? "max-w-[380px]" : "max-w-[760px]"}`} style={{ containerType: "inline-size", aspectRatio: framed ? undefined : template.orientation === "portrait" ? (isRoyalPortrait && template.format === "status" ? "630 / 1120" : "630 / 945") : "1200 / 630", backgroundColor: isRoyalPortrait ? "#071bc4" : undefined, backgroundImage: isRoyalPortrait || designed || framed ? undefined : `url(${background})`, backgroundSize: "cover", backgroundPosition: "center", fontFamily: '"Segoe UI", system-ui, sans-serif' }}>
                  {designed || framed ? (
                    <DesignedCard input={{ background, styleId: template.styleId, orientation: template.orientation, variant: template.variant, kindLabel, name: selected.name, subtitle, message: isAnnouncementTemplate ? "" : message, companyName, dateLabel: framed ? customDesignDateLabel(selected) : momentWhen(selected), logoUrl: logoFailed ? null : logoUrl, photoUrl, initials: personInitials(selected.name), circle: circleOf(template), showName: template.showName }} natural={framed} />
                  ) : isRoyalPortrait ? (
                    <RoyalPortraitCard kindLabel={kindLabel} name={selected.name} subtitle={subtitle} message={message} dateLabel={selected ? momentWhen(selected) : ""} companyName={companyName} logoUrl={logoFailed ? null : logoUrl} photoUrl={photoUrl} initials={personInitials(selected.name)} announcement={isAnnouncementTemplate} status={template.format === "status"} onLogoError={() => setLogoFailed(true)} onPhotoError={() => setPhotoFailed((p) => ({ ...p, [selected.id]: true }))} />
                  ) : (
                  <>
                  <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: overlayCss(template.styleId, Boolean(customBackground)) }} />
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
                {isSample && <p className="mx-auto mt-4 max-w-md text-center text-xs leading-5 text-[#f2c14e]">This is a sample: nobody has this occasion right now. Your design is saved and used when someone does.</p>}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 border-t border-white/10 p-4">
                <button onClick={() => void download()} disabled={busy || isSample} title={isSample ? "Download is available once a real person has this occasion" : undefined} className="inline-flex items-center gap-2 rounded-xl bg-[#f2c14e] px-6 py-3 text-sm font-bold text-[#0c1445] transition hover:brightness-105 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download card</button>
                <button onClick={() => void share()} disabled={isSample} className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/10 disabled:opacity-50"><Share2 className="h-4 w-4" /> {typeof navigator !== "undefined" && "share" in navigator ? "Share" : "Copy message"}</button>
              </div>
            </section>

            <section aria-label="Card design" className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5">
              <div>
                <h2>Design</h2>
                <p className="mt-1 text-xs text-slate-500">Saved for every {KIND_NOUN[editingKind]} card.</p>
              </div>

              <div>
                <h3 className="mb-2 text-slate-900">Shape</h3>
                <div className="grid grid-cols-2 gap-2">
                  {([["landscape", "Landscape", "1200 × 630", "h-4 w-7"], ["portrait", "Portrait", "For status", "h-7 w-4"]] as const).map(([orientation, label, hint, shape]) => (
                    <button key={orientation} aria-pressed={template.orientation === orientation} onClick={() => changeOrientation(orientation)} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${template.orientation === orientation ? "border-indigo-500 bg-indigo-50 text-indigo-800" : "border-slate-200 text-slate-600 hover:border-indigo-300"}`}>
                      <span aria-hidden="true" className="grid w-7 shrink-0 place-items-center"><span className={`rounded-[3px] border-2 border-current ${shape}`} /></span>
                      <span className="min-w-0"><span className="block text-sm font-semibold">{label}</span><span className="block text-[11px] text-slate-500">{hint}</span></span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-slate-900">Style</h3>
                <div className="grid grid-cols-3 gap-2">
                  {CARD_STYLES.filter((s) => styleFits(s.id, template.orientation) && (s.id !== "photoFrame" || customBackground)).map((s) => {
                    const active = template.styleId === s.id;
                    return (
                      <button key={s.id} aria-pressed={active} onClick={() => updateTemplate(editingKind, { styleId: s.id })} className="group text-center">
                        <span aria-hidden="true" style={{ background: swatchOf(s.id), backgroundSize: "cover", backgroundPosition: "center" }} className={`relative block h-14 w-full rounded-xl ring-offset-2 transition ${active ? "ring-2 ring-indigo-600" : "ring-1 ring-slate-200 group-hover:ring-indigo-300"}`}>
                          {active && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-indigo-600 p-0.5 text-white" />}
                        </span>
                        <span className={`mt-1.5 block text-[11px] font-semibold leading-4 ${active ? "text-indigo-700" : "text-slate-600"}`}>{s.name}</span>
                      </button>
                    );
                  })}
                </div>
                {isRoyalPortrait && (
                  <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                    {([["card", "Standard 2:3"], ["status", "Status 9:16"]] as const).map(([format, label]) => (
                      <button key={format} type="button" aria-pressed={template.format === format} onClick={() => updateTemplate(editingKind, { format })} className={`rounded-lg px-2 py-1.5 text-xs font-semibold ${template.format === format ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"}`}>{label}</button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="mb-2 text-slate-900">Your picture</h3>
                <button onClick={() => fileInput.current?.click()} className="flex w-full items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3 text-left transition hover:border-indigo-400 hover:bg-indigo-50/50">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600"><ImagePlus className="h-5 w-5" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900">{customBackground ? "Replace picture" : "Upload picture"}</span>
                    <span className="block text-[11px] leading-4 text-slate-500">{isPortraitTemplate ? "1080 × 1920" : "1200 × 630"} works best. JPG, PNG or WEBP, under 2 MB</span>
                  </span>
                </button>
                <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0])} />
                <p className="mt-2 text-[11px] leading-4 text-slate-500">
                  {framed ? "Your artwork stays as the background. The employee photo, anniversary years and event date update automatically." : designed || isRoyalPortrait ? "This style has its own artwork. Pick Brand default, Warm sunrise or Midnight to see your picture." : "Upload a finished design with a white circle for the photo. Landscape and portrait are saved separately."}
                </p>
                {customBackground && (
                  <button onClick={() => updateTemplate(editingKind, { ...(isPortraitTemplate ? { portraitBackground: null, portraitCircle: null } : { background: null, circle: null }), ...(framed ? { styleId: "default" as const } : {}) })} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600"><RotateCcw className="h-3.5 w-3.5" /> Remove picture</button>
                )}
              </div>

              {framed && (
                <div className="space-y-3">
                  <h3 className="text-slate-900">Photo position</h3>
                  {([["cx", "Left to right", 0, 1], ["cy", "Up and down", 0, 1], ["r", "Size", 0.05, 0.45]] as const).map(([key, label, min, max]) => (
                    <label key={key} className="flex items-center gap-3 text-xs font-semibold text-slate-600">
                      <span className="w-24 shrink-0">{label}</span>
                      <input type="range" min={min} max={max} step={0.002} value={circle[key]} onChange={(e) => moveCircle({ [key]: Number(e.target.value) })} className="min-w-0 flex-1 accent-indigo-600" />
                    </label>
                  ))}
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                    <input type="checkbox" checked={template.showName} onChange={(e) => updateTemplate(editingKind, { showName: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
                    Also write the name and role under the photo
                  </label>
                </div>
              )}

              {!framed && (
                <div>
                  <h3 className="mb-2 text-slate-900">Message</h3>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                    {([["announcement", "No message"], ["celebration", "With message"]] as const).map(([variant, label]) => (
                      <button key={variant} aria-pressed={template.variant === variant} onClick={() => updateTemplate(editingKind, { variant })} className={`rounded-lg px-2 py-1.5 text-xs font-semibold ${template.variant === variant ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"}`}>{label}</button>
                    ))}
                  </div>
                  {!isAnnouncementTemplate && (
                    <div className="mt-3">
                      <label htmlFor="celebration-message" className="sr-only">Personal message</label>
                      <textarea id="celebration-message" value={message} onChange={(e) => setMessages((prev) => ({ ...prev, [selected.id]: e.target.value }))} rows={4} maxLength={280} className="w-full resize-none rounded-xl border border-slate-200 p-3 text-sm leading-5 outline-none focus:border-indigo-400" />
                      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                        <button onClick={() => setMessages((prev) => { const next = { ...prev }; delete next[selected.id]; return next; })} className="font-semibold text-indigo-600 hover:underline">Reset message</button>
                        <span>{message.length}/280</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!framed && (
                <button onClick={useSameForAll} className="w-full border-t border-slate-100 pt-4 text-left text-xs font-semibold text-indigo-600 hover:underline">
                  Use this style for the other occasions too
                </button>
              )}
            </section>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function Avatar({ moment, failed, onFail }: { moment: Moment; failed: boolean; onFail: () => void }) {
  const photo = !failed ? moment.person.photoUrl : null;
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
      {photo ? (
        <AuthenticatedImage src={photo} alt="" className="h-full w-full object-cover" onError={onFail} />
      ) : (
        personInitials(moment.name)
      )}
    </span>
  );
}

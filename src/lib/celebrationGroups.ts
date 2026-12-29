import type { Moment, MomentKind } from "./celebrations";

/**
 * The server stores one generated notice per person (and one for a whole bulk import). The notice board shows
 * a single card per occasion per day, so these helpers read who each notice is about and group them.
 */
export type Notice = {
  id: string;
  title: string;
  body: string;
  imageUrl?: string | null;
  pinned: boolean;
  isExpired?: boolean;
  expiresAt?: string | null;
  createdAt: string;
  createdByUserId?: string | null;
  likeCount?: number;
  likedByMe?: boolean;
  likers?: { userId: string; name: string; photoUrl: string | null }[];
  commentCount?: number;
};

export type Celebrant = { name: string; years?: number; postedAt: string };

export type CelebrationEntry<T extends Notice = Notice> = {
  type: "celebration";
  key: string;
  kind: MomentKind;
  items: T[];
  celebrants: Celebrant[];
  pinned: boolean;
  isExpired: boolean;
};

export type BoardEntry<T extends Notice = Notice> = { type: "notice"; key: string; item: T } | CelebrationEntry<T>;

const BIRTHDAY = "Birthday today:";
const ANNIVERSARY = "Work anniversary today:";
const BULK_TITLE = "New team members have joined!";
const BULK_BODY = "Please welcome our new team members:";

export function celebrationOf(notice: Pick<Notice, "title" | "body" | "createdAt">): { kind: MomentKind; celebrants: Celebrant[] } | null {
  const title = notice.title.trim();
  const one = (kind: MomentKind, name: string, years?: number) => ({ kind, celebrants: [{ name: name.trim(), years, postedAt: notice.createdAt }] });

  if (title.startsWith(BIRTHDAY)) return one("Birthday", title.slice(BIRTHDAY.length));
  if (title.startsWith(ANNIVERSARY)) {
    const years = / on (\d+) years? with /.exec(notice.body);
    return one("Work anniversary", title.slice(ANNIVERSARY.length), years ? Number(years[1]) : undefined);
  }
  const welcome = /^Welcome (.+) to the team!$/.exec(title);
  if (welcome) return one("New joiner", welcome[1]);
  if (title === BULK_TITLE && notice.body.startsWith(BULK_BODY)) {
    const names = notice.body.slice(BULK_BODY.length).replace(/\.\s*$/, "").split(",").map((n) => n.trim()).filter(Boolean);
    if (names.length) return { kind: "New joiner", celebrants: names.map((name) => ({ name, postedAt: notice.createdAt })) };
  }
  return null;
}

/** Same occasion on the same day becomes one entry, placed where its first notice was (so pinned stays on top). */
export function groupNotices<T extends Notice>(items: T[]): BoardEntry<T>[] {
  const entries: BoardEntry<T>[] = [];
  const groups = new Map<string, CelebrationEntry<T>>();

  for (const item of items) {
    const found = celebrationOf(item);
    if (!found) {
      entries.push({ type: "notice", key: item.id, item });
      continue;
    }
    // Birthdays and anniversaries all expire at the company's next midnight; welcome posts expire
    // 24 hours after each hire, so those are grouped by the day they were posted.
    const day = found.kind !== "New joiner" && item.expiresAt ? item.expiresAt : new Date(item.createdAt).toDateString();
    const key = `${found.kind}|${day}|${item.isExpired ? "expired" : "live"}`;
    let group = groups.get(key);
    if (!group) {
      group = { type: "celebration", key, kind: found.kind, items: [], celebrants: [], pinned: false, isExpired: Boolean(item.isExpired) };
      groups.set(key, group);
      entries.push(group);
    }
    group.items.push(item);
    group.pinned ||= item.pinned;
    for (const celebrant of found.celebrants) {
      if (!group.celebrants.some((c) => c.name === celebrant.name)) group.celebrants.push(celebrant);
    }
  }
  return entries;
}

/**
 * Matches each name to the celebrations feed for photo, role and years. Anyone the feed does not have
 * (still loading, or outside its date window) still appears, with initials.
 */
export function momentsFor(entry: CelebrationEntry, pool: Moment[], now: Date = new Date()): Moment[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return entry.celebrants.flatMap(({ name, years, postedAt }) => {
    const matches = pool.filter((moment) => moment.kind === entry.kind && moment.name === name);
    if (matches.length) return matches;
    const posted = new Date(postedAt);
    const date = new Date(posted.getFullYear(), posted.getMonth(), posted.getDate());
    const fallback: Moment = {
      id: `post-${entry.kind}-${name}`,
      person: { id: `post-${name}`, firstName: name.split(" ")[0] },
      name,
      kind: entry.kind,
      date,
      daysAway: entry.kind === "New joiner" ? Math.round((date.getTime() - today.getTime()) / 86_400_000) : 0,
      years,
    };
    return [fallback];
  });
}

import { describe, expect, it } from "vitest";
import { groupNotices, momentsFor, type CelebrationEntry, type Notice } from "./celebrationGroups";

const at = "2026-12-14T04:00:00.000Z";
const midnight = "2026-12-14T18:30:00.000Z";
const notice = (id: string, title: string, extra: Partial<Notice> = {}): Notice => ({
  id, title, body: "", pinned: false, createdAt: at, expiresAt: midnight, ...extra,
});

describe("notice board grouping", () => {
  it("puts everyone with the same occasion on one card and leaves other posts alone", () => {
    const entries = groupNotices([
      notice("1", "Birthday today: Asha Rao"),
      notice("2", "Office closed"),
      notice("3", "Birthday today: Ben", { pinned: true }),
      notice("4", "Work anniversary today: Chris", { body: "Congratulations to Chris on 3 years with Acme!" }),
    ]);
    expect(entries.map((e) => e.type)).toEqual(["celebration", "notice", "celebration"]);
    const birthdays = entries[0] as CelebrationEntry;
    expect(birthdays.celebrants.map((c) => c.name)).toEqual(["Asha Rao", "Ben"]);
    expect(birthdays.items.map((i) => i.id)).toEqual(["1", "3"]);
    expect(birthdays.pinned).toBe(true);
    expect((entries[2] as CelebrationEntry).celebrants[0].years).toBe(3);
  });

  it("merges single and bulk welcome posts from the same day, but not from another day", () => {
    const entries = groupNotices([
      notice("1", "Welcome Asha Rao to the team!"),
      notice("2", "New team members have joined!", { body: "Please welcome our new team members: Ben Kay, Chris." }),
      notice("3", "Welcome Dev to the team!", { createdAt: "2026-12-10T04:00:00.000Z", isExpired: true }),
    ]) as CelebrationEntry[];
    expect(entries).toHaveLength(2);
    expect(entries[0].celebrants.map((c) => c.name)).toEqual(["Asha Rao", "Ben Kay", "Chris"]);
  });

  it("uses the feed for details and still shows people the feed does not have", () => {
    const [entry] = groupNotices([notice("1", "Birthday today: Asha Rao"), notice("2", "Birthday today: Ben")]) as CelebrationEntry[];
    const known = { id: "a-birthday", person: { id: "a", designation: "Designer" }, name: "Asha Rao", kind: "Birthday" as const, date: new Date(at), daysAway: 0 };
    const moments = momentsFor(entry, [known], new Date(at));
    expect(moments.map((m) => [m.name, m.person.designation ?? null, m.daysAway])).toEqual([["Asha Rao", "Designer", 0], ["Ben", null, 0]]);
  });
});

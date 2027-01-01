import { vi } from "vitest";
vi.mock("@/components/ui/AuthenticatedImage", () => ({ resolveImageForCanvas: vi.fn() }));
import { beforeEach, describe, expect, it } from "vitest";
import { customDesignDateLabel, emptySaved, momentKindLabel, readSavedTemplates, writeSavedTemplates } from "./celebrationTemplates";
import { defaultBackground } from "./celebrationCard";
import { buildMoments, buildNewJoinerMoments } from "./celebrations";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  } as Storage;
});

describe("celebration templates", () => {
  it("keeps a separate template for new joiners", () => {
    const saved = emptySaved();
    saved["New joiner"] = { ...saved["New joiner"], orientation: "portrait", styleId: "royalPortrait" };
    expect(writeSavedTemplates("org", saved)).toBe(true);
    const read = readSavedTemplates("org");
    expect(read["New joiner"].styleId).toBe("royalPortrait");
    expect(read.Birthday.styleId).toBe("default");
  });

  it("gives workspaces saved before welcome cards existed the default welcome template", () => {
    const old = emptySaved();
    store.set("wp-celebration-template:org", JSON.stringify({ Birthday: old.Birthday, "Work anniversary": old["Work anniversary"] }));
    expect(readSavedTemplates("org")["New joiner"]).toEqual(emptySaved()["New joiner"]);
  });

  it("labels a welcome card and gives it its own artwork", () => {
    const [moment] = buildNewJoinerMoments([{ id: "p", firstName: "Asha", dateOfJoining: new Date().toLocaleDateString("en-CA") }]);
    expect(momentKindLabel(moment)).toBe("Welcome to the team");
    expect(defaultBackground("New joiner")).toBe("/celebrations/welcome.svg");
  });

  it("uses singular and plural anniversary wording and keeps the uploaded card date visible", () => {
    const now = new Date(2026, 10, 5, 12);
    const [oneYear] = buildMoments([{ id: "one", firstName: "Asha", dateOfJoining: "2025-11-05" }], now);
    const [fourYears] = buildMoments([{ id: "four", firstName: "Mira", dateOfJoining: "2022-11-05" }], now);
    const [joiner] = buildNewJoinerMoments([{ id: "new", firstName: "Ravi", dateOfJoining: "2026-11-02" }], now);

    expect(momentKindLabel(oneYear)).toBe("1 year together");
    expect(momentKindLabel(fourYears)).toBe("4 years together");
    expect(customDesignDateLabel(oneYear)).toBe("05 Nov");
    expect(customDesignDateLabel(joiner)).toBe("Joined 02 Nov 2026");
  });
});

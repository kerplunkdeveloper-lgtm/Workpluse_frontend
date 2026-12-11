import { describe, expect, it } from "vitest";
import { cardDimensions } from "./celebrationCard";
import { royalIsBirthday, royalLayout, royalTitle, royalTitleSize } from "./royalPortrait";

describe("royal portrait layout", () => {
  it("titles anniversaries correctly from the kind label", () => {
    expect(royalTitle("Happy birthday")).toBe("Birthday");
    expect(royalTitle("9 years together")).toBe("Anniversary");
    expect(royalIsBirthday("9 years together")).toBe(false);
  });

  it("keeps the long title inside the card", () => {
    expect(royalTitleSize("Anniversary")).toBeLessThan(royalTitleSize("Birthday"));
    expect(royalTitleSize("Anniversary") * 11 * 0.56).toBeLessThanOrEqual(545);
  });

  it("gives the WhatsApp status format a 9:16 shape without overlapping the footer", () => {
    const card = royalLayout("card");
    const status = royalLayout("status");
    expect(card.H).toBe(945);
    expect(status.W / status.H).toBeCloseTo(9 / 16, 2);
    expect(status.photo.cy).toBeGreaterThan(card.photo.cy);
    expect(status.dateY).toBeLessThan(status.H);
    expect(status.messageY + status.messageLine * 3).toBeLessThan(status.dateY);
  });

  it("exports the status card at 1080 x 1920", () => {
    expect(cardDimensions("portrait", "status")).toEqual({ width: 1080, height: 1920 });
    expect(cardDimensions("portrait")).toEqual({ width: 630, height: 945 });
  });
});

describe("welcome card wording", () => {
  it("uses a welcome script line and title, and no line under the photo", async () => {
    const { royalScript, royalShowsKindLine } = await import("./royalPortrait");
    expect(royalScript("Welcome to the team")).toBe("Welcome to");
    expect(royalTitle("Welcome to the team")).toBe("The Team");
    expect(royalShowsKindLine("Welcome to the team")).toBe(false);
    expect(royalScript("Happy birthday")).toBe("Happy");
    expect(royalShowsKindLine("9 years together")).toBe(true);
  });
});

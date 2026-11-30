import { describe, expect, it } from "vitest";
import { likedAndDisliked, nextPreference } from "./preferenceCycle";

describe("nextPreference", () => {
  it("goes neutral, like, dislike and back to neutral", () => {
    expect(nextPreference("neutral")).toBe("like");
    expect(nextPreference("like")).toBe("dislike");
    expect(nextPreference("dislike")).toBe("neutral");
  });
});

describe("likedAndDisliked", () => {
  it("splits by Preference in the order of the Categories, and ignores neutral and unknown ones", () => {
    const preferences = { pets: "like", kitchen: "like", floors: "dislike", ghost: "like" } as const;
    expect(likedAndDisliked(preferences, ["kitchen", "floors", "pets", "trash"])).toEqual({ likes: ["kitchen", "pets"], dislikes: ["floors"] });
  });

  it("is empty when nothing is set", () => {
    expect(likedAndDisliked({}, ["kitchen"])).toEqual({ likes: [], dislikes: [] });
  });
});

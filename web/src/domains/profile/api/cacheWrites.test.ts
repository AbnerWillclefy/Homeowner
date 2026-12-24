import { describe, expect, it } from "vitest";
import { createTestQueryClient } from "../../../shared/query/testing";
import { meKey } from "../../auth/api/queries";
import type { Me } from "../../auth/api/meApi";
import { residentKey, residentsKey } from "../../residents/api/queries";
import { dayPlanKey } from "../../dayplan/api/queries";
import type { Profile } from "./api";
import { saveAway, saveMe, savePhoto } from "./cacheWrites";
import { profileKey } from "./queries";

const OLD: Me = { id: "u1", email: "a@b.c", displayName: null, name: "Old", photoUrl: null, initials: "O", avatarTone: "kitchen", nickname: null };
const NEW: Me = { ...OLD, displayName: "New", name: "New", initials: "N" };

function seeded() {
  const client = createTestQueryClient();
  client.setQueryData(meKey, OLD);
  client.setQueryData(residentsKey, []);
  client.setQueryData(residentKey("r2"), { id: "r2" });
  return client;
}

describe("saveMe (a saved name)", () => {
  it("puts the answer in me and marks the residents list and every resident page stale", async () => {
    const client = seeded();
    await saveMe(client, NEW);
    expect(client.getQueryData(meKey)).toEqual(NEW);
    expect(client.getQueryState(residentsKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(residentKey("r2"))?.isInvalidated).toBe(true);
  });

  it("keeps the saved User when a read that started earlier answers afterwards", async () => {
    const client = seeded();
    let answerOld!: (me: Me) => void;
    const read = client
      .fetchQuery({ queryKey: meKey, queryFn: () => new Promise<Me>((r) => (answerOld = r)), staleTime: 0 })
      .catch(() => undefined);
    await saveMe(client, NEW);
    answerOld(OLD);
    await read;
    expect(client.getQueryData(meKey)).toEqual(NEW);
  });
});

describe("savePhoto", () => {
  it("changes only the photo of the newest User and invalidates the residents", async () => {
    const client = seeded();
    await saveMe(client, NEW);
    await savePhoto(client, "https://x/p.jpg");
    expect(client.getQueryData(meKey)).toEqual({ ...NEW, photoUrl: "https://x/p.jpg" });
    await savePhoto(client, null);
    expect((client.getQueryData(meKey) as Me).photoUrl).toBeNull();
    expect(client.getQueryState(residentsKey)?.isInvalidated).toBe(true);
  });
});

describe("saveAway", () => {
  const PROFILE = { baseline: {}, preferences: {}, restrictions: [], away: null } as unknown as Profile;

  it("sets and clears away on the cached profile and keeps the rest", () => {
    const client = seeded();
    client.setQueryData(profileKey, PROFILE);
    saveAway(client, { startsOn: "2026-12-02", endsOn: "2026-12-12" });
    expect(client.getQueryData(profileKey)).toEqual({ ...PROFILE, away: { startsOn: "2026-12-02", endsOn: "2026-12-12" } });
    saveAway(client, null);
    expect(client.getQueryData(profileKey)).toEqual(PROFILE);
  });

  it("marks the Day Plan and the Residents stale, since away from today returns today's Tasks to the pool", () => {
    const client = seeded();
    client.setQueryData(dayPlanKey, {});
    saveAway(client, { startsOn: "2026-12-02", endsOn: "2026-12-12" });
    expect(client.getQueryState(dayPlanKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(residentsKey)?.isInvalidated).toBe(true);
  });

  it("leaves an unread profile unread", () => {
    const client = seeded();
    saveAway(client, null);
    expect(client.getQueryData(profileKey)).toBeUndefined();
  });
});

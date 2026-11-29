import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../../../shared/query/ApiFailure";
import { createTestQueryClient } from "../../../shared/query/testing";
import type { CreateInviteResult, LookupInviteResult } from "./api";

const lookupInvite = vi.fn<(token: string) => Promise<LookupInviteResult>>();
const createInvite = vi.fn<() => Promise<CreateInviteResult>>();
vi.mock("./api", () => ({ lookupInvite: (token: string) => lookupInvite(token), createInvite: () => createInvite() }));

const { CreateInviteFailure, homeInviteKey, homeInviteQuery, inviteKey, inviteQuery } = await import("./queries");

describe("inviteQuery", () => {
  beforeEach(() => lookupInvite.mockReset());

  it("is keyed by the token, outside the Home's key, so leaving a Home does not touch it", () => {
    expect(inviteKey("abc")).toEqual(["invites", "abc"]);
    expect(inviteQuery("abc").queryKey).toEqual(["invites", "abc"]);
  });

  it.each([{ kind: "valid", expiresAt: "2030-01-22T03:00:00Z" }, { kind: "not-found" }, { kind: "used" }, { kind: "expired" }] as const)(
    "returns %o as data",
    async (result) => {
      lookupInvite.mockResolvedValue(result);
      expect(await createTestQueryClient().fetchQuery(inviteQuery("abc"))).toEqual(result);
      expect(lookupInvite).toHaveBeenCalledWith("abc");
    },
  );

  it.each(["offline", "error"] as const)("throws an ApiFailure of kind %s", async (kind) => {
    lookupInvite.mockResolvedValue({ kind });
    const failure = await createTestQueryClient().fetchQuery(inviteQuery("abc")).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect((failure as ApiFailure).kind).toBe(kind);
  });
});

describe("homeInviteQuery", () => {
  const T0 = Date.parse("2030-01-15T12:00:00Z");
  const made = (n: number): CreateInviteResult => ({ kind: "ok", token: `tok${n}`, expiresAt: new Date(T0 + 7 * 86_400_000).toISOString() });
  let calls = 0;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    calls = 0;
    createInvite.mockReset();
    createInvite.mockImplementation(async () => made(++calls));
  });
  afterEach(() => vi.useRealTimers());

  it("is under the Home's key, so a join or leave clears it", () => {
    expect(homeInviteKey("h1", 2)).toEqual(["home", "h1", "invite", 2]);
  });

  it("reuses the Invite while it is valid, so opening the Sheet again makes no new one", async () => {
    const client = createTestQueryClient();
    const first = await client.fetchQuery(homeInviteQuery("h1", 1));
    vi.setSystemTime(T0 + 6 * 86_400_000);
    const second = await client.fetchQuery(homeInviteQuery("h1", 1));
    expect(second).toEqual(first);
    expect(createInvite).toHaveBeenCalledTimes(1);
  });

  it("makes another once someone has joined, since an Invite is single-use", async () => {
    const client = createTestQueryClient();
    await client.fetchQuery(homeInviteQuery("h1", 1));
    expect((await client.fetchQuery(homeInviteQuery("h1", 2))).token).toBe("tok2");
  });

  it("makes another once it has expired", async () => {
    const client = createTestQueryClient();
    await client.fetchQuery(homeInviteQuery("h1", 1));
    vi.setSystemTime(T0 + 7 * 86_400_000 + 1);
    expect((await client.fetchQuery(homeInviteQuery("h1", 1))).token).toBe("tok2");
  });

  it("is replaced by a renew, which asks for a fresh staleTime of 0", async () => {
    const client = createTestQueryClient();
    await client.fetchQuery(homeInviteQuery("h1", 1));
    const renewed = await client.fetchQuery({ ...homeInviteQuery("h1", 1), staleTime: 0 });
    expect(renewed.token).toBe("tok2");
    expect(client.getQueryData(homeInviteKey("h1", 1))).toEqual(renewed);
  });

  it.each(["too-many", "none", "offline", "error"] as const)("throws a CreateInviteFailure for %s and is not retried", async (kind) => {
    createInvite.mockResolvedValue({ kind });
    const failure = await createTestQueryClient().fetchQuery(homeInviteQuery("h1", 1)).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(CreateInviteFailure);
    expect((failure as InstanceType<typeof CreateInviteFailure>).reason).toBe(kind);
    expect(createInvite).toHaveBeenCalledTimes(1);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, NotSignedIn } from "../../api/client";
import { createConnectToken, createReconnectToken, deleteManualCard, getManualCards, getSources, parseStatus, putSourceName, registerItem, removeItem, saveManualCard } from "./api";

const bank = { id: "s1", itemId: "i1", name: "Itaú", bankName: "Itaú", kind: "checking", currency: "BRL", closeDay: null, dueDay: null };
const status = (sources: unknown[] = [bank]) => ({ configured: true, importing: false, lastSyncedAt: "2026-11-08T13:05:00Z", sources });

describe("parseStatus", () => {
  it("reads a Source with and without its balance", () => {
    const parsed = parseStatus(status([bank, { ...bank, id: "s2", balanceCents: 123_45, balanceOn: "2026-11-08" }]));
    expect(parsed?.sources[0]).not.toHaveProperty("balanceCents");
    expect(parsed?.sources[1]).toMatchObject({ balanceCents: 12_345, balanceOn: "2026-11-08" });
    expect(parsed).toMatchObject({ importing: false, lastSyncedAt: "2026-11-08T13:05:00Z" });
  });

  it("keeps a zero balance, which is not 'no balance'", () => {
    expect(parseStatus(status([{ ...bank, balanceCents: 0, balanceOn: "2026-11-08" }]))?.sources[0]?.balanceCents).toBe(0);
  });

  it("stands in for a missing bank name and idle sync keys", () => {
    expect(parseStatus({ sources: [{ id: "s1", itemId: "i1", name: "Nu", kind: "credit_card", currency: "BRL" }] })).toEqual({
      sources: [{ id: "s1", itemId: "i1", name: "Nu", bankName: "Nu", kind: "credit_card", currency: "BRL", closeDay: null, dueDay: null }],
      items: [],
      importing: false,
      lastSyncedAt: null,
    });
  });

  it("reads a card's credit limit when the bank gives one", () => {
    const parsed = parseStatus(status([{ ...bank, kind: "credit_card", creditLimitCents: 1_200_000 }, { ...bank, id: "s2", kind: "credit_card" }]));
    expect(parsed?.sources[0]?.creditLimitCents).toBe(1_200_000);
    expect(parsed?.sources[1]).not.toHaveProperty("creditLimitCents");
  });

  it("reads the connected banks with their status and product count", () => {
    const items = [{ id: "i1", bankName: "Nubank", status: "ok", products: 3 }, { id: "i2", bankName: null, status: "reconnect", products: 0 }];
    expect(parseStatus({ ...status(), items })?.items).toEqual([
      { id: "i1", bankName: "Nubank", status: "ok", products: 3 },
      { id: "i2", bankName: null, status: "reconnect", products: 0 },
    ]);
  });

  it("reads a missing items list as empty, as an older API sends it", () => {
    expect(parseStatus(status())?.items).toEqual([]);
  });

  it.each([
    ["not an object", "x"],
    ["null", null],
    ["no sources", { importing: false }],
    ["sources not a list", { sources: {} }],
    ["importing not a boolean", { ...status(), importing: "no" }],
    ["lastSyncedAt a number", { ...status(), lastSyncedAt: 3 }],
    ["a Source not an object", status(["x"])],
    ["a Source without an id", status([{ ...bank, id: 1 }])],
    ["a balance without its day", status([{ ...bank, balanceCents: 5 }])],
    ["a day without its balance", status([{ ...bank, balanceOn: "2026-11-08" }])],
    ["a fractional balance", status([{ ...bank, balanceCents: 1.5, balanceOn: "2026-11-08" }])],
    ["a balance day that is not text", status([{ ...bank, balanceCents: 5, balanceOn: 8 }])],
    ["a close day that is text", status([{ ...bank, closeDay: "8" }])],
    ["a Source without a currency", status([{ ...bank, currency: undefined }])],
    ["a credit limit that is text", status([{ ...bank, creditLimitCents: "12" }])],
    ["a Source without an item id", status([{ ...bank, itemId: undefined }])],
    ["a Source with a numeric item id", status([{ ...bank, itemId: 7 }])],
    ["items not a list", { ...status(), items: {} }],
    ["an item with an unknown status", { ...status(), items: [{ id: "i1", bankName: "X", status: "lost", products: 1 }] }],
    ["an item without a product count", { ...status(), items: [{ id: "i1", bankName: "X", status: "ok" }] }],
  ])("refuses %s", (_, body) => {
    expect(parseStatus(body)).toBeNull();
  });
});

const reply = (s: number, data?: unknown) => ({ status: s, data });
let request: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.restoreAllMocks();
  request = vi.spyOn(apiClient, "request");
});
const answer = (value: unknown) => request.mockResolvedValue(value as never);
const refuse = (error: unknown) => request.mockRejectedValue(error);

describe("getSources", () => {
  it("returns the parsed status", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue(reply(200, status()));
    expect((await getSources()).sources).toHaveLength(1);
  });
  it.each([reply(200, { nope: 1 }), reply(200, "x"), reply(500, status()), reply(403)])("throws on %j", async (response) => {
    vi.spyOn(apiClient, "get").mockResolvedValue(response);
    await expect(getSources()).rejects.toThrow();
  });
});

describe("createConnectToken", () => {
  it("returns the token and the sandbox flag", async () => {
    answer(reply(200, { connectToken: "t", includeSandbox: true }));
    expect(await createConnectToken()).toEqual({ kind: "ok", connectToken: "t", includeSandbox: true });
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ method: "POST", url: "/me/finance/connect-token" }));
  });
  it.each([[{}], [{ connectToken: "", includeSandbox: false }], [{ connectToken: "t" }], [{ connectToken: 1, includeSandbox: false }], ["x"], [null]])("treats the body %j as an error", async (body) => {
    answer(reply(200, body));
    expect(await createConnectToken()).toEqual({ kind: "error" });
  });
  it.each([
    [reply(409), "no-credentials"],
    [reply(422, { error: "pluggy_credentials_rejected" }), "rejected"],
    [reply(422, { error: "other" }), "item-refused"],
    [reply(502), "unavailable"],
    [reply(500, "oops"), "error"],
  ])("maps %j to %s", async (response, kind) => {
    answer(response);
    expect(await createConnectToken()).toEqual({ kind });
  });
  it("tells a lost session from a lost connection", async () => {
    refuse(new NotSignedIn());
    expect(await createConnectToken()).toEqual({ kind: "not-signed-in" });
    refuse(new Error("network"));
    expect(await createConnectToken()).toEqual({ kind: "offline" });
  });
});

describe("createReconnectToken", () => {
  it("asks for the Item's token and returns the Pluggy item to update", async () => {
    answer(reply(200, { connectToken: "t", includeSandbox: false, updateItem: "pl-1" }));
    expect(await createReconnectToken("i 1")).toEqual({ kind: "ok", connectToken: "t", includeSandbox: false, updateItem: "pl-1" });
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ method: "POST", url: "/me/finance/items/i%201/connect-token" }));
  });
  it.each([[{ connectToken: "t", includeSandbox: false }], [{ connectToken: "t", includeSandbox: false, updateItem: "" }], [{ connectToken: "t", includeSandbox: false, updateItem: 3 }], [{ includeSandbox: false, updateItem: "p" }], ["x"]])("treats the body %j as an error", async (body) => {
    answer(reply(200, body));
    expect(await createReconnectToken("i1")).toEqual({ kind: "error" });
  });
  it.each([
    [reply(404, { error: "not found" }), "error"],
    [reply(409), "no-credentials"],
    [reply(422, { error: "pluggy_credentials_rejected" }), "rejected"],
    [reply(502), "unavailable"],
  ])("maps %j to %s", async (response, kind) => {
    answer(response);
    expect(await createReconnectToken("i1")).toEqual({ kind });
  });
  it("tells a lost session from a lost connection", async () => {
    refuse(new NotSignedIn());
    expect(await createReconnectToken("i1")).toEqual({ kind: "not-signed-in" });
    refuse(new Error("network"));
    expect(await createReconnectToken("i1")).toEqual({ kind: "offline" });
  });
});

describe("removeItem", () => {
  it("sends DELETE for the Item", async () => {
    answer(reply(204));
    expect(await removeItem("i 1")).toEqual({ kind: "ok" });
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ method: "DELETE", url: "/me/finance/items/i%201" }));
  });
  it("reads 404 as not found, and anything else as an error", async () => {
    answer(reply(404, { error: "not found" }));
    expect(await removeItem("i1")).toEqual({ kind: "not-found" });
    answer(reply(500));
    expect(await removeItem("i1")).toEqual({ kind: "error" });
    refuse(new Error("network"));
    expect(await removeItem("i1")).toEqual({ kind: "error" });
  });
});

describe("registerItem", () => {
  it("sends the item and returns the new status", async () => {
    answer(reply(200, status()));
    const result = await registerItem("item-1");
    expect(result.kind).toBe("ok");
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ method: "POST", url: "/me/finance/items", data: { itemId: "item-1" } }));
  });
  it("treats a malformed status as an error", async () => {
    answer(reply(200, { sources: "x" }));
    expect(await registerItem("i")).toEqual({ kind: "error" });
  });
  it("maps a login failure and a Pluggy outage", async () => {
    answer(reply(422, { error: "item login failed" }));
    expect(await registerItem("i")).toEqual({ kind: "item-refused" });
    answer(reply(502));
    expect(await registerItem("i")).toEqual({ kind: "unavailable" });
  });
});

describe("putSourceName", () => {
  it("sends the name, or null for the bank's", async () => {
    const put = vi.spyOn(apiClient, "put").mockResolvedValue(reply(204));
    expect(await putSourceName("a/b", "Conta")).toEqual({ kind: "ok" });
    expect(put).toHaveBeenCalledWith("/me/finance/sources/a%2Fb/name", { name: "Conta" });
    await putSourceName("s1", null);
    expect(put).toHaveBeenLastCalledWith("/me/finance/sources/s1/name", { name: null });
  });
  it("hands back the field codes of a 400, and falls back when the body has none", async () => {
    const put = vi.spyOn(apiClient, "put").mockResolvedValue(reply(400, { fields: { name: "too_long" } }));
    expect(await putSourceName("s1", "x")).toEqual({ kind: "fields", fields: { name: "too_long" } });
    put.mockResolvedValue(reply(400, "bad"));
    expect(await putSourceName("s1", "x")).toEqual({ kind: "error" });
    put.mockResolvedValue(reply(404));
    expect(await putSourceName("s1", "x")).toEqual({ kind: "error" });
  });
  it("reports a lost connection", async () => {
    vi.spyOn(apiClient, "put").mockRejectedValue(new Error("network"));
    expect(await putSourceName("s1", "x")).toEqual({ kind: "offline" });
  });
});

const CARD = { id: "m1", name: "Fatura Naiara", dueDay: 10, pixRecipient: "Naiara Souza", bills: { "2026-11": 119_000, "2027-05": 0 } };

describe("getManualCards", () => {
  it("reads a card with its typed months and a null recipient", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue(reply(200, { cards: [CARD, { ...CARD, id: "m2", pixRecipient: null, bills: {} }] }));
    expect(await getManualCards()).toEqual([CARD, { ...CARD, id: "m2", pixRecipient: null, bills: {} }]);
  });
  it.each([
    ["a failure", reply(500, { cards: [] })],
    ["no cards list", reply(200, {})],
    ["a card that is not an object", reply(200, { cards: ["x"] })],
    ["an id that is a number", reply(200, { cards: [{ ...CARD, id: 1 }] })],
    ["a name that is a number", reply(200, { cards: [{ ...CARD, name: 3 }] })],
    ["a fractional due day", reply(200, { cards: [{ ...CARD, dueDay: 1.5 }] })],
    ["a recipient that is a number", reply(200, { cards: [{ ...CARD, pixRecipient: 3 }] })],
    ["a recipient left out", reply(200, { cards: [{ ...CARD, pixRecipient: undefined }] })],
    ["bills null", reply(200, { cards: [{ ...CARD, bills: null }] })],
    ["a bill month that is not YYYY-MM", reply(200, { cards: [{ ...CARD, bills: { "2026-13": 1 } }] })],
    ["a bill that is text", reply(200, { cards: [{ ...CARD, bills: { "2026-11": "1" } }] })],
  ])("throws on %s", async (_, response) => {
    vi.spyOn(apiClient, "get").mockResolvedValue(response);
    await expect(getManualCards()).rejects.toThrow();
  });
});

describe("saveManualCard and deleteManualCard", () => {
  const input = { name: "Fatura Naiara", dueDay: 10, pixRecipient: null, bills: { "2026-11": null } };
  it("POSTs a new card and PUTs an existing one", async () => {
    answer(reply(201, CARD));
    expect(await saveManualCard(null, input)).toEqual({ kind: "ok" });
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ method: "POST", url: "/me/finance/manual-cards", data: input }));
    answer(reply(200, CARD));
    expect(await saveManualCard("m1", input)).toEqual({ kind: "ok" });
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ method: "PUT", url: "/me/finance/manual-cards/m1" }));
  });
  it("hands back the field codes of a 400, a missing card and other failures", async () => {
    answer(reply(400, { error: "invalid manual card", fields: { bills: "invalid_month" } }));
    expect(await saveManualCard(null, input)).toEqual({ kind: "fields", fields: { bills: "invalid_month" } });
    answer(reply(404));
    expect(await saveManualCard("m1", input)).toEqual({ kind: "not-found" });
    answer(reply(500));
    expect(await saveManualCard("m1", input)).toEqual({ kind: "error" });
    refuse(new Error("offline"));
    expect(await saveManualCard("m1", input)).toEqual({ kind: "error" });
  });
  it("DELETEs and expects 204", async () => {
    answer(reply(204));
    expect(await deleteManualCard("m1")).toEqual({ kind: "ok" });
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ method: "DELETE", url: "/me/finance/manual-cards/m1" }));
    answer(reply(404));
    expect(await deleteManualCard("m1")).toEqual({ kind: "not-found" });
    answer(reply(500));
    expect(await deleteManualCard("m1")).toEqual({ kind: "error" });
  });
});

import { describe, expect, it } from "vitest";
import { createTestQueryClient } from "../../../shared/query/testing";
import { dayPlanKey } from "../api/queries";
import { rankKey } from "../../ranks/api/queries";
import { residentKey } from "../../residents/api/queries";
import { dayPlan } from "../testing/fixtures";
import { invalidateDayPlan, writeAcceptedAnswer, writeActionAnswer } from "./planCache";

const OLD = dayPlan({ energy: 3 });
const NEW = dayPlan({ energy: 8 });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("writeActionAnswer", () => {
  it("is not overwritten by a refetch that started before the action", async () => {
    const client = createTestQueryClient();
    const read = deferred<typeof OLD>();
    const refetch = client.fetchQuery({ queryKey: dayPlanKey, queryFn: () => read.promise }).catch(() => undefined);

    await writeActionAnswer(client, NEW);
    read.resolve(OLD);
    await refetch;

    expect(client.getQueryData(dayPlanKey)).toEqual(NEW);
  });

  it("replaces a cached plan when nothing is in flight", async () => {
    const client = createTestQueryClient();
    client.setQueryData(dayPlanKey, OLD);
    await writeActionAnswer(client, NEW);
    expect(client.getQueryData(dayPlanKey)).toEqual(NEW);
  });
});

describe("writeAcceptedAnswer", () => {
  it("writes the plan", async () => {
    const client = createTestQueryClient();
    await writeAcceptedAnswer(client, NEW);
    expect(client.getQueryData(dayPlanKey)).toEqual(NEW);
  });

  it("marks every Resident's page stale, so the page reads again inside its staleTime", async () => {
    const client = createTestQueryClient();
    client.setQueryData(residentKey("me"), null);
    await writeAcceptedAnswer(client, NEW);
    expect(client.getQueryState(residentKey("me"))?.isInvalidated).toBe(true);
  });

  it("is the only write that touches the rank", async () => {
    const client = createTestQueryClient();
    client.setQueryData(rankKey, 1);
    await writeActionAnswer(client, NEW);
    expect(client.getQueryState(rankKey)?.isInvalidated).toBe(false);
  });

  it("marks the rank stale too, since an accepted action can move the Points", async () => {
    const client = createTestQueryClient();
    client.setQueryData(rankKey, 1);
    await writeAcceptedAnswer(client, NEW);
    expect(client.getQueryState(rankKey)?.isInvalidated).toBe(true);
  });
});

describe("invalidateDayPlan", () => {
  it("marks the Day Plan stale", async () => {
    const client = createTestQueryClient();
    client.setQueryData(dayPlanKey, OLD);
    await invalidateDayPlan(client);
    expect(client.getQueryState(dayPlanKey)?.isInvalidated).toBe(true);
  });
});

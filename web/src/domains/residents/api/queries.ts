import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { ApiFailure, toQueryData } from "../../../shared/query/ApiFailure";
import { refetchUnlessSucceeded } from "../../../shared/query/queryClient";
import { getHistory, getResident, getResidents, type HistoryPage, type HistoryParams, type Resident, type ResidentDetail } from "./api";

/**
 * `GET /home/residents`, under the Home's key so a join or leave clears it (ADR 0013). It is a prefix of every
 * Resident's key, so a write to this exact key leaves the pages alone.
 */
export const residentsKey = ["home", "residents"] as const;

/** One Resident's page, `GET /home/residents/{id}`: one key per Resident, so each person's page is cached on its own. */
export const residentKey = (id: string) => ["home", "residents", id] as const;

const RESIDENT_STALE_MS = 30_000;

/** The Home's Residents. The queryFn throws an `ApiFailure` on a failed call. */
export const residentsQuery = queryOptions({
  queryKey: residentsKey,
  queryFn: async (): Promise<Resident[]> => {
    const result = await getResidents();
    // The list is only read while there is a Home; if the API says there is none, that is a failure to show.
    if (result.kind === "none") throw new ApiFailure("error");
    return toQueryData(result).residents;
  },
  refetchOnMount: refetchUnlessSucceeded,
});

/**
 * One Resident's page data, or null for a Resident who is not in this Home (`not-found`, or `none` when there is
 * no Home): the page shows both the same calm way. A failed call throws an `ApiFailure`.
 *
 * Me's My Completions reads the same key. The caller's own entry (`you`) has a 30s `staleTime`, so coming back to
 * Me, or a link to your own id that redirects to Me, does not read it again; after that a visit refetches behind
 * the data on screen. A housemate's entry keeps the default 0.
 */
export const residentQuery = (id: string) =>
  queryOptions({
    queryKey: residentKey(id),
    queryFn: async (): Promise<ResidentDetail | null> => {
      const result = await getResident(id);
      if (result.kind === "not-found") return null;
      return toQueryData(result)?.resident ?? null;
    },
    // Only the caller's own entry is kept fresh: a housemate's page still reads again on every visit.
    staleTime: (query) => (query.state.data?.you ? RESIDENT_STALE_MS : 0),
  });

/** The Home's history, `GET /home/completions`, under the Home's key so a join or leave clears it (ADR 0013). */
export const historyKey = ["home", "completions"] as const;

/** The filters that narrow the history; each is part of the query key, so a change starts again at page 1. */
export type HistoryFilters = Omit<HistoryParams, "before">;

/** The history in pages, newest first: each page's cursor is the next page's param. A failed call throws an `ApiFailure`. */
export const historyQuery = (filters: HistoryFilters) =>
  infiniteQueryOptions({
    queryKey: [...historyKey, filters],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<HistoryPage> => {
      const result = await getHistory({ ...filters, before: pageParam });
      // Read only while there is a Home; no Home is a failure to show.
      if (result.kind === "none") throw new ApiFailure("error");
      const { date, entries, next } = toQueryData(result);
      return { date, entries, next };
    },
    getNextPageParam: (last) => last.next ?? undefined,
  });

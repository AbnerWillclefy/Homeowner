import {
  avatarFor,
  json,
  shownName,
  signedIn,
  type FakeApi,
  type FakeState,
  type FakeCompletion,
  type FakeResident,
} from "../api";
import { FAKE_NOW, FAKE_TODAY } from "./today";

const DAY_MS = 86_400_000;

/** The Home's local date of an instant, YYYY-MM-DD, the way the API groups Completions. */
function localDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(Date.parse(iso));
}

/** The thirty local dates ending at today, as the API's window: today and 29 before. */
function windowStart(today: string): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - 29 * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** The seven local dates ending at today, as the API's `doneLast7Days`: today and 6 before. */
function weekStart(today: string): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - 6 * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** Completions in the window grouped into days, newest day first and oldest first within a day. */
function groupByDay(completions: FakeCompletion[], timeZone: string) {
  const from = windowStart(FAKE_TODAY);
  const inWindow = completions
    .map((completion) => ({
      completion,
      date: localDate(completion.completedAt, timeZone),
    }))
    .filter(({ date }) => date >= from && date <= FAKE_TODAY)
    .sort((a, b) =>
      a.date === b.date
        ? a.completion.completedAt.localeCompare(b.completion.completedAt)
        : b.date.localeCompare(a.date),
    );
  const days: { date: string; completions: unknown[] }[] = [];
  for (const { completion, date } of inWindow) {
    const { id, choreName, category, completedAt, with: partners } = completion;
    const row = {
      id,
      choreId: `chore-of-${id}`,
      choreName,
      category,
      completedAt,
      with: partners ?? [],
    };
    const last = days[days.length - 1];
    if (last?.date === date) last.completions.push(row);
    else days.push({ date, completions: [row] });
  }
  const week = weekStart(FAKE_TODAY);
  return {
    days,
    count: inWindow.length,
    lastWeek: inWindow.filter(({ date }) => date >= week).length,
  };
}

/** `GET /home/residents/{id}`'s body for one Resident. */
function detailOf(resident: FakeResident, timeZone: string) {
  const { days, count, lastWeek } = groupByDay(
    resident.completions ?? [],
    timeZone,
  );
  return {
    date: FAKE_TODAY,
    joinedAt: resident.joinedAt ?? FAKE_TODAY,
    id: resident.id,
    you: resident.you,
    name: resident.name,
    photoUrl: resident.photoUrl,
    ...avatarFor(resident.name),
    streak: resident.streak ?? 0,
    doneLast30Days: count,
    doneLast7Days: lastWeek,
    days,
  };
}

/**
 * `GET /home/completions`: every Resident's Completions (and `leftCompletions`, with no Residents), newest first, in pages of
 * `historyPageSize` (50 by default) with `{date, entries, next}`. `resident`, `category` and `chore` narrow it (the chore
 * is the id of the Home's Chore with the Completion's name), and `before` is the cursor `next` gave, `<completedAt>|<id>`; a bad one is 400.
 * `editable` is whether its Home-local day is within the last 30 (the window of PATCH).
 *
 * `GET /home/residents`: `{date, residents}` with the Home's Residents, their shown names, avatar fallback, Streak,
 * done-today count and Check-in flag, and no emails or user ids. Without `state.residents` it lists only the caller, so a spec
 * that does not care about housemates still gets a valid answer. 404 without a Home.
 *
 * `GET /home/residents/{id}`: one of those Residents with their Streak, the number of Completions in the last 30
 * and the last 7 local days, the date they joined and those Completions grouped by day (from `FakeResident.completions`, in the Home's time zone). An
 * id that is not in the list is `404 resident not found`, like the API; 404 `no home` without a Home.
 *
 * `PATCH /home/completions/{id}`: corrects a Completion's time, its Residents or both (see the rules below), against
 * the clock `FAKE_NOW` and the Home's zone.
 */
export function residentsHandlers(api: FakeApi): void {
  const list = (state: FakeState): FakeResident[] => {
    const { email, displayName, photoUrl } = state.user;
    const caller: FakeResident = {
      id: "resident-1",
      you: true,
      name: shownName({ email, displayName }),
      photoUrl: photoUrl ?? null,
      completions: state.callerCompletions,
    };
    return state.residents ?? [caller];
  };

  api.on(
    "GET /home/residents",
    signedIn((_, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      const residents = list(state).map((resident) => ({
        id: resident.id,
        you: resident.you,
        name: resident.name,
        photoUrl: resident.photoUrl,
        ...avatarFor(resident.name),
        streak: resident.streak ?? 0,
        doneToday: resident.doneToday ?? 0,
        checkedInToday: resident.checkedInToday ?? false,
      }));
      return json(200, { date: FAKE_TODAY, residents });
    }),
  );

  api.on(
    "GET /home/completions",
    signedIn((request, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      const zone = state.home.timezone;
      const everyone = list(state);
      const params = request.url.searchParams;
      const before = params.get("before");
      if (before !== null && !/^[^|]+\|[^|]+$/.test(before))
        return json(400, { error: "invalid cursor" });
      // The Chore of a Completion, by name; one the Home no longer has keeps the id `detailOf` makes up.
      const choreIdOf = (completion: FakeCompletion) =>
        state.chores.find((chore) => chore.name === completion.choreName)?.id ??
        `chore-of-${completion.id}`;
      const entries = [
        ...everyone.flatMap((resident) =>
          (resident.completions ?? []).map((completion) => ({
            completion,
            owners: [
              resident,
              ...(completion.with ?? []).flatMap(({ id }) =>
                everyone.filter((other) => other.id === id),
              ),
            ],
          })),
        ),
        ...(state.leftCompletions ?? []).map((completion) => ({
          completion,
          owners: [] as FakeResident[],
        })),
      ]
        .filter(
          ({ completion }, at, all) =>
            all.findIndex((other) => other.completion.id === completion.id) ===
            at,
        )
        .filter(({ completion, owners }) => {
          const resident = params.get("resident");
          const category = params.get("category");
          const chore = params.get("chore");
          return (
            (resident === null ||
              owners.some((owner) => owner.id === resident)) &&
            (category === null || completion.category === category) &&
            (chore === null || choreIdOf(completion) === chore) &&
            (before === null ||
              `${completion.completedAt}|${completion.id}` < before)
          );
        })
        .sort((a, b) =>
          `${b.completion.completedAt}|${b.completion.id}`.localeCompare(
            `${a.completion.completedAt}|${a.completion.id}`,
          ),
        );
      const size = state.historyPageSize ?? 50;
      const page = entries.slice(0, size);
      const last = page[page.length - 1]?.completion;
      return json(200, {
        date: FAKE_TODAY,
        entries: page.map(({ completion, owners }) => {
          const completedOn = localDate(completion.completedAt, zone);
          return {
            id: completion.id,
            choreId: choreIdOf(completion),
            choreName: completion.choreName,
            category: completion.category,
            completedAt: completion.completedAt,
            completedOn,
            residents: owners.map((owner) => ({
              id: owner.id,
              name: owner.name,
              photoUrl: owner.photoUrl,
              ...avatarFor(owner.name),
            })),
            editable: completedOn >= windowStart(FAKE_TODAY),
          };
        }),
        next:
          entries.length > size && last
            ? `${last.completedAt}|${last.id}`
            : null,
      });
    }),
  );

  api.on(
    "GET /home/residents/{id}",
    signedIn((request, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      const resident = list(state).find(
        (row) => row.id === request.params["id"],
      );
      if (resident === undefined)
        return json(404, { error: "resident not found" });
      return json(200, detailOf(resident, state.home.timezone));
    }),
  );

  // The server's rules for correcting a Completion (backend/internal/residents/move.go, ADR 0031), in its order:
  // unknown, nothing to change, a bad time, a bad Resident list, in the future, before today-29 in the Home's zone,
  // before the Task's window, the count against the Chore's `people`. Any Resident of the Home may correct any of its
  // Completions. On success the state changes, so later reads agree: the Completion is on its new day and under its
  // new Residents (the first is the owner, the rest are `with`), and Today's Done list drops it when it left today.
  api.on(
    "PATCH /home/completions/{id}",
    signedIn((request, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      const id = request.params["id"];
      const everyone = list(state);
      const caller = everyone.find((resident) => resident.you);
      const completion = [
        ...everyone.flatMap((resident) => resident.completions ?? []),
        ...(state.leftCompletions ?? []),
      ].find((row) => row.id === id);
      if (caller === undefined || completion === undefined)
        return json(404, { error: "completion not found" });

      const body =
        typeof request.body === "object" && request.body !== null
          ? (request.body as Record<string, unknown>)
          : {};
      const raw = body["completedAt"];
      const ids = body["residentIds"];
      if (raw === undefined && ids === undefined)
        return json(400, { error: "nothing_to_change" });
      let at = completion.completedAt;
      if (raw !== undefined) {
        if (
          typeof raw !== "string" ||
          !/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(raw) ||
          Number.isNaN(Date.parse(raw))
        ) {
          return json(400, { error: "invalid_completed_at" });
        }
        at = new Date(raw).toISOString();
      }
      if (
        ids !== undefined &&
        (!Array.isArray(ids) || ids.some((rid) => typeof rid !== "string"))
      )
        return json(400, { error: "not_a_resident" });
      const chosen = ids === undefined ? undefined : (ids as string[]);
      if (chosen !== undefined && new Set(chosen).size !== chosen.length)
        return json(400, { error: "wrong_resident_count" });
      if (
        chosen?.some((rid) => !everyone.some((resident) => resident.id === rid))
      )
        return json(400, { error: "not_a_resident" });

      const date = localDate(at, state.home.timezone);
      if (Date.parse(at) > Date.parse(FAKE_NOW))
        return json(400, { error: "in_future" });
      if (
        date < windowStart(FAKE_TODAY) ||
        localDate(completion.completedAt, state.home.timezone) <
          windowStart(FAKE_TODAY)
      )
        return json(400, { error: "too_old" });
      if (completion.windowStart !== undefined && date < completion.windowStart)
        return json(400, { error: "before_task" });
      const people =
        state.chores.find((chore) => chore.name === completion.choreName)
          ?.people ?? 1;
      if (chosen !== undefined && chosen.length !== people)
        return json(400, { error: "wrong_resident_count" });

      completion.completedAt = at;
      if (chosen !== undefined) {
        for (const resident of everyone)
          resident.completions = (resident.completions ?? []).filter(
            (row) => row.id !== id,
          );
        state.leftCompletions = (state.leftCompletions ?? []).filter(
          (row) => row.id !== id,
        );
        const [owner, ...partners] = chosen.map(
          (rid) => everyone.find((resident) => resident.id === rid)!,
        );
        completion.with = partners.map(({ id: pid, name }) => ({
          id: pid,
          name,
        }));
        owner!.completions = [...(owner!.completions ?? []), completion];
      }
      return json(200, detailOf(caller, state.home.timezone));
    }),
  );
}

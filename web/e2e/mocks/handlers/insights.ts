import { json, signedIn, type FakeApi } from "../api";

// Mirrors historyPage in backend/internal/insight/handler.go.
const PAGE = 50;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `GET /home/insights`: the caller's weekly insights, dismissed ones included, newest first, in pages of 50 with
 * `{entries, next}`. `before` is the previous page's `next`, a `weekStart`; a malformed one is 400 `invalid_cursor`.
 * Without `state.insights` the list is empty. `state.insightsFailing` answers 500, for the screen's failed state.
 */
export function insightsHandlers(api: FakeApi): void {
  api.on(
    "GET /home/insights",
    signedIn((request, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      if (state.insightsFailing) return json(500, { error: "internal" });
      const before = request.url.searchParams.get("before");
      if (before !== null && !DAY.test(before)) return json(400, { error: "invalid_cursor" });
      const older = [...(state.insights ?? [])].sort((a, b) => b.weekStart.localeCompare(a.weekStart)).filter((entry) => before === null || entry.weekStart < before);
      const entries = older.slice(0, PAGE);
      return json(200, { entries, next: older.length > PAGE ? entries[PAGE - 1]!.weekStart : null });
    }),
  );
}

import { json, type FakeApi } from "../api";
import { choresHandlers } from "./chores";
import { homeHandlers } from "./home";
import { insightsHandlers } from "./insights";
import { onboardingHandlers } from "./onboarding";
import { photosHandlers } from "./photos";
import { rankingHandlers } from "./ranking";
import { residentsHandlers } from "./residents";
import { todayHandlers } from "./today";

/** Everything a signed-in Resident with a Home reads: the Profile, the Home, its Chores and the day. */
export function signedInHandlers(api: FakeApi): void {
  onboardingHandlers(api);
  homeHandlers(api);
  choresHandlers(api);
  todayHandlers(api);
  residentsHandlers(api);
  insightsHandlers(api);
  rankingHandlers(api);
  photosHandlers(api);
  // The join dialog looks the Invite up before offering it. A spec that needs another answer overrides this key.
  api.on("GET /invites/{token}", () => json(200, { valid: true, expiresAt: "2030-01-22T03:00:00Z" }));
}

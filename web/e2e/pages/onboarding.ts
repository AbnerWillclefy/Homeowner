// Pages rule: only "@playwright/test" and other pages/ files are imported here (see launch.ts).
import { expect, type Page } from "@playwright/test";

export type Level = "Low" | "Normal" | "High";
export type PreferenceChoice = "Like" | "Neutral" | "Dislike";
export const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export type Day = (typeof WEEK)[number];

export interface HomeInput {
  /** The Home's name; empty is allowed. */
  name: string;
  /** "HH:MM". */
  allocationTime: string;
}

/** Everything one walk through onboarding enters. */
export interface WalkInput {
  /** Baseline levels, one per day. A week of one level is picked as that level; a mixed week through the days. */
  baseline: Record<Day, Level>;
  /** Demand labels to restrict. */
  restrictions: string[];
  /** Category label and pick; every Category left out stays Neutral and is never sent. */
  preferences: { category: string; choice: PreferenceChoice }[];
  home: HomeInput;
}

/** Where each screen sits in the count: a creator walks 5 screens, a joiner (a Home already existed at launch) 4, with no Home screen. */
export interface Place {
  baseline: number;
  finish: number;
  total: number;
}
export const CREATOR: Place = { baseline: 2, finish: 5, total: 5 };
export const JOINER: Place = { baseline: 1, finish: 4, total: 4 };

export const onboarding = {
  heading: (page: Page, name: string) => page.getByRole("heading", { name, level: 1 }),

  /** The screen shows its question as the page heading and its place in the walk ("Step n of m"; m is 4 for a joiner). */
  async expectOnStep(page: Page, heading: string, step: number, total: number): Promise<void> {
    await expect(onboarding.heading(page, heading)).toBeVisible();
    await expect(page.getByText(`Step ${step} of ${total}`, { exact: true })).toBeVisible();
  },

  /** The foot's primary. On Restrictions it reads "None, continue" until one is checked; use `continueWithNone` there. */
  async next(page: Page): Promise<void> {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  },

  /** The Restrictions button while nothing is checked. */
  async continueWithNone(page: Page): Promise<void> {
    await page.getByRole("button", { name: "None, continue", exact: true }).click();
  },

  /** The top-bar Skip of a skippable screen (Preferences, finish). */
  async skip(page: Page): Promise<void> {
    await page.getByRole("button", { name: "Skip", exact: true }).click();
  },

  /** "Not now" on the finish screen. Never "Enable reminders": that asks the browser for permission. */
  async skipReminders(page: Page): Promise<void> {
    await page.getByRole("button", { name: "Not now", exact: true }).click();
  },

  /** The one tap choice: Low, Normal or High for the whole week. */
  baselineLevels: (page: Page) => page.getByRole("radiogroup", { name: "Baseline", exact: true }),

  /** Picks a level for all seven days and checks the pick holds (one pick is one request). */
  async pickLevel(page: Page, level: Level): Promise<void> {
    const radio = onboarding.baselineLevels(page).getByRole("radio", { name: new RegExp(`^${level}`) });
    // The Choice's radio is visually hidden inside its label; the tap lands on the label.
    await radio.check({ force: true });
    await expect(radio).toBeChecked();
  },

  /** The disclosure that opens the seven days. */
  daysToggle: (page: Page) => page.getByRole("button", { name: "Does it vary by weekday?", exact: true }),

  async openDays(page: Page): Promise<void> {
    // A mixed saved week starts open.
    if ((await onboarding.daysToggle(page).getAttribute("aria-expanded")) !== "true") await onboarding.daysToggle(page).click();
    await expect(onboarding.daysToggle(page)).toHaveAttribute("aria-expanded", "true");
  },

  baselineDay: (page: Page, day: Day) => page.getByRole("radiogroup", { name: day, exact: true }),

  /** Picks one day's level in the opened days and checks the pick holds. */
  async setBaseline(page: Page, day: Day, level: Level): Promise<void> {
    const group = onboarding.baselineDay(page, day);
    const radio = group.getByRole("radio", { name: level, exact: true });
    await radio.click();
    await expect(radio).toBeChecked();
  },

  /** Sets every day through the opened days. */
  async setWholeWeek(page: Page, week: Record<Day, Level>): Promise<void> {
    await onboarding.openDays(page);
    for (const day of WEEK) await onboarding.setBaseline(page, day, week[day]);
  },

  /** The alert that says the Baseline is not complete. Matched by role, not by its wording. */
  incompleteBaselineAlert: (page: Page) => page.getByRole("alert"),

  async toggleRestriction(page: Page, label: string): Promise<void> {
    const box = page.getByRole("checkbox", { name: label, exact: true });
    await box.click();
    await expect(box).toBeChecked();
  },

  /** A Category's chip. Its name carries the state: "Kitchen: neutral", "Kitchen: like", "Kitchen: dislike". */
  chip: (page: Page, category: string, state: string) => page.getByRole("button", { name: `${category}: ${state}`, exact: true }),

  /** Taps a Category's chip from neutral to the pick: once for Like, twice for Dislike. */
  async setPreference(page: Page, category: string, choice: PreferenceChoice): Promise<void> {
    const taps = { Neutral: 0, Like: 1, Dislike: 2 }[choice];
    for (let tap = 0; tap < taps; tap++) await page.getByRole("button", { name: new RegExp(`^${category}: `) }).click();
    await expect(onboarding.chip(page, category, choice.toLowerCase())).toBeVisible();
  },

  allocationTime: (page: Page) => page.getByRole("combobox", { name: "Allocation time", exact: true }),
  /** The picker's option for an "HH:MM", as en-US writes it ("07:30" is "7:30 AM"). */
  async chooseAllocationTime(page: Page, time: string): Promise<void> {
    const [hours, minutes] = time.split(":").map(Number) as [number, number];
    await onboarding.allocationTime(page).click();
    await page.getByRole("option", { name: `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`, exact: true }).click();
  },

  homeName: (page: Page) => page.getByLabel("Home name", { exact: true }),
  createChoice: (page: Page) => page.getByRole("radio", { name: /^Create a Home/ }),
  joinChoice: (page: Page) => page.getByRole("radio", { name: /^I have an Invite/ }),
  /** Taps "I have an Invite" (its radio is visually hidden inside the label). */
  async chooseJoin(page: Page): Promise<void> {
    await onboarding.joinChoice(page).check({ force: true });
  },
  inviteLink: (page: Page) => page.getByLabel("Invite link", { exact: true }),

  /** The first screen with Create a Home chosen (it is the default): the name and the Allocation time, then Continue. */
  async completeHome(page: Page, home: HomeInput): Promise<void> {
    await onboarding.expectOnStep(page, "Where do you live?", 1, 5);
    await expect(onboarding.createChoice(page)).toBeChecked();
    await onboarding.homeName(page).fill(home.name);
    await onboarding.chooseAllocationTime(page, home.allocationTime);
    await onboarding.next(page);
  },

  /** The alert that says Create Home was refused and nothing was saved. */
  createFailedAlert: (page: Page) =>
    page
      .getByRole("alert")
      .filter({ hasText: "Something went wrong and nothing was saved. What you typed is still here; try again in a moment." }),

  startChoiceDialog: (page: Page) => page.getByRole("dialog", { name: "When do you want your Tasks?" }),

  /** The start choice over Today: wait until tomorrow. Never "Get my tasks right away". */
  async dismissStartChoice(page: Page): Promise<void> {
    const dialog = onboarding.startChoiceDialog(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Start tomorrow", exact: true }).click();
    await expect(dialog).toBeHidden();
  },

  /** The finish screen (reminders; install first on iOS in a tab): skipped, and waits for the walk to end (the start choice shows over Today). */
  async completeReminders(page: Page, place: Place = CREATOR): Promise<void> {
    await onboarding.expectOnStep(page, "A reminder in the morning?", place.finish, place.total);
    await onboarding.skipReminders(page);
    await expect(onboarding.startChoiceDialog(page)).toBeVisible();
  },

  async completeBaseline(page: Page, week: Record<Day, Level>, place: Place = CREATOR): Promise<void> {
    await onboarding.expectOnStep(page, "How much can you usually handle?", place.baseline, place.total);
    await onboarding.setWholeWeek(page, week);
    await onboarding.next(page);
    await expect(page).toHaveURL(/\/welcome\/restrictions$/);
  },

  async completeRestrictions(page: Page, labels: string[], place: Place = CREATOR): Promise<void> {
    await onboarding.expectOnStep(page, "Anything you cannot do?", place.baseline + 1, place.total);
    for (const label of labels) await onboarding.toggleRestriction(page, label);
    // With nothing to check the button reads "None, continue" unless the Resident already has a Restriction.
    await page.getByRole("button", { name: labels.length === 0 ? /^(None, continue|Continue)$/ : "Continue", exact: labels.length > 0 }).click();
    await expect(page).toHaveURL(/\/welcome\/preferences$/);
  },

  async completePreferences(page: Page, picks: WalkInput["preferences"], place: Place = CREATOR): Promise<void> {
    await onboarding.expectOnStep(page, "What do you like taking care of?", place.baseline + 2, place.total);
    for (const { category, choice } of picks) await onboarding.setPreference(page, category, choice);
    await onboarding.next(page);
    await expect(page).toHaveURL(/\/welcome\/finish$/);
  },

  /** The steps after the Home, up to the start choice. */
  async walkProfile(page: Page, input: WalkInput, place: Place = CREATOR): Promise<void> {
    await onboarding.completeBaseline(page, input.baseline, place);
    await onboarding.completeRestrictions(page, input.restrictions, place);
    await onboarding.completePreferences(page, input.preferences, place);
    await onboarding.completeReminders(page, place);
  },
};

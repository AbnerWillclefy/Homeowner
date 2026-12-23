import { Card, ProgressBar } from "@homeowner/bedrock";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { formatAllocationTime } from "../../home/logic/allocationTimes";
import type { DayPlan } from "../api/api";
import { dayView, type DayView } from "../logic/dayView";
import { heroCounts } from "../logic/heroCounts";
import { planTimePassed } from "../logic/markDone";

// What the hero says of each kind of day: its figure ("N de M feitas" on a day with Tasks) and its one line.
const FIGURE_KEYS = {
  before: "today.hero.before",
  rest: "today.hero.rest",
  "nothing-proposed": "today.hero.nothing",
  "without-you": "today.hero.nothing",
  rescue: "today.hero.progress",
  refused: "today.hero.free",
  "rescue-refused": "today.hero.free",
  tasks: "today.hero.progress",
  "all-done": "today.hero.progress",
} as const satisfies Record<DayView, MessageKey>;

const LINE_KEYS = {
  before: "today.hero.line.before",
  rest: "today.hero.line.rest",
  "nothing-proposed": "today.hero.line.nothing",
  "without-you": "today.hero.line.withoutYou",
  rescue: "today.hero.line.rescue",
  refused: "today.hero.line.refused",
  "rescue-refused": "today.hero.line.rescueRefused",
  tasks: "today.hero.line.plan",
  "all-done": "today.hero.counted",
} as const satisfies Record<DayView, MessageKey>;

/**
 * The card under Today's header, once the Day Plan has answered. It asks nothing of the Resident: "N de M feitas"
 * and the progress bar on a day with Tasks, or what the day is when it has none (a rest day, everything refused, nothing proposed,
 * a plan made without you, the plan not made yet, or on its way once its time has passed in the Home), and one line under it. A rescue day says it is one Task only. When everything of yours
 * is done, the line says the points already count instead of repeating the plan. A Day Plan that
 * could not be read, or that the checker refused with no Tasks, shows no card: the plan section says so, with Retry.
 */
export function TodayHero({ plan }: { plan: DayPlan | null }) {
  const { t, locale } = useI18n();
  const { home } = useShell();
  if (!plan) return null;

  const view = dayView(plan);
  const { done, total } = heroCounts(plan);
  const time = formatAllocationTime(plan.allocationTime, locale);
  const counted = view === "tasks" || view === "rescue" || view === "all-done";
  // A refused plan says so in the section below; the hero must not call it a rest or empty day.
  if (plan.rejected && !counted) return null;
  const soon = view === "before" && home.state.kind === "ready" && planTimePassed(home.state.home.timezone, plan.allocationTime);
  const figure = t(soon ? "today.hero.soon" : FIGURE_KEYS[view], { count: total, done, total, time });

  return (
    <section aria-label={t("today.hero.label")} className="mt-0">
      <Card variant="hero" className="gap-4 p-4">
        <div className="flex min-w-0 flex-col">
          <span className="card-label">{t("today.hero.label")}</span>
          <span className="value-lg">{figure}</span>
        </div>
        {counted && (
          // Bedrock's bar is drawn for a surface (brand on sunken); on the hero's green the fill is the hero's line colour on a dark wash.
          <div className="[--brand:var(--hero-line)] [--surface-sunken:rgb(0_0_0/0.24)]">
            <ProgressBar value={done} max={total} tone="brand" label={t("today.hero.label")} valueText={figure} />
          </div>
        )}
        <span className="body text-text-muted">
          {t(soon ? "today.hero.line.soon" : LINE_KEYS[view], { time })}
        </span>
      </Card>
    </section>
  );
}

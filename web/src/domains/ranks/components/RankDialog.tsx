import { ProgressBar } from "@homeowner/bedrock";
import { TierEmblem } from "@homeowner/bedrock/home";
import { Check, Heart, Pause, Sparkles, Shield, type LucideIcon } from "lucide-react";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { TIERS, type Rank } from "../api/api";
import { formatDay } from "../logic/rankText";
import { progressPct, rankStateOf, type RankState } from "../logic/rankState";
import { TIER_KEY } from "../logic/tierKey";

const RULES = [
  { key: "rank.rule.earn", icon: Check, tile: "bg-brand-soft text-brand" },
  { key: "rank.rule.rescue", icon: Sparkles, tile: "bg-surface-hover text-text-muted" },
  { key: "rank.rule.pause", icon: Pause, tile: "bg-surface-hover text-text-muted" },
  { key: "rank.rule.refuse", icon: Heart, tile: "bg-surface-hover text-text-muted" },
] as const satisfies readonly { key: MessageKey; icon: LucideIcon; tile: string }[];

const NOTES = {
  climbing: { key: "rank.note.climbing", icon: Sparkles },
  protected: { key: "rank.note.protected", icon: Shield },
  start: { key: "rank.note.start", icon: Sparkles },
  max: { key: "rank.note.max", icon: Sparkles },
} as const satisfies Record<RankState, { key: MessageKey; icon: LucideIcon }>;

/**
 * The body of the tier Sheet: the emblem, the tier's name and the Resident's own points, the way to the next tier
 * (a bar and a line, none at the top tier), one note for the state, the five tiers with the current one marked, and
 * the rules in plain words. Calm whatever the points did: the read has no history, so it can only say where the
 * Resident is, and no line here speaks of a loss. Presentational, so it renders to static markup in tests.
 */
export function RankDialog({ rank }: { rank: Rank }) {
  const { t, locale } = useI18n();
  const state = rankStateOf(rank);
  const pct = progressPct(rank);
  const next = rank.nextTier === null ? null : t(TIER_KEY[rank.nextTier]);
  const note = NOTES[state];
  const NoteIcon = note.icon;
  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex items-center gap-4">
        <TierEmblem tier={rank.tier} size={56} label={t("rank.emblem", { tier: t(TIER_KEY[rank.tier]) })} />
        <div className="flex min-w-0 flex-col">
          <span className="value-lg">{t(TIER_KEY[rank.tier])}</span>
          <span className="body text-text-muted">{rank.points === 0 ? t("rank.sheet.points.none") : t("rank.sheet.points", { count: rank.points })}</span>
        </div>
      </div>
      {next !== null && pct !== null && (
        <div className="flex flex-col gap-2">
          <ProgressBar value={pct} max={100} tone="brand" label={t("rank.sheet.progress", { tier: next })} valueText={`${pct}%`} />
          <span className="caption text-text-muted">
            {state === "start" ? t("rank.sheet.toNext.start") : t("rank.sheet.toNext", { count: rank.toNextTier!, tier: next })}
          </span>
        </div>
      )}
      <p className="body m-0 flex items-start gap-2 text-text-muted">
        <NoteIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>{t(note.key, { date: rank.protectedUntil === null ? "" : formatDay(rank.protectedUntil, locale, "short") })}</span>
      </p>
      <ul aria-label={t("rank.ladder.label")} className="m-0 flex list-none justify-between p-0">
        {TIERS.map((tier) => (
          <li
            key={tier}
            aria-current={tier === rank.tier ? "true" : undefined}
            className={`caption flex w-16 flex-col items-center gap-1 ${tier === rank.tier ? "font-semibold text-text" : "text-text-muted"}`}
          >
            <TierEmblem tier={tier} size={24} decorative className={tier === rank.tier ? "" : "opacity-40"} />
            {t(TIER_KEY[tier])}
          </li>
        ))}
      </ul>
      <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
        {RULES.map(({ key, icon: Icon, tile }) => (
          <li key={key} className="body m-0 flex items-center gap-4 py-2">
            <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-md ${tile}`}>
              <Icon className="size-4" />
            </span>
            {t(key)}
          </li>
        ))}
      </ul>
    </div>
  );
}

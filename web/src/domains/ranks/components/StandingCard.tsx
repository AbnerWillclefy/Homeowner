import { Card, ProgressBar } from "@homeowner/bedrock";
import { TierEmblem } from "@homeowner/bedrock/home";
import { useI18n } from "../../../shared/i18n";
import type { Rank, RankingRow } from "../api/api";
import { positionText } from "../logic/rankingText";
import { progressPct } from "../logic/rankState";
import { TIER_KEY } from "../logic/tierKey";

/**
 * The Resident's own place at the top of the ranking: the position, the tier, and the way to the next tier with the
 * points. The way up comes from the Resident's own rank (the ranking row has no next tier), so it waits for that read
 * and the card still shows without it.
 */
export function StandingCard({ me, rank }: { me: RankingRow; rank: Rank | null }) {
  const { t, locale } = useI18n();
  const pct = rank ? progressPct(rank) : null;
  const next = rank?.nextTier ? t(TIER_KEY[rank.nextTier]) : null;
  const points = t("rank.sheet.points", { count: me.points });
  return (
    <section aria-label={t("ranking.standing.label")} className="mt-0">
      <Card variant="hero" className="gap-4 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col">
            <span className="card-label">{t("ranking.standing.label")}</span>
            <span className="value-lg">{positionText(locale, me.position)}</span>
          </div>
          <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[rgb(0_0_0/0.24)] px-2 body-strong text-on-hero">
            <TierEmblem tier={me.tier} size={16} decorative />
            {t(TIER_KEY[me.tier])}
          </span>
        </div>
        {next !== null && pct !== null && (
          // Bedrock's bar is drawn for a surface; on the hero's green the fill is the hero's line colour on a dark wash (as Today's hero).
          <div className="[--brand:var(--hero-line)] [--surface-sunken:rgb(0_0_0/0.24)]">
            <ProgressBar value={pct} max={100} tone="brand" label={t("ranking.standing.progress", { tier: next })} valueText={`${pct}%`} />
          </div>
        )}
        <span className="body text-text-muted">
          {next !== null && rank?.toNextTier != null ? `${points} · ${t("ranking.standing.next", { count: rank.toNextTier, tier: next })}` : rank && rank.nextTier === null ? `${points} · ${t("rank.chip.sub.max")}` : points}
        </span>
      </Card>
    </section>
  );
}

import { Badge, Row } from "@homeowner/bedrock";
import { TierEmblem } from "@homeowner/bedrock/home";
import { useI18n } from "../../../shared/i18n";
import type { RankingRow } from "../api/api";
import { formatCount, positionText } from "../logic/rankingText";
import { TIER_KEY } from "../logic/tierKey";

/** The own row sits on a brand wash with a bar at its start, so it reads without colour too: it also says "Você". */
const YOU = "bg-brand-soft shadow-[inset_0.25rem_0_0_var(--brand)]";

/**
 * One row of the global ranking: the position, the nickname, the tier and the points, and "Você" on the Resident's
 * own row. It takes the parsed row and reads only these five fields, so nothing else a body carried can be drawn. The
 * first three places are a little taller and larger. The row says the same in one sentence to a screen reader.
 */
export function RankingRowItem({ row }: { row: RankingRow }) {
  const { t, locale } = useI18n();
  const tier = t(TIER_KEY[row.tier]);
  const points = t("rank.sheet.points", { count: row.points });
  const top = row.position <= 3;
  return (
    <Row
      data-top={top || undefined}
      aria-label={t(row.you ? "ranking.row.label.you" : "ranking.row.label", { position: positionText(locale, row.position), nickname: row.nickname, tier, points })}
      className={`${top ? "min-h-20 [&_.body-strong]:text-base/6" : ""} ${row.you ? YOU : ""}`}
      leading={<span className={`min-w-8 text-center font-semibold tabular-nums ${top ? "text-2xl/8 text-text" : "text-base/6 text-text-muted"}`}>{formatCount(locale, row.position)}</span>}
      title={row.nickname}
      caption={
        <span className="inline-flex items-center gap-1 align-middle">
          <TierEmblem tier={row.tier} size={16} decorative />
          {tier}
          {row.you && <Badge tone="neutral" className="ms-1 h-5">{t("ranking.you")}</Badge>}
        </span>
      }
      trailing={<span className="text-sm/5 font-semibold tabular-nums text-text-muted">{formatCount(locale, row.points)}</span>}
    />
  );
}

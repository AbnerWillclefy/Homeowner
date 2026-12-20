import { List, SectionHeading } from "@homeowner/bedrock";
import { useI18n } from "../../../shared/i18n";
import type { Ranking } from "../api/api";
import { RankingRowItem } from "./RankingRowItem";

/**
 * The top rows, with the Resident's own highlighted in place, or shown apart after a gap when it is outside the top 50.
 * Positions are drawn as given, so tied Residents share one. With nobody else in the list it says so.
 */
export function RankingList({ ranking }: { ranking: Ranking }) {
  const { t } = useI18n();
  const { rows, me } = ranking;
  const alone = rows.length === 1 && rows[0]!.you;
  const apart = me !== null && !rows.some((row) => row.you);
  if (rows.length === 0 && me === null) return <p className="caption m-0 text-text-muted">{t("ranking.alone")}</p>;
  return (
    <div className="flex flex-col gap-2">
      <SectionHeading variant="label" title={t(alone ? "ranking.list.alone" : "ranking.list.top")} />
      <List aria-label={t("ranking.list.label")}>
        {rows.map((row, index) => (
          // Ties share a position, so the index is what tells two rows apart.
          <RankingRowItem key={index} row={row} />
        ))}
        {apart && (
          <>
            <li aria-hidden="true" className="m-0 px-4 py-2 text-center text-xs/4 text-text-muted">···</li>
            <RankingRowItem row={me} />
          </>
        )}
      </List>
      {alone && <p className="caption m-0 text-text-muted">{t("ranking.alone")}</p>}
    </div>
  );
}

import { Row } from "@homeowner/bedrock";
import { ChevronRight, Sparkles } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { useShell } from "../../../app/components/ShellContext";
import { ME_RANKING_ROW_ID } from "../../../app/logic/meRows";
import { RANKING_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { rankingQuery } from "../api/queries";
import { positionText } from "../logic/rankingText";
import { TIER_KEY } from "../logic/tierKey";

/**
 * Me's Ranking row: it opens the ranking, and Back returns focus here (`ME_RANKING_ROW_ID`). A Resident who joined
 * (`GET /me` has a nickname) sees their points and place, one who did not is invited to pick a nickname. The place
 * comes from the ranking read, which only a joined Resident needs here: until it arrives the row shows the points
 * alone, and with no points known yet it shows no second line, never a made-up number.
 */
export function RankingEntryRow() {
  const { t, locale } = useI18n();
  const { me, rank } = useShell();
  const joined = me.state.kind === "ready" && me.state.me.nickname !== null;
  const { data } = useQuery({ ...rankingQuery, enabled: joined });
  const points = data?.me?.points ?? rank.rank?.points;
  const place = data?.me?.position;
  const tier = data?.me?.tier ?? rank.rank?.tier;
  const detail = me.state.kind !== "ready"
    ? undefined
    : !joined
      ? t("me.ranking.join")
      : points === undefined
      ? undefined
      : place === undefined
        ? t("rank.sheet.points", { count: points })
        : t("me.ranking.caption", { points: t("rank.sheet.points", { count: points }), position: positionText(locale, place) });
  // The artboard leads with the tier ("Ouro · 3.120 pontos · 312º lugar"); the invitation has none.
  const caption = joined && detail !== undefined && tier !== undefined ? `${t(TIER_KEY[tier])} · ${detail}` : detail;
  return (
    <Row
      asChild
      className="my-0"
      leading={<RowTile icon={Sparkles} tone="brand" />}
      title={t("me.ranking.title")}
      caption={caption}
      trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
    >
      <Link id={ME_RANKING_ROW_ID} to={RANKING_PATH} />
    </Row>
  );
}

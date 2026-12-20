import type { Rank } from "../api/api";
import { useRankUp } from "../hooks/useRankUp";
import { RankUpMoment } from "./RankUpMoment";

/** Mounted in the Shell after Today's first render: the rank-up moment when there is one, nothing otherwise, so it never moves Today's content. */
export function RankUpHost({ rank, onToday }: { rank: Rank | null; onToday: boolean }) {
  const { moment, close } = useRankUp(rank, onToday);
  return moment === null ? null : <RankUpMoment tier={moment.tier} from={moment.from} skipped={moment.skipped} onClose={close} />;
}

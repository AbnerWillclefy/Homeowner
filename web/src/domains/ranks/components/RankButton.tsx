import { Button, Sheet } from "@homeowner/bedrock";
import { TierChip } from "@homeowner/bedrock/home";
import { useState } from "react";
import { useI18n } from "../../../shared/i18n";
import { useDayPlan } from "../../dayplan/hooks/useDayPlan";
import { dayView } from "../../dayplan/logic/dayView";
import { SkeletonPill } from "../../../shared/ui/Skeleton";
import { useDelayedFlag } from "../../../shared/ui/useDelayedFlag";
import type { Rank } from "../api/api";
import { chipText } from "../logic/rankText";
import { RankDialog } from "./RankDialog";

// The Sheet's body, mounted while it is open: the day comes from Today's plan, a held Done included.
function TierSheetBody({ rank }: { rank: Rank }) {
  const { state } = useDayPlan();
  return <RankDialog rank={rank} day={state.kind === "ready" ? dayView(state.plan) : null} />;
}

/**
 * The Resident's Tier as Bedrock's `TierChip` in Today's header. Tapping it opens the tier
 * Sheet. It holds a box of the chip's size (8.5rem wide) from the first frame, a pulsing pill after 300ms during the
 * first load, so the header does not reflow when the rank arrives; when the rank could not be read the box stays
 * empty. The open state is local: a refetch while the Sheet is open updates it in place and never closes it.
 */
export function RankButton({ rank, loading }: { rank: Rank | null; loading: boolean }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  // The header sits above every page's `PageLoading`, so the wait is not announced here; the pill goes away on any answer.
  const showSkeleton = useDelayedFlag(loading);
  if (loading) return <div aria-hidden="true" className="w-full">{showSkeleton && <SkeletonPill className="h-10 w-full" />}</div>;
  if (!rank) return null;
  const text = chipText(t, locale, rank);

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={t("rank.sheet.title")}
      closeLabel={t("rank.close")}
      trigger={<TierChip tier={rank.tier} name={text.name} sub={text.sub} shielded={text.state === "protected"} label={text.label} />}
      footer={
        <Button variant="secondary" size="lg" onClick={() => setOpen(false)}>
          {t("rank.close")}
        </Button>
      }
    >
      <TierSheetBody rank={rank} />
    </Sheet>
  );
}

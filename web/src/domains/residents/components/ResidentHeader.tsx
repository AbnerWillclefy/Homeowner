import { Card } from "@homeowner/bedrock";
import { TierEmblem } from "@homeowner/bedrock/home";
import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "../../../shared/i18n";
import { PageFetchingSlot } from "../../../shared/ui/PageLoading";
import type { ResidentDetail } from "../api/api";
import { formatSince } from "../logic/formatSince";
import { Avatar } from "./Avatar";
import { HEADER_ROW, NAME_HEIGHT } from "./pageLayout";
import { TIER_KEY } from "../../ranks/logic/tierKey";

/** One half of the stats card: a big number over its label. */
function Stat({ label, children, divided }: { label: string; children: ReactNode; divided?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col p-4 ${divided ? "border-s border-border-strong" : ""}`}>
      <span className="page-title m-0 flex items-center gap-2 tabular-nums">{children}</span>
      <span className="caption text-text-muted">{label}</span>
    </div>
  );
}

/**
 * Who this is and two plain numbers in one card: their Tier (the name, never Points) and how many Tasks they completed in the last 7
 * days. The name is the page's h1, where focus lands, with how long they have lived here under it. Zeros read in the
 * same voice as any other number, and nothing here compares one Resident with another.
 */
export function ResidentHeader({ resident }: { resident: ResidentDetail }) {
  const { t, locale } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  // The Shell moves focus to the new page when the address changes, but the name is not there yet: it lands on the
  // content container. Once the name appears, take focus from that container (or from nothing, after a Retry),
  // never from something the person has focused since.
  useEffect(() => {
    const active = document.activeElement;
    if (active === null || active === document.body || active.getAttribute("role") === "group") heading.current?.focus();
  }, []);
  return (
    <>
      <div className={HEADER_ROW}>
        <Avatar size="lg" resident={resident} tier={resident.tier} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 ref={heading} tabIndex={-1} className={`page-title my-0 [overflow-wrap:anywhere] ${NAME_HEIGHT}`}>
            {resident.name}
          </h1>
          <span className="body text-text-muted">{t("resident.since", { month: formatSince(resident.joinedAt, resident.date, locale) })}</span>
        </div>
        <PageFetchingSlot />
      </div>
      <Card variant="compact" className="flex-row gap-0 p-0">
        {resident.tier && (
          <Stat label={t("resident.tier")}>
            <TierEmblem tier={resident.tier} size={24} decorative />
            {t(TIER_KEY[resident.tier])}
          </Stat>
        )}
        <Stat divided={resident.tier !== null} label={t("resident.done7", { count: resident.doneLast7Days })}>
          {resident.doneLast7Days}
        </Stat>
      </Card>
    </>
  );
}

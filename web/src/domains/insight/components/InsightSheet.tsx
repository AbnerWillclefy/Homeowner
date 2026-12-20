import { SectionHeading, Sheet } from "@homeowner/bedrock";
import { Sparkles } from "lucide-react";
import type { RefObject } from "react";
import { useI18n } from "../../../shared/i18n";
import type { InsightEntry } from "../api/api";
import { weekRange } from "../logic/weeks";

/**
 * One week read in full, as plain text in the device language: the summary, then the recommendation under "Uma ideia".
 * Nothing is truncated, and there is no dismiss: that is Today's card. Focus returns to the row that opened it.
 */
export function InsightSheet({
  entry,
  open,
  onOpenChange,
  returnFocusRef,
}: {
  entry: InsightEntry;
  open: boolean;
  onOpenChange(open: boolean): void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const { t, locale } = useI18n();
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      returnFocusRef={returnFocusRef}
      eyebrow={
        <>
          <Sparkles className="size-3" aria-hidden="true" />
          {t("insight.week")}
        </>
      }
      title={weekRange(t, locale, entry.weekStart, entry.weekEnd)}
      closeLabel={t("insight.close")}
    >
      <div className="flex flex-col gap-4 pb-2">
        <p className="my-0 whitespace-pre-line text-base/6 text-text">{entry.summary[locale]}</p>
        <div className="flex flex-col gap-2 rounded-md bg-brand-soft p-4">
          <div className="[--text-muted:var(--text)]">
            <SectionHeading variant="label" as="h3" title={t("insight.idea")} />
          </div>
          <p className="my-0 whitespace-pre-line text-base/6 text-text">{entry.recommendation[locale]}</p>
        </div>
      </div>
    </Sheet>
  );
}

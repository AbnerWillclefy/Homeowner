import { Card } from "@homeowner/bedrock";
import { TriangleAlert, Sparkles } from "lucide-react";
import { useI18n } from "../../../shared/i18n";
import { useOnline } from "../../../shared/useOnline";
import type { Insight } from "../api/api";
import { useDismissInsight } from "../hooks/useDismissInsight";
import { formatWeek } from "../logic/weekLabel";

/**
 * The week's insight on Today, as the TodayInsight artboard draws it: the week as the card's title, the summary, and
 * the one recommendation in a soft panel. The text is the model's and is rendered as plain text. The only control is
 * the 48px dismiss in the corner; offline it is disabled, and a failed dismiss keeps the card and says so. The
 * recommendation is advice, so the card has no buttons or links for it. `onDismissed` runs once the insight is gone
 * (Today moves focus then).
 */
export function InsightCard({ insight, onDismissed }: { insight: Insight; onDismissed: () => void }) {
  const { t, locale } = useI18n();
  const online = useOnline();
  const { dismiss, dismissing, failed } = useDismissInsight(insight.weekStart, onDismissed);
  const week = formatWeek(insight.weekStart, insight.weekEnd, locale, "short");
  const dismissLabel = t("insight.dismiss", { week: formatWeek(insight.weekStart, insight.weekEnd, locale, "long") });

  return (
    <Card
      variant="compact"
      aria-labelledby="insight-heading"
      aria-busy={dismissing}
      className={dismissing ? "opacity-60" : undefined}
      onDismiss={dismiss}
      dismissLabel={online ? dismissLabel : t("insight.dismissOffline", { label: dismissLabel })}
      dismissDisabled={!online}
      dismissingLabel={dismissing ? t("insight.dismissing") : undefined}
    >
      <div className="flex min-h-12 min-w-0 flex-col pe-16">
        {/* the card is dimmed while dismissing, which would drop the muted label under 4.5:1 */}
        <span className={`label flex items-center gap-1 ${dismissing ? "text-text" : "text-text-muted"}`}>
          <Sparkles aria-hidden className="size-4" />
          {t("insight.label")}
        </span>
        <h2 id="insight-heading" className="section-title m-0 font-semibold text-text">
          {week}
        </h2>
      </div>
      <p className="m-0 text-base text-text">{insight.summary[locale]}</p>
      <div className="flex flex-col gap-2 rounded-md bg-brand-soft p-4">
        <span className="label text-text">{t("insight.idea")}</span>
        <p className="m-0 text-base text-text">{insight.recommendation[locale]}</p>
      </div>
      {failed && (
        <span role="alert" className="body flex items-center gap-2 text-text">
          <TriangleAlert aria-hidden className="size-4 text-danger" />
          {t("insight.failed")}
        </span>
      )}
      {!online && <span className="caption text-text-muted">{t("insight.offlineHint")}</span>}
    </Card>
  );
}

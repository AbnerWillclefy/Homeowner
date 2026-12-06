import { Badge } from "@homeowner/bedrock";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { formatChange } from "../logic/change";

/** The change against the previous month. Spending less reads positive (unless `praise` is false: the desktop rows draw it neutral), more is a warning, no change is neutral. */
export function ChangeBadge({ percent, praise = true }: { percent: number; praise?: boolean }) {
  const { t, locale } = useI18n();
  return <Badge tone={percent > 0 ? "warning" : percent < 0 && praise ? "positive" : "neutral"}>{t("categories.change.vs", { percent: formatChange(percent, locale) })}</Badge>;
}

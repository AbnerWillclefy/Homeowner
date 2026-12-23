import { ChoreIcon } from "@homeowner/bedrock/home";
import { Row } from "@homeowner/bedrock";
import type { ReactNode } from "react";
import { useI18n } from "../../../shared/i18n";
import { choreCategory } from "../../chores/logic/choreCategory";
import { formatTime } from "../../dayplan/logic/format";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import type { ResidentCompletion } from "../api/api";

/**
 * One Completion as a Row of a Bedrock `List`: the Category icon, the Chore, then "Category · time" and
 * " · with <name>" for a two-person Completion. The time is in the Home's zone, never the device's. `action`
 * sits at the end of the row; no screen passes one today.
 */
export function CompletionRow({ completion, timeZone, action }: { completion: ResidentCompletion; timeZone: string; action?: ReactNode }) {
  const { t, locale } = useI18n();
  const category = choreCategory(completion.category);
  const name = labelText(t, categoryLabel(category.id));
  const time = formatTime(completion.completedAt, locale, timeZone);
  const partners = completion.with.map((partner) => partner.name).join(", ");
  return (
    <Row
      leading={<ChoreIcon category={category} size="lg" />}
      title={completion.choreName}
      caption={completion.with.length > 0 ? t("resident.completion.metaWith", { category: name, time, name: partners }) : t("resident.completion.meta", { category: name, time })}
      trailing={action}
    />
  );
}

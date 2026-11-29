import { List, SectionHeading } from "@homeowner/bedrock";
import type { ReactNode } from "react";
import { useI18n } from "../../../shared/i18n";
import type { ResidentCompletion, ResidentDay } from "../api/api";
import { dayHeading, dayHeadingText } from "../logic/dayHeading";
import { CompletionRow } from "./CompletionRow";

/**
 * A Resident's Completions by day, newest day first: each day a label heading over a `List` of rows. Only Me
 * passes `action`, a control for the caller's own Completions. `today` is the Home's date the headings count from;
 * times show in `timeZone`. The Resident page and Minhas conclusões both use it, each with its own empty text;
 * `headingLevel` is the level under the screen's own headings.
 */
export function CompletionDays({
  days,
  today,
  timeZone,
  empty,
  headingLevel,
  action,
}: {
  days: ResidentDay[];
  today: string;
  timeZone: string;
  empty: ReactNode;
  headingLevel: "h2" | "h3";
  action?: (completion: ResidentCompletion) => ReactNode;
}) {
  const { t, locale } = useI18n();
  const words = { today: t("resident.day.today"), yesterday: t("resident.day.yesterday") };
  if (days.length === 0) return <>{empty}</>;
  return (
    <>
      {days.map((day) => (
        <div key={day.date} className="flex flex-col gap-2">
          <SectionHeading variant="label" as={headingLevel} title={dayHeadingText(dayHeading(day.date, today), locale, words)} />
          <List>
            {day.completions.map((completion) => (
              <CompletionRow key={completion.id} completion={completion} timeZone={timeZone} action={action?.(completion)} />
            ))}
          </List>
        </div>
      ))}
    </>
  );
}

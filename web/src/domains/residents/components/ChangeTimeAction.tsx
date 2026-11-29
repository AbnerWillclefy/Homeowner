import { Button } from "@homeowner/bedrock";
import { Clock } from "lucide-react";
import { useI18n } from "../../../shared/i18n";
import { ChangeTimeSheet, type MovableCompletion } from "./ChangeTimeSheet";

/**
 * The clock button at the end of a Completion's row, and the Sheet it opens. Icon only; the accessible name adds the
 * Chore so a list of them is told apart. Only the caller's own Completions get one, so the caller decides whether to render it.
 */
export function ChangeTimeAction({
  completion,
  today,
  timeZone,
  onMoved,
}: {
  completion: MovableCompletion;
  today: string;
  timeZone: string;
  onMoved?(): void;
}) {
  const { t } = useI18n();
  return (
    <ChangeTimeSheet
      completion={completion}
      today={today}
      timeZone={timeZone}
      onMoved={onMoved}
      trigger={
        // The round filled button the Sheet's own close button is drawn as.
        <Button variant="secondary" size="sm" icon={Clock} className="size-control-sm! rounded-full border-transparent bg-surface-hover px-0">
          <span className="sr-only">{t("completion.changeTime.for", { chore: completion.choreName })}</span>
        </Button>
      }
    />
  );
}

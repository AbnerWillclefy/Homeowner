import { Button as RoundButton } from "@homeowner/bedrock";
import { Clock } from "lucide-react";
import { useI18n } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { ChangeTimeSheet, type MovableCompletion } from "./ChangeTimeSheet";

/**
 * The "Change time" button for a Completion and the Sheet it opens. The accessible name adds the Chore so a list of
 * them is told apart. Only the caller's own Completions get one, so the caller decides whether to render it.
 * `compact` is the clock icon alone, at the end of a Row (Minhas conclusões); without it, a labelled button on its
 * own row at the bottom of Today's Done card.
 */
export function ChangeTimeAction({
  completion,
  today,
  timeZone,
  onMoved,
  compact = false,
}: {
  completion: MovableCompletion;
  today: string;
  timeZone: string;
  onMoved?(): void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const name = t("completion.changeTime.for", { chore: completion.choreName });
  return (
    <ChangeTimeSheet
      completion={completion}
      today={today}
      timeZone={timeZone}
      onMoved={onMoved}
      trigger={
        compact ? (
          // The round filled button the Sheet's own close button is drawn as.
          <RoundButton variant="secondary" size="sm" icon={Clock} className="size-control-sm! rounded-full border-transparent bg-surface-hover px-0">
            <span className="sr-only">{name}</span>
          </RoundButton>
        ) : (
          <Button variant="secondary" className="self-start" aria-label={name}>
            {t("completion.changeTime")}
          </Button>
        )
      }
    />
  );
}

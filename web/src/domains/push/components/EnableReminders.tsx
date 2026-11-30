import { Bell } from "lucide-react";
import { Button } from "@homeowner/bedrock";
import { useI18n } from "../../../shared/i18n";
import { problemText } from "../logic/problemText";
import type { RemindersState } from "../hooks/usePush";

/**
 * The Enable reminders button (the foot's full-width primary) and, when turning them on failed, why. Permission is
 * asked only when this button is tapped, never on mount (ADR 0005). Shown while reminders are not on. `disabled` holds
 * it where a tap could not ask for permission (iOS in a browser tab); `describedBy` names the text that says why.
 */
export function EnableReminders({
  reminders,
  onEnable,
  disabled = false,
  describedBy,
}: {
  reminders: RemindersState;
  onEnable(): void;
  disabled?: boolean;
  describedBy?: string;
}) {
  const { t } = useI18n();
  const problem =
    reminders.kind === "problem" ? problemText(reminders.problem) : null;
  return (
    <>
      <Button size="lg" icon={Bell} className="w-full" onClick={onEnable} loading={reminders.kind === "working"} disabled={disabled} aria-describedby={describedBy}>
        {t("reminders.enable")}
      </Button>
      {problem && <p role="alert" className="my-0 text-danger">{t(problem.key, problem.params)}</p>}
    </>
  );
}

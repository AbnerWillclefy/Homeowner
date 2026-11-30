import { Card } from "@homeowner/bedrock";
import { Download } from "lucide-react";
import { useI18n } from "../../../shared/i18n";
import { InstallSteps } from "./InstallSteps";

/** The iPhone install steps in a card, with the note that says why: reminders need the installed app. `noteId` lets the disabled Enable button point at the note. */
export function InstallCard({ noteId }: { noteId: string }) {
  const { t } = useI18n();
  return (
    <Card variant="compact">
      <span className="label flex items-center gap-2">
        <Download aria-hidden="true" size={16} />
        {t("onboarding.reminders.installTitle")}
      </span>
      <InstallSteps showHeading={false} />
      <span id={noteId} className="caption text-text-muted">
        {t("onboarding.reminders.installNote")}
      </span>
    </Card>
  );
}

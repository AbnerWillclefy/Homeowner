import { Bell } from "lucide-react";
import { useSession } from "../../../app/components/SessionProvider";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { SheetRow } from "../../../shared/ui/SheetRow";
import { formatAllocationTime } from "../../home/logic/allocationTimes";
import { remindersCaption } from "../logic/remindersCaption";
import { EnableReminders } from "./EnableReminders";
import { InstallSteps } from "./InstallSteps";

/**
 * Me's Lembretes row. It reads the session's one push hook, never `usePush()` again, so the launch re-subscribe runs
 * once. Its Sheet holds the middle of the onboarding reminders screen without its frame: the install steps, or the
 * Enable button, or the "on" line. Only enabling exists; turning reminders off is not offered.
 */
export function RemindersRow() {
  const { t, locale } = useI18n();
  const { push } = useSession();
  const { home } = useShell();
  const { availability, reminders } = push;
  // The reminder arrives when the plan is made, so the hour is the Home's Allocation time.
  const time = home.state.kind === "ready" ? formatAllocationTime(home.state.home.allocationTime, locale) : null;
  const caption = remindersCaption(availability, reminders, time);

  return (
    <SheetRow icon={<RowTile icon={Bell} />} title={t("me.reminders.title")} caption={t(caption.key, caption.params)} subtitle={t("onboarding.reminders.intro")}>
      <div className="flex flex-col gap-4 pb-4">
        {availability.kind === "unsupported" && <p className="my-0">{t("onboarding.reminders.unsupported")}</p>}
        {availability.kind === "needs-install" && (
          <>
            <InstallSteps showHeading={false} />
            <p className="my-0">{t("onboarding.reminders.needsInstall")}</p>
          </>
        )}
        {availability.kind === "available" &&
          (reminders.kind === "on" ? <p role="status" className="my-0">{t("reminders.on")}</p> : <EnableReminders reminders={reminders} onEnable={push.enable} />)}
      </div>
    </SheetRow>
  );
}

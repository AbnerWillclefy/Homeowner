import { Button } from "@homeowner/bedrock";
import { Bell, BellOff } from "lucide-react";
import { useSession } from "../../../app/components/SessionProvider";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n } from "../../../shared/i18n";
import { useOnline } from "../../../shared/useOnline";
import { RowTile } from "../../../shared/ui/RowTile";
import { SheetRow } from "../../../shared/ui/SheetRow";
import { formatAllocationTime } from "../../home/logic/allocationTimes";
import { remindersCaption } from "../logic/remindersCaption";
import { EnableReminders } from "./EnableReminders";
import { InstallSteps } from "./InstallSteps";

/**
 * Me's Lembretes row. It reads the session's one push hook, never `usePush()` again, so the launch re-subscribe runs
 * once. Its Sheet holds the middle of the onboarding reminders screen without its frame: the install steps, why
 * notifications are blocked, the Enable button, or the "on" line with the button that turns reminders off.
 */
export function RemindersRow() {
  const { t, locale } = useI18n();
  const { push } = useSession();
  const { home } = useShell();
  const { availability, blocked, reminders } = push;
  const online = useOnline();
  // The reminder arrives when the plan is made, so the hour is the Home's Allocation time.
  const time = home.state.kind === "ready" ? formatAllocationTime(home.state.home.allocationTime, locale) : null;
  const caption = remindersCaption(availability, reminders, time, blocked);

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
          (blocked ? (
            <p role="status" className="my-0">{t("reminders.problem.denied")}</p>
          ) : reminders.kind === "on" ? (
            <>
              <p role="status" className="my-0">{t("reminders.on")}</p>
              <Button variant="secondary" size="lg" icon={BellOff} className="w-full" onClick={push.disable} loading={push.disabling} disabled={!online}>
                {t("reminders.disable")}
              </Button>
              {reminders.turnOffError && (
                <p role="alert" className="my-0 text-danger">{t("reminders.problem.turnOff", { name: reminders.turnOffError })}</p>
              )}
            </>
          ) : (
            <EnableReminders reminders={reminders} onEnable={push.enable} />
          ))}
      </div>
    </SheetRow>
  );
}

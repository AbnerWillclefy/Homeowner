import { Dialog, List, Row } from "@homeowner/bedrock";
import { ChevronRight, LogOut } from "lucide-react";
import { useRef } from "react";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { useLeaveHome } from "../hooks/useLeaveHome";
import { LEAVE_FAILURE_KEY } from "../logic/failureMessages";
import { leaveWording } from "../logic/leaveWording";

interface Props {
  /** The Home on screen, the one being left. */
  homeId: string;
  /** The Resident is out of the Home: the screen falls back to the create form. */
  onLeft(): void;
  /** The Home on screen is no longer the caller's: read the real one. */
  onMoved(): void;
  /** The other Residents, or null while the list is not known: it decides whether the Dialog names who can invite them back. */
  housemates: readonly { name: string }[] | null;
}

/**
 * The "Leave this Home" Row, which asks first, in a Bedrock `Dialog`: an icon tile, what comes back and what stays, then
 * full width "Sair do lar" over "Cancelar". It says what is removed and what stays, because leaving cannot be undone,
 * and tells the last Resident first that the Home goes too. Focus starts on Cancel, the safe choice, and returns to the Row on
 * close. While the request runs both buttons ignore presses and Escape is ignored; a failure shows inside the Dialog, which
 * stays open for another try. When the caller lives in another Home by now, nothing was left: the Dialog closes and
 * `onMoved` reads the real one.
 */
export function LeaveHome({ homeId, onLeft, onMoved, housemates }: Props) {
  const { t } = useI18n();
  const { state, open, cancel, confirm } = useLeaveHome(homeId, onLeft, onMoved);
  const openerRef = useRef<HTMLButtonElement>(null);
  const wording = leaveWording(housemates);

  return (
    <>
      <List>
        <Row
          asChild
          leading={<RowTile icon={LogOut} tone="danger" />}
          title={t("home.leave.open")}
          caption={t("home.leave.caption")}
          trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
          className="my-0 [&_.body-strong]:text-danger"
        >
          <button ref={openerRef} type="button" aria-haspopup="dialog" onClick={open} />
        </Row>
      </List>
      <Dialog
        open={state.kind !== "closed"}
        onOpenChange={(next) => !next && cancel()}
        returnFocusRef={openerRef}
        icon={LogOut}
        layout="stacked"
        pending={state.kind === "leaving"}
        title={t("home.leave.title")}
        description={
          <>
            <p className="m-0">{t(wording.key, wording.params)}</p>
            <ul className="m-0 flex list-disc flex-col gap-2 ps-4">
              <li>{t("home.leave.removes")}</li>
              <li>{t("home.leave.stays")}</li>
            </ul>
          </>
        }
        cancelLabel={t("home.leave.cancel")}
        confirmLabel={t("home.leave.confirm")}
        onConfirm={() => void confirm()}
      >
        {state.kind === "confirming" && state.failed && (
          <p role="alert" className="m-0 text-danger">
            {t(LEAVE_FAILURE_KEY[state.failed])}
          </p>
        )}
      </Dialog>
    </>
  );
}

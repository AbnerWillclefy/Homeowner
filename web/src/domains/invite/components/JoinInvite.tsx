import { useEffect, useRef, type ReactNode } from "react";
import type { FailureReason } from "../../home/api/api";
import { AppDialog } from "../../../shared/ui/AppDialog";
import { ButtonRow } from "../../../shared/ui/ButtonRow";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { DEAD_INVITE_KEY } from "../logic/deadInvite";
import { useJoinInvite, type JoinOutcome } from "../hooks/useJoinInvite";

const FAILURE_KEY: Record<FailureReason, MessageKey> = {
  offline: "invite.failure.offline",
  error: "invite.failure.error",
  "not-signed-in": "invite.failure.notSignedIn",
};

interface Props {
  token: string;
  /** Forget the Invite without joining. Escape and a tap outside do the same. */
  onDismiss(): void;
  /** The Invite is spent (joined) or pointless (already in that Home). */
  onFinished(outcome: JoinOutcome): void;
}

/**
 * A dialog over Today for a signed-in person with a pending Invite: a Join button, or, when they already live in
 * a Home, the warning that joining means leaving it. Every state has a title; dismissing is blocked while the
 * join request is in flight.
 */
export function JoinInvite({ token, onDismiss, onFinished }: Props) {
  const { t } = useI18n();
  const { state, join, reload } = useJoinInvite(token, onFinished);
  const titleRef = useRef<HTMLHeadingElement>(null);

  // The warning appears after a load or a 409: move focus to its title so a screen reader announces it.
  useEffect(() => {
    if (state.kind === "warn") titleRef.current?.focus();
  }, [state.kind]);

  const failure = (reason: FailureReason | undefined) =>
    reason && (
      <p role="alert" className="my-2 text-danger">
        {t(FAILURE_KEY[reason])}
      </p>
    );

  const dialog = (title: MessageKey, dismissible: boolean, body: ReactNode) => (
    <AppDialog title={t(title)} titleRef={titleRef} dismissible={dismissible} onDismiss={onDismiss}>
      {body}
    </AppDialog>
  );

  switch (state.kind) {
    case "loading":
      return dialog("invite.join.heading", true, <p role="status" className="my-2">{t("invite.join.loading")}</p>);

    case "load-failed":
      return dialog(
        "invite.join.heading",
        true,
        <>
          {failure(state.reason)}
          {state.reason !== "not-signed-in" && (
            <ButtonRow end={<Button onClick={reload}>{t("invite.failure.retry")}</Button>} />
          )}
        </>,
      );

    case "dead":
      return dialog(
        "invite.join.heading",
        true,
        <>
          <p role="alert" className="my-2">{t(DEAD_INVITE_KEY[state.why])}</p>
          <ButtonRow
            end={
              <Button variant="secondary" onClick={onDismiss}>
                {t("invite.dead.continue")}
              </Button>
            }
          />
        </>,
      );

    case "warn":
      return dialog(
        "invite.leave.heading",
        true,
        <>
          <p className="my-2">{t("invite.leave.warning")}</p>
          {failure(state.error)}
          <ButtonRow
            className="mt-2"
            stretch
            start={
              <Button variant="secondary" onClick={onDismiss}>
                {t("invite.leave.cancel")}
              </Button>
            }
            end={<Button onClick={() => void join(true)}>{t("invite.leave.confirm")}</Button>}
          />
        </>,
      );

    case "ready":
    case "joining": {
      const joining = state.kind === "joining";
      return dialog(
        "invite.join.heading",
        !joining,
        <>
          {state.kind === "ready" && failure(state.error)}
          <ButtonRow
            className="mt-2"
            stretch
            start={
              <Button variant="secondary" disabled={joining} onClick={onDismiss}>
                {t("invite.join.dismiss")}
              </Button>
            }
            end={
              <Button pending={joining} onClick={() => void join(false)}>
                {t("invite.join.submit")}
              </Button>
            }
          />
        </>,
      );
    }
  }
}

import { useMemo, useState } from "react";
import type { FieldCodes, FailureReason, Home } from "../../home/api/api";
import { DEFAULT_ALLOCATION_TIME } from "../../home/logic/allocationTimes";
import { browserTimezone, browserTimezones } from "../../home/logic/browserTimezones";
import { createOrLoad } from "../../home/logic/createOrLoad";
import { defaultTimezone } from "../../home/logic/timezones";
import { acceptInvite } from "../../invite/api/api";
import { useInvite } from "../../invite/components/PendingInviteProvider";
import type { JoinOutcome } from "../../invite/hooks/useJoinInvite";
import { DEAD_INVITE_KEY, isDeadInvite } from "../../invite/logic/deadInvite";
import { inviteTokenFromText } from "../../invite/logic/pendingInvite";
import type { MessageKey } from "../../../shared/i18n";
import { checkName } from "../../profile/logic/nameRules";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";

export type HomeStart = "create" | "join";

interface Handlers {
  onSaved(home: Home): void;
  /** The person already had a Home, and it was loaded instead of a new one made. */
  onRecovered(home: Home): void;
  /** A pasted link joins on submit, then this is called. Without it the link is kept and the join dialog asks. */
  onJoined?(outcome: JoinOutcome): void;
}

/**
 * The first onboarding screen: create a Home (a name, the Allocation time, the device's zone) or paste an Invite link.
 * What was typed lives here and is never reset by a failure, so Retry sends exactly it. Creating sends no Chores:
 * suggested ones come from the Chores tab. A name over the limit shows its error as typed and nothing is created. A pasted link joins at once when `onJoined` is given (onboarding: the person
 * already chose "I have an Invite"), and only a Home to leave sends it to the join dialog; otherwise it is stored as the
 * pending Invite, and the app's route takes over.
 */
export function useOnboardHome({ onSaved, onRecovered, onJoined }: Handlers) {
  const invite = useInvite();
  const timezone = useMemo(() => defaultTimezone(browserTimezones(), browserTimezone()), []);
  const [mode, setMode] = useState<HomeStart>("create");
  const [name, setName] = useState("");
  const [allocationTime, setAllocationTime] = useState(DEFAULT_ALLOCATION_TIME);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<MessageKey | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldCodes>({});
  const [failed, setFailed] = useState<FailureReason | null>(null);

  const tooLong = checkName(name).kind === "too_long";

  const { run, pending } = useSubmitOnce(async () => {
    setFailed(null);
    if (mode === "join") {
      const token = inviteTokenFromText(link);
      if (token === null) return setLinkError("onboarding.home.link.invalid");
      if (!onJoined) return invite.set(token);
      const result = await acceptInvite(token, false);
      // They got a Home meanwhile: the dialog asks before they leave it.
      if (result.kind === "would-leave") return invite.set(token);
      if (result.kind === "ok") return onJoined("joined");
      if (result.kind === "already-here") return onJoined("already-here");
      if (isDeadInvite(result)) return setLinkError(DEAD_INVITE_KEY[result.kind]);
      return setFailed(result.kind);
    }
    if (tooLong) return;
    const outcome = await createOrLoad({ name: name.trim(), timezone, allocationTime });
    if (outcome.kind === "ok") return onSaved(outcome.home);
    if (outcome.kind === "recovered") return onRecovered(outcome.home);
    if (outcome.kind === "invalid") return setFieldErrors(outcome.fields);
    setFailed(outcome.kind);
  });

  return {
    mode,
    // A failure belongs to the choice that was sent, so it leaves with it: its words and its Retry would not fit the other.
    setMode: (value: HomeStart) => {
      setMode(value);
      setFailed(null);
    },
    name,
    changeName: (value: string) => {
      setName(value);
      setFieldErrors(({ name: _fixed, ...rest }) => rest);
    },
    allocationTime,
    changeAllocationTime: (value: string) => {
      setAllocationTime(value);
      setFieldErrors(({ allocationTime: _fixed, ...rest }) => rest);
    },
    timezone,
    link,
    changeLink: (value: string) => {
      setLink(value);
      setLinkError(null);
    },
    linkError,
    fieldErrors: tooLong ? { ...fieldErrors, name: "too_long" } : fieldErrors,
    failed,
    pending,
    submit: () => void run(),
  };
}

import { useMemo, useState } from "react";
import type { FieldCodes, FailureReason, Home } from "../../home/api/api";
import { DEFAULT_ALLOCATION_TIME } from "../../home/logic/allocationTimes";
import { browserTimezone, browserTimezones } from "../../home/logic/browserTimezones";
import { createOrLoad } from "../../home/logic/createOrLoad";
import { defaultTimezone } from "../../home/logic/timezones";
import { useInvite } from "../../invite/components/PendingInviteProvider";
import { inviteTokenFromText } from "../../invite/logic/pendingInvite";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";

export type HomeStart = "create" | "join";

interface Handlers {
  onSaved(home: Home): void;
  /** The person already had a Home, and it was loaded instead of a new one made. */
  onRecovered(home: Home): void;
}

/**
 * The first onboarding screen: create a Home (a name, the Allocation time, the device's zone) or paste an Invite link.
 * What was typed lives here and is never reset by a failure, so Retry sends exactly it. Creating sends no Chores:
 * suggested ones come from the Chores tab. A pasted link is stored as the pending Invite, and the app's route takes over.
 */
export function useOnboardHome({ onSaved, onRecovered }: Handlers) {
  const invite = useInvite();
  const timezone = useMemo(() => defaultTimezone(browserTimezones(), browserTimezone()), []);
  const [mode, setMode] = useState<HomeStart>("create");
  const [name, setName] = useState("");
  const [allocationTime, setAllocationTime] = useState(DEFAULT_ALLOCATION_TIME);
  const [link, setLink] = useState("");
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldCodes>({});
  const [failed, setFailed] = useState<FailureReason | null>(null);

  const { run, pending } = useSubmitOnce(async () => {
    setFailed(null);
    if (mode === "join") {
      const token = inviteTokenFromText(link);
      if (token === null) return setLinkInvalid(true);
      return invite.set(token);
    }
    const outcome = await createOrLoad({ name: name.trim(), timezone, allocationTime });
    if (outcome.kind === "ok") return onSaved(outcome.home);
    if (outcome.kind === "recovered") return onRecovered(outcome.home);
    if (outcome.kind === "invalid") return setFieldErrors(outcome.fields);
    setFailed(outcome.kind);
  });

  return {
    mode,
    setMode,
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
      setLinkInvalid(false);
    },
    linkInvalid,
    fieldErrors,
    failed,
    pending,
    submit: () => void run(),
  };
}

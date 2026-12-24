import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useShell } from "../../../app/components/ShellContext";
import { useOnline } from "../../../shared/useOnline";
import { homeToday } from "../../dayplan/logic/markDone";
import { deleteAway, putAway } from "../api/api";
import { saveAway } from "../api/cacheWrites";
import { profileQuery } from "../api/queries";
import { AwayRow } from "./AwayRow";

/**
 * Me's Ausência row, placed in Competição's list. It reads the profile cache like the rest of Me and shows nothing until the profile and the
 * Home are there (a failed read is MeProfile's alert with Retry). "Today" comes from the Home's zone each render.
 */
export function MeAway() {
  const queryClient = useQueryClient();
  const online = useOnline();
  const { home } = useShell();
  const { data: profile } = useQuery(profileQuery);

  const save = useCallback(
    async (startsOn: string, endsOn: string) => {
      const result = await putAway(startsOn, endsOn);
      if (result.kind === "ok") saveAway(queryClient, { startsOn, endsOn });
      return result;
    },
    [queryClient],
  );
  const clear = useCallback(async () => {
    const result = await deleteAway();
    if (result.kind === "ok") saveAway(queryClient, null);
    return result;
  }, [queryClient]);

  if (!profile || home.state.kind !== "ready") return null;
  return <AwayRow away={profile.away} today={homeToday(home.state.home.timezone)} offline={!online} onSave={save} onClear={clear} />;
}

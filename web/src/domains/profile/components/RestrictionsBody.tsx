import { useShell } from "../../../app/components/ShellContext";
import { useChores } from "../../chores/hooks/useChores";
import { demandCounts } from "../logic/demandCounts";
import { RestrictionFields } from "./ProfileSections";

type Props = Parameters<typeof RestrictionFields>[0];

/** Reads the Chores, so only a Resident with a Home gets the counts; the read runs only while the Sheet is open. */
function WithCounts(props: Props) {
  const { state } = useChores();
  // A failed or slow read drops the captions rather than show a wrong count.
  return <RestrictionFields {...props} counts={state.kind === "ready" ? demandCounts(state.chores) : undefined} />;
}

/** The Restrictions Sheet's body: each Demand with how many of the Home's Chores need it. */
export function RestrictionsBody(props: Omit<Props, "counts">) {
  const hasHome = useShell().home.state.kind === "ready";
  return hasHome ? <WithCounts {...props} /> : <RestrictionFields {...props} />;
}

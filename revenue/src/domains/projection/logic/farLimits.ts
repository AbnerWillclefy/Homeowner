import type { Commitments } from "../../overview/api/api";

// A quarter of the larger figure is a gap that splits the two states; the floor keeps small categories quiet.
const FAR_SHARE = 0.25;
const FAR_MIN_CENTS = 10_000;

type Limit = Commitments["limits"][number];

const gap = (l: Limit) => Math.abs(l.limitCents - l.usualCents);

/** The Spending limits far from their Usual spending, the largest gap first. */
export const farLimits = (limits: Limit[]) =>
  limits
    .filter((l) => gap(l) >= Math.max(FAR_MIN_CENTS, FAR_SHARE * Math.max(l.limitCents, l.usualCents)))
    .sort((a, b) => gap(b) - gap(a));

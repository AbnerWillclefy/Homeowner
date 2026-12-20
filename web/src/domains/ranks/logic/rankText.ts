import type { Translate } from "../../../shared/i18n/context";
import type { Rank } from "../api/api";
import { rankStateOf, type RankState } from "./rankState";
import { TIER_KEY } from "./tierKey";

/** A Home-local day (YYYY-MM-DD) as the locale writes it, read in UTC so the device's zone never moves it. */
export function formatDay(day: string, locale: string, style: "short" | "long"): string {
  const options: Intl.DateTimeFormatOptions =
    style === "short" ? { day: "2-digit", month: "2-digit", timeZone: "UTC" } : { day: "numeric", month: "long", timeZone: "UTC" };
  return new Intl.DateTimeFormat(locale, options).format(new Date(`${day}T00:00:00Z`));
}

export interface ChipText {
  state: RankState;
  /** The tier's name, such as "Ouro". */
  name: string;
  /** The muted second line. */
  sub: string;
  /** The accessible name: the tier and what the second line means. */
  label: string;
}

/**
 * The chip's words. Whatever the points did, the same four kinds of line: the way up, the protection date, no points,
 * or the top tier. Nothing here says anything was lost.
 */
export function chipText(t: Translate, locale: string, rank: Rank): ChipText {
  const state = rankStateOf(rank);
  const tier = t(TIER_KEY[rank.tier]);
  const base = { state, name: tier };
  switch (state) {
    case "start":
      return { ...base, sub: t("rank.chip.sub.start"), label: t("rank.chip.label.start", { tier }) };
    case "protected": {
      const until = rank.protectedUntil!;
      return {
        ...base,
        sub: t("rank.chip.sub.protected", { date: formatDay(until, locale, "short") }),
        label: t("rank.chip.label.protected", { tier, date: formatDay(until, locale, "short") }),
      };
    }
    case "max":
      return { ...base, sub: t("rank.chip.sub.max"), label: t("rank.chip.label.max", { tier }) };
    case "climbing":
      return { ...base, sub: t("rank.chip.sub.next", { count: rank.toNextTier! }), label: t("rank.chip.label.next", { tier, count: rank.toNextTier! }) };
  }
}

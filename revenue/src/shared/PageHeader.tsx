import { PageHeader as BedrockPageHeader, type PageHeaderProps } from "@homeowner/bedrock";
import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";
import { HideValuesToggle } from "./HideValues";
import { MonthSelect } from "./month/MonthSelect";
import { useMediaQuery } from "./useMediaQuery";

// Duplicates --bp-desktop in Bedrock's tokens.css: matchMedia cannot read custom properties.
const DESKTOP = "(min-width: 1024px)";

/**
 * Revenue's PageHeader: Bedrock's, with the app's own controls plugged into its slots. `month` shows the
 * `MonthSelect` (the period), `hideValues` the hide-values eye (last), `back` a phone-only link to the parent
 * screen (a fixed `to`, not history-back: a deep link or a push has no history to go back to). The layout lives in Bedrock.
 *
 * Grid convention for the body: `BODY_GRID` from `shared/grid.ts` (`BODY_COLUMN` for a cell holding several cards) with `desktop:col-span-{3,4,5,6,7,8,12}` on the cells;
 * below 1024px it is one column. See `revenue/CLAUDE.md`.
 */
export function PageHeader({ month, hideValues, back, ...props }: Omit<PageHeaderProps, "period" | "trailing" | "back"> & { month?: boolean; hideValues?: boolean; back?: { to: string; label: string } }) {
  const desktop = useMediaQuery(DESKTOP);
  return (
    <BedrockPageHeader
      {...props}
      back={
        back &&
        !desktop && (
          <Link
            to={back.to}
            aria-label={back.label}
            className="flex size-control-lg shrink-0 items-center justify-center rounded-full border border-border bg-surface text-text outline-none hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <ChevronLeft aria-hidden className="size-5" />
          </Link>
        )
      }
      period={month && <MonthSelect />}
      trailing={hideValues && <HideValuesToggle />}
    />
  );
}

import { SearchField } from "@homeowner/bedrock";
import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import { useI18n } from "../../../shared/i18n";
import { browserTimezone, browserTimezones } from "../logic/browserTimezones";
import { searchZones, timezoneOptions, zoneLabel } from "../logic/timezones";

/** The time zone step of the settings Sheet: a search that stays in place over the list of cities. `saved` is listed first. */
export function TimezoneList({ saved, value, onPick }: { saved: string; value: string; onPick(zone: string): void }) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const zones = useMemo(
    () => timezoneOptions(browserTimezones(), saved, browserTimezone()).map((zone) => ({ value: zone, label: zoneLabel(zone, locale) })),
    [saved, locale],
  );
  const found = searchZones(zones, query);

  return (
    <div className="flex h-full flex-col gap-4">
      <SearchField label={t("home.timezone.search")} placeholder={t("home.timezone.search")} clearLabel={t("home.timezone.search.clear")} value={query} onValueChange={setQuery} />
      {/* Always mounted, or screen readers miss the message. */}
      <p role="status" className={found.length === 0 ? "my-0 p-2 text-base text-text-muted [overflow-wrap:anywhere]" : "sr-only"}>
        {found.length === 0 && t("home.timezone.none", { query: query.trim() })}
      </p>
      {found.length > 0 && (
        <ul aria-label={t("home.timezone.label")} className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
          {found.map((zone) => (
            <li key={zone.value}>
              <button
                type="button"
                aria-current={zone.value === value || undefined}
                onClick={() => onPick(zone.value)}
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-sm px-2 py-3 text-left text-base hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-[current]:font-medium"
              >
                {zone.label}
                {zone.value === value && <Check aria-hidden="true" className="size-4 shrink-0 text-brand" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

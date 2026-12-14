import { Button, List } from "@homeowner/bedrock";
import { PackageX } from "lucide-react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { PantryItem } from "../api";
import { daysBetween } from "../logic/pantry";

interface RowsProps {
  rows: PantryItem[];
  caption: string;
  /** `YYYY-MM-DD` in São Paulo, for "ran out 2 days ago". */
  today: string;
  /** Ids of the items whose write is pending; their button waits. */
  busy: ReadonlySet<string>;
  onRanOut(item: PantryItem): void;
  onOpen(item: PantryItem): void;
}

/** What a row says under its name: how long ago it ran out or how long it lasts, the preferred brand, and \"always buy\". */
function useMeta() {
  const { t } = useI18n();
  return (item: PantryItem, today: string) => {
    const days = item.ranOutOn ? daysBetween(item.ranOutOn, today) : null;
    return [
      days === null ? null : days === 0 ? t("pantry.ranOutToday") : t(days === 1 ? "pantry.ranOutAgo.one" : "pantry.ranOutAgo.many", { count: days }),
      item.state === "in_stock" ? (item.avgDurationDays === undefined ? t("pantry.lastsNone") : t(item.avgDurationDays === 1 ? "pantry.lasts.one" : "pantry.lasts.many", { count: item.avgDurationDays })) : null,
      item.preferredBrand,
      item.fixed ? t("pantry.fixed") : null,
    ].filter(Boolean).join(" · ");
  };
}

/**
 * One row per item; its name opens the detail. An item in stock has one action, "Acabou", drawn as Bedrock's `ListRow`
 * action is (a text button from the tablet breakpoint, a round 48px icon button below it): `ListRow` itself needs an amount
 * and these rows have none. The action is a sibling of the open button, never inside it. A ran-out row has no end control: its group says it. Rename and Delete live in the item's Sheet.
 */
export function PantryRows({ rows, caption, today, busy, onRanOut, onOpen }: RowsProps) {
  const { t } = useI18n();
  const meta = useMeta();
  return (
    <List aria-label={caption} className="overflow-visible rounded-none border-0 bg-transparent">
      {rows.map((item) => {
        const line = meta(item, today);
        return (
          <li key={item.id} data-item={item.id} className="relative flex min-h-12 items-center gap-4 py-2">
            <span className="flex min-w-0 flex-1 flex-col">
              {/* Its ::after covers the row, so the whole row opens the item while the button's name stays the item's name. */}
              <button
                type="button"
                aria-haspopup="dialog"
                data-open
                onClick={() => onOpen(item)}
                className="body-strong cursor-pointer truncate rounded-sm text-left outline-none after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {item.name}
              </button>
              {line && <span className="caption truncate text-text-muted">{line}</span>}
            </span>
            {item.state === "in_stock" && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy.has(item.id)}
                onClick={() => onRanOut(item)}
                aria-label={t("pantry.ranOutNamed", { name: item.name })}
                className="relative shrink-0 max-tablet:size-control-lg max-tablet:rounded-full max-tablet:px-0"
              >
                <PackageX className="size-4 tablet:hidden" aria-hidden />
                <span className="max-tablet:sr-only">{t("pantry.ranOut")}</span>
              </Button>
            )}
          </li>
        );
      })}
    </List>
  );
}

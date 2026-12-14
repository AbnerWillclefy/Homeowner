import { Checkbox, List, SectionHeading } from "@homeowner/bedrock";
import { ChoreIcon } from "@homeowner/bedrock/home";
import { CircleAlert } from "lucide-react";
import type { FieldCodes } from "../../home/api/api";
import { choreCategory } from "../../chores/logic/choreCategory";
import { choreFieldErrorKey } from "../../chores/logic/fieldErrors";
import { choreRowMeta } from "../../chores/logic/facts";
import { groupByCategory } from "../../chores/logic/groups";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import { useI18n } from "../../../shared/i18n";
import { previewOf, type ReviewItem } from "../logic/review";

interface Props {
  /** The suggested Chores, in the order they will be created. */
  items: readonly ReviewItem[];
  /** The API's refusals for each item, keyed by `ReviewItem.key`. */
  errors: Readonly<Record<number, FieldCodes>>;
  /** The list is longer than one request can carry. */
  tooMany: boolean;
  onChange(items: ReviewItem[]): void;
  disabled: boolean;
}

/**
 * The suggested Chores for review: per Category its icon and name, then one checkbox per Chore with its name and
 * facts. Everything starts checked and only the checked ones are created; a Chore is edited later, in Chores. A
 * refused Chore shows why under its checkbox, and unchecking it lets the rest be saved. The page names the list.
 */
export function ReviewList({ items, errors, tooMany, onChange, disabled }: Props) {
  const { t } = useI18n();
  const groups = groupByCategory(
    items.map((item) => ({ item, category: item.form.category })),
    [],
  );

  return (
    <>
      {tooMany && (
        <p role="alert" className="my-0 text-danger">
          {t("catalog.review.tooMany")}
        </p>
      )}
      {items.length === 0 && <p className="my-0 text-text-muted">{t("catalog.review.empty")}</p>}

      {groups.map((group) => (
        <section key={group.category} aria-labelledby={`review-${group.category}`} className="mt-0 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <ChoreIcon size="sm" category={choreCategory(group.category)} />
            <div className="min-w-0 flex-1">
              <SectionHeading
                variant="label"
                id={`review-${group.category}`}
                title={labelText(t, categoryLabel(group.category))}
              />
            </div>
          </div>
          <List className="px-4">
            {group.chores.map(({ item }) => {
              // An unchecked Chore is declined: its refusal no longer matters.
              const refusals = item.checked ? Object.entries(errors[item.key] ?? {}) : [];
              return (
                <li key={item.key} className="my-0 list-none">
                  <Checkbox
                    label={item.form.name}
                    caption={choreRowMeta(previewOf(item), t, null)}
                    checked={item.checked}
                    disabled={disabled}
                    onCheckedChange={(on) => onChange(items.map((other) => (other.key === item.key ? { ...other, checked: on === true } : other)))}
                  />
                  {refusals.length > 0 && (
                    <div role="alert" className="flex flex-col gap-1 pb-3 ps-10">
                      {refusals.map(([field, code]) => (
                        <span key={field} className="caption flex items-start gap-1 text-danger">
                          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                          {t(choreFieldErrorKey(field, code))}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </List>
        </section>
      ))}
    </>
  );
}

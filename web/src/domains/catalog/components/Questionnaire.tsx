import { Card, Checkbox, MultiSegmentedControl, SegmentedControl, Stepper, Switch } from "@homeowner/bedrock";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { WEEKDAYS } from "../../profile/api/api";
import type { FieldCodes } from "../../home/api/api";
import { useI18n } from "../../../shared/i18n";
import { DISPLAY_WEEKDAYS, weekdayLabel } from "../../profile/logic/weekdays";
import {
  answerErrorKey,
  COOKING_LABEL_KEYS,
  COOKINGS,
  OUTDOOR_LIMITS,
  OUTDOOR_ROW_LABEL_KEYS,
  OUTDOOR_TYPES,
  PET_LABEL_KEYS,
  PETS,
  ROOM_LABEL_KEYS,
  ROOM_LIMITS,
  ROOM_TYPES,
  type AnswersState,
} from "../logic/answers";

interface Props {
  /** Names the element ids, so two questionnaires on a page never share one. */
  idPrefix: string;
  value: AnswersState;
  onChange(next: AnswersState): void;
  /** The API's field codes for the answers, keyed like `rooms.bathrooms`. */
  errors: FieldCodes;
  disabled: boolean;
}

const HINT = "caption pt-1 text-text-muted";

/**
 * The questions about a Home that the Catalog turns into suggested Chores, one compact Card per group. Controlled:
 * the parent owns the answers, so the flow that mounts it (Create Home, the Catalog) keeps them across steps and failures.
 */
export function Questionnaire({ idPrefix, value, onChange, errors, disabled }: Props) {
  const { t, locale } = useI18n();

  const errorText = (field: string) => (errors[field] ? t(answerErrorKey(errors[field])) : undefined);

  /** A Card holding a fieldset whose errors are read with its legend. */
  function group(legend: string, errorFields: [field: string, label?: string][], children: ReactNode, hint?: string) {
    const messages = errorFields.flatMap(([field, label]) => {
      const text = errorText(field);
      return text ? [{ field, text: label ? `${label}: ${text}` : text }] : [];
    });
    const describedBy = messages.map((m) => `${idPrefix}-${m.field}-error`).join(" ");
    return (
      <Card variant="compact" className="gap-0">
        <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0" disabled={disabled} aria-describedby={describedBy || undefined}>
          <legend className="label float-left w-full p-0 pb-2 text-text-muted">{legend}</legend>
          {children}
          {hint && <span className={HINT}>{hint}</span>}
          {messages.map((m) => (
            <span key={m.field} id={`${idPrefix}-${m.field}-error`} className="caption flex items-start gap-1 pt-1 text-danger">
              <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
              {m.text}
            </span>
          ))}
        </fieldset>
      </Card>
    );
  }

  const counter = (label: string, count: number, max: number, set: (next: number) => void) => (
    <Stepper
      key={label}
      label={label}
      showLabel
      decrementLabel={t("catalog.counter.less", { label })}
      incrementLabel={t("catalog.counter.more", { label })}
      value={count}
      min={0}
      max={max}
      disabled={disabled}
      onValueChange={set}
    />
  );

  function days(stream: "trash" | "recycling") {
    const legend = t(`catalog.collection.${stream}`);
    return group(
      legend,
      [[`collection.${stream}`]],
      <MultiSegmentedControl
        block
        compact
        disabled={disabled}
        label={legend}
        options={DISPLAY_WEEKDAYS.map((day) => ({
          value: String(WEEKDAYS.indexOf(day)),
          label: weekdayLabel(day, locale, "short").replace(".", ""),
          ariaLabel: weekdayLabel(day, locale),
        }))}
        value={value.collection[stream].map(String)}
        onValueChange={(next) => onChange({ ...value, collection: { ...value.collection, [stream]: next.map(Number) } })}
      />,
      t("catalog.collection.hint"),
    );
  }

  const cooking = t("catalog.habits.cooking.legend");

  return (
    <>
      {group(
        t("catalog.rooms.legend"),
        ROOM_TYPES.map((type) => [`rooms.${type}`, t(ROOM_LABEL_KEYS[type])]),
        ROOM_TYPES.map((type) =>
          counter(t(ROOM_LABEL_KEYS[type]), value.rooms[type], ROOM_LIMITS[type], (next) =>
            onChange({ ...value, rooms: { ...value.rooms, [type]: next } }),
          ),
        ),
      )}

      {group(
        t("catalog.outdoor.legend"),
        OUTDOOR_TYPES.map((type) => [`outdoor.${type}`, t(OUTDOOR_ROW_LABEL_KEYS[type])]),
        OUTDOOR_TYPES.map((type) =>
          counter(t(OUTDOOR_ROW_LABEL_KEYS[type]), value.outdoor[type], OUTDOOR_LIMITS[type], (next) =>
            onChange({ ...value, outdoor: { ...value.outdoor, [type]: next } }),
          ),
        ),
      )}

      {group(
        t("catalog.pets.legend"),
        [["pets"]],
        <div className="divide-y divide-border">
          {PETS.map((id) => (
          <Checkbox
            key={id}
            label={t(PET_LABEL_KEYS[id])}
            checked={value.pets.includes(id)}
            onCheckedChange={(on) => onChange({ ...value, pets: on === true ? [...value.pets, id] : value.pets.filter((p) => p !== id) })}
          />
          ))}
        </div>,
        t("catalog.pets.hint"),
      )}

      {days("trash")}
      {days("recycling")}

      {group(
        t("catalog.habits.legend"),
        [["habits.cooking"]],
        // 12px between the parts, as the artboard draws them: an 8px gap plus a 4px top margin keeps to the grid.
        <div className="flex flex-col gap-2 pt-2 [&>*]:mt-1">
          <div className="flex flex-col gap-2">
            <span className="body">{cooking}</span>
            <SegmentedControl
              block
              compact
              disabled={disabled}
              label={cooking}
              options={COOKINGS.map((id) => ({ value: id, label: t(COOKING_LABEL_KEYS[id]) }))}
              value={value.habits.cooking}
              onValueChange={(next) => onChange({ ...value, habits: { ...value.habits, cooking: next } })}
            />
          </div>
          <Switch
            label={t("catalog.habits.dishwasher")}
            checked={value.habits.dishwasher}
            onCheckedChange={(on) => onChange({ ...value, habits: { ...value.habits, dishwasher: on } })}
          />
          <div className="border-t border-border">
            <Switch
              label={t("catalog.habits.washingMachine")}
              checked={value.habits.washingMachine}
              onCheckedChange={(on) => onChange({ ...value, habits: { ...value.habits, washingMachine: on } })}
            />
          </div>
        </div>,
      )}
    </>
  );
}

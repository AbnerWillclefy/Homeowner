import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { clearResponsible, setResponsible, updateChore, type Chore, type ChoreWire, type SaveChoreResult } from "../api/api";
import type { Resident } from "../../residents/api/api";
import type { FieldCodes } from "../../home/api/api";
import { WEEKDAYS } from "../../profile/api/api";
import { ChoreIcon } from "@homeowner/bedrock/home";
import { Button as BedrockButton, Checkbox, Input, Menu, SegmentedControl, Select, Sheet, Stepper, Switch } from "@homeowner/bedrock";
import { ChevronDown, Trash2 } from "lucide-react";
import { ButtonRow } from "../../../shared/ui/ButtonRow";
import { Card } from "../../../shared/ui/Card";
import { useI18n } from "../../../shared/i18n";
import { categoryLabel, demandLabel, importanceLabel, labelText, type Label } from "../../profile/logic/labels";
import { DISPLAY_WEEKDAYS, weekdayLabel } from "../../profile/logic/weekdays";
import { Button } from "../../../shared/ui/Button";
import { choreFieldErrorKey } from "../logic/fieldErrors";
import { SAVE_FAILURE_KEY } from "../logic/failureMessages";
import { choreCategory } from "../logic/choreCategory";
import { EFFORT_LEVELS, effortName, levelToEffort } from "../logic/effortLevels";
import { MAX_INTERVAL_DAYS, daysFromStepper, daysToStepper, toggled, type ChoreFormState } from "../logic/form";
import { suggestTwoPerson } from "../logic/suggestion";
import { useChoreForm } from "../hooks/useChoreForm";
import type { Responsibility } from "../logic/choreSubmit";
import { restrictedMessage } from "../logic/failureMessages";
import { intervalText } from "../logic/intervalText";

const IMPORTANCES = ["essential", "normal", "nice_to_have"];
/** Radix Select needs a non-empty value, so Nobody travels as this inside the select only. */
const NOBODY = "none";
/** The API fields whose controls live in "More options". */
const MORE_FIELDS = ["allowedWeekdays", "people"];
const LABEL = "label text-text-muted";

/** What the Responsible field needs. Pass it only where there is a Home with Residents: onboarding has neither. */
export interface ResponsibleProps {
  /** The Home's Residents from the shared list; null while it loads or after it failed. */
  residents: readonly Resident[] | null;
  /** Reads the list again, for a Resident who left. */
  reloadResidents(): void;
  /** Gets a Chore that is stored although the form did not finish, so the list shows it. */
  onStored(chore: Chore): void;
  /** The Chore being edited as stored; null when creating one. */
  existing: Chore | null;
}

interface Props {
  /** What the form starts with: an existing Chore, a Catalog entry, a suggestion, or `emptyForm()`. */
  initial: ChoreFormState;
  /** Edit words the heading and button as a change to something that exists; create as a new Chore. */
  mode: "create" | "edit";
  /** Names the element ids, so two forms on a page never share one. */
  idKey: string;
  categories: readonly string[];
  demands: readonly string[];
  /** Errors to show from the start, keyed by field, for a form opened to fix what the API refused. */
  initialErrors?: FieldCodes;
  save(input: ChoreWire): Promise<SaveChoreResult>;
  /** Shows the Responsible field, which saves with its own calls after (create) or before (edit) `save`. */
  responsible?: ResponsibleProps;
  /** Gets the saved Chore and the form values it was saved from. */
  onSaved(chore: Chore, values: ChoreFormState): void;
  /** Also called by Escape, the Sheet's close button and a swipe down when the form is in a Sheet. */
  onCancel(): void;
  /** Show the form in a Sheet with Save pinned below it, instead of in a card. */
  inDialog?: boolean;
  /** Offers Delete in the Sheet header's ⋯ menu. Only a form in a Sheet has one. */
  onDelete?(): void;
}

/** The create and edit form for a Chore: every field, the API's field errors beside their controls. */
export function ChoreForm({
  initial,
  mode,
  idKey,
  categories,
  demands,
  initialErrors,
  save,
  responsible,
  onSaved,
  onCancel,
  inDialog = false,
  onDelete,
}: Props) {
  const { t, locale } = useI18n();
  // One object for the life of the form: the submitter remembers which Resident the server holds.
  const [responsibility] = useState<Responsibility | undefined>(() =>
    responsible && { existing: responsible.existing, set: setResponsible, clear: clearResponsible, update: updateChore },
  );
  const form = useChoreForm(initial, save, onSaved, initialErrors, responsibility, responsible?.onStored);
  const { values, status } = form;
  const saving = status.kind === "saving";
  const fieldErrors = status.kind === "invalid" ? status.fields : {};
  const idPrefix = `chore-form-${idKey}`;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moreRef = useRef<HTMLElement>(null);
  // "More options" holds what the design leaves out; it opens by itself when it holds something set or refused.
  const moreErrors = MORE_FIELDS.some((field) => fieldErrors[field]);
  const [moreOpen, setMoreOpen] = useState(initial.allowedWeekdays.length > 0 || initial.people === 2 || moreErrors);
  useEffect(() => {
    if (moreErrors) setMoreOpen(true);
  }, [moreErrors]);

  // A Resident who left: the list shown may be old, so read it again.
  const reloadResidents = responsible?.reloadResidents;
  const unknownResident = status.kind === "unknown-resident";
  useEffect(() => {
    if (unknownResident) reloadResidents?.();
  }, [unknownResident, reloadResidents]);

  // Inline, the form appears in place of a button, so move the reader to it. A dialog focuses its own title.
  useEffect(() => {
    if (!inDialog) headingRef.current?.focus();
  }, [inDialog]);

  const text = (label: Label) => labelText(t, label);
  const errorFor = (field: string): string | undefined => {
    const code = fieldErrors[field];
    return code ? t(choreFieldErrorKey(field, code)) : undefined;
  };
  // Keeps a Category the list no longer offers selectable, so editing never silently changes it.
  const categoryIds = values.category && !categories.includes(values.category) ? [values.category, ...categories] : categories;
  const showSuggestion = suggestTwoPerson(values.baseEffort, values.people);

  /** A group of controls under a legend, with the API's error for the field below it. */
  function group(name: string, legend: string, children: ReactNode, { segmented = false, caption }: { segmented?: boolean; caption?: ReactNode } = {}) {
    const error = errorFor(name);
    const errorId = `${idPrefix}-${name}-error`;
    const errorLine = error && (
      <p id={errorId} role="alert" className="my-2 caption text-danger">
        {error}
      </p>
    );
    // A segmented control already names itself (aria-label), so its visible label is not a second group name.
    if (segmented) {
      return (
        <div role="group" data-slot="field" aria-describedby={error ? errorId : undefined} className="flex flex-col gap-2">
          <span aria-hidden className={LABEL}>
            {legend}
          </span>
          {children}
          {caption}
          {errorLine}
        </div>
      );
    }
    return (
      <fieldset data-slot="field" className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" aria-describedby={error ? errorId : undefined}>
        <legend className={`${LABEL} mb-2 p-0`}>{legend}</legend>
        {children}
        {caption}
        {errorLine}
      </fieldset>
    );
  }

  // The Responsible field. Its value shows Nobody for an id the loaded list no longer holds (a Resident who left),
  // and a placeholder for an id while the list is not ready, so a current value is never lost or invented.
  const residents = responsible?.residents ?? null;
  const known = residents?.some((resident) => resident.id === values.responsible) ?? false;
  // After the server refused an id as gone, drop it so what is submitted is what the select shows. Before that a stale list must not clear a real Resident.
  const departed = status.kind === "unknown-resident" && residents !== null && values.responsible !== "" && !known;
  useEffect(() => {
    if (departed) form.change({ responsible: "" });
  }, [departed]); // eslint-disable-line react-hooks/exhaustive-deps -- form.change is a fresh closure each render

  const responsibleOptions =
    residents !== null
      ? residents.map(({ id, name }) => ({ id, name }))
      : values.responsible
        ? [{ id: values.responsible, name: t("chores.form.responsible.someone") }]
        : [];
  const refusalName = (id: string) => residents?.find((resident) => resident.id === id)?.name ?? t("chores.form.responsible.someone");
  const refusal =
    status.kind === "restricted"
      ? restrictedMessage(t, refusalName(status.residentId), status, (id) => text(demandLabel(id)))
      : status.kind === "unknown-resident"
        ? t("chores.form.responsible.unknown")
        : undefined;

  const heading = t(mode === "edit" ? "chores.form.edit.heading" : "chores.form.create.heading");
  const formId = `${idPrefix}-form`;
  const submit = (
    <BedrockButton type="submit" form={formId} size={inDialog ? "lg" : undefined} loading={saving} className={inDialog ? "w-full" : undefined}>
      {t(mode === "edit" ? "chores.form.submit.save" : "chores.form.submit.create")}
    </BedrockButton>
  );
  const cancel = (
    <Button variant="secondary" disabled={saving} onClick={onCancel}>
      {t("chores.form.cancel")}
    </Button>
  );
  // A dropdown, never the phone Sheet: this menu already sits in a Sheet.
  const tools = onDelete && (
    <Menu
      filled
      presentation="dropdown"
      label={t("chores.form.menu")}
      closeLabel={t("chores.sheet.close")}
      items={[{ danger: true, label: t("chores.form.delete"), icon: Trash2, disabled: saving, onSelect: onDelete }]}
    />
  );

  return (
    <ChoreFormFrame
      inDialog={inDialog}
      heading={heading}
      headingId={`${idPrefix}-heading`}
      headingRef={headingRef}
      saving={saving}
      onCancel={onCancel}
      tools={tools}
      footer={submit}
    >
      <form id={formId} onSubmit={form.submit} noValidate aria-busy={saving}>
        <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          <Input
            label={t("chores.form.name.label")}
            type="text"
            autoComplete="off"
            value={values.name}
            error={errorFor("name")}
            onChange={(event) => form.change({ name: event.target.value }, "name")}
          />

          <Select
            label={t("chores.form.category.label")}
            placeholder={t("chores.form.category.placeholder")}
            value={values.category}
            error={errorFor("category")}
            onValueChange={(category) => form.change({ category }, "category")}
            options={categoryIds.map((id) => ({
              value: id,
              label: text(categoryLabel(id)),
              icon: <ChoreIcon size="sm" category={choreCategory(id)} />,
            }))}
          />

          {group(
            "baseEffort",
            t("chores.form.baseEffort.legend"),
            <SegmentedControl
              block
              label={t("chores.form.baseEffort.legend")}
              value={String(values.baseEffort)}
              onValueChange={(next) => form.change({ baseEffort: Number(next) }, "baseEffort")}
              options={EFFORT_LEVELS.map((id) => ({
                value: String(levelToEffort(id)),
                label: String(levelToEffort(id)),
                ariaLabel: effortName(t, levelToEffort(id)),
              }))}
            />,
            {
              segmented: true,
              caption: (
                <>
                  <span className="caption text-text-muted">{effortName(t, values.baseEffort)}</span>
                  {/* The region is always present so a screen reader announces the suggestion when it appears. */}
                  <div role="status" className="empty:-mt-2">
                    {showSuggestion && (
                      <div className="flex flex-col items-start gap-2">
                        <p className="body m-0">{t("chores.form.suggestion")}</p>
                        <BedrockButton
                          variant="secondary"
                          onClick={() => {
                            form.change({ people: 2 }, "people");
                            setMoreOpen(true);
                            // The button leaves with the suggestion, so keep focus in the form.
                            moreRef.current?.focus();
                          }}
                        >
                          {t("chores.form.suggestion.action")}
                        </BedrockButton>
                      </div>
                    )}
                  </div>
                </>
              ),
            },
          )}

          {/* The artboard's br-counter: the label on the left, the control on the right. */}
          <div role="group" aria-label={t("chores.form.intervalDays.label")} aria-describedby={errorFor("intervalDays") ? `${idPrefix}-intervalDays-error` : undefined} className="flex flex-col">
          <div className="flex min-h-control-lg items-center justify-between gap-4">
            <span className="body text-text">{t("chores.form.intervalDays.label")}</span>
            <Stepper
              label={t("chores.form.intervalDays.label")}
              decrementLabel={t("chores.form.intervalDays.less")}
              incrementLabel={t("chores.form.intervalDays.more")}
              value={daysToStepper(values.intervalDays)}
              min={0}
              max={MAX_INTERVAL_DAYS}
              format={(days) => (days === 0 ? intervalText(t, null) : String(days))}
              onValueChange={(days) => form.change({ intervalDays: daysFromStepper(days) }, "intervalDays")}
            />
          </div>
          {errorFor("intervalDays") && (
            <p id={`${idPrefix}-intervalDays-error`} role="alert" className="caption m-0 text-danger">
              {errorFor("intervalDays")}
            </p>
          )}
          </div>

          {group(
            "importance",
            t("chores.form.importance.legend"),
            <SegmentedControl
              block
              label={t("chores.form.importance.legend")}
              value={values.importance}
              onValueChange={(importance) => form.change({ importance }, "importance")}
              options={IMPORTANCES.map((id) => ({ value: id, label: text(importanceLabel(id)) }))}
            />,
            { segmented: true },
          )}

          {responsible && (
            <Select
              label={t("chores.form.responsible.label")}
              value={values.responsible || NOBODY}
              disabled={saving || responsible.residents === null}
              hint={t("chores.form.responsible.hint")}
              error={refusal}
              onValueChange={(id) => form.change({ responsible: id === NOBODY ? "" : id }, "responsible")}
              options={[{ value: NOBODY, label: t("chores.form.responsible.nobody") }, ...responsibleOptions.map(({ id, name }) => ({ value: id, label: name }))]}
            />
          )}

          {group(
            "demands",
            t("chores.form.demands.legend"),
            <div className="flex flex-col [&>*+*]:border-t [&>*+*]:border-border-strong">
              {demands.map((id) => (
              <Checkbox
                key={id}
                label={text(demandLabel(id))}
                checked={values.demands.includes(id)}
                onCheckedChange={() => form.change({ demands: toggled(values.demands, id) }, "demands")}
              />
              ))}
            </div>,
          )}

          <div>
            <Switch
              label={t("chores.form.buildsUp.label")}
              checked={values.buildsUp}
              onCheckedChange={(buildsUp) => form.change({ buildsUp }, "buildsUp")}
            />
            {errorFor("buildsUp") && (
              <p role="alert" className="caption m-0 text-danger">
                {errorFor("buildsUp")}
              </p>
            )}
          </div>

          <details open={moreOpen} onToggle={(event) => setMoreOpen(event.currentTarget.open)} className="group">
            <summary ref={moreRef} className="body-strong flex min-h-control-lg cursor-pointer list-none items-center justify-between gap-2 rounded-md outline-none focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
              {t("chores.form.more")}
              <ChevronDown aria-hidden className="size-4 shrink-0 text-text-muted motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            {moreOpen && (
            <div className="flex flex-col gap-4 pt-2">
              {group(
                "allowedWeekdays",
                t("chores.form.allowedWeekdays.legend"),
                DISPLAY_WEEKDAYS.map((day) => {
                  const wire = WEEKDAYS.indexOf(day);
                  return (
                    <Checkbox
                      key={day}
                      label={weekdayLabel(day, locale)}
                      checked={values.allowedWeekdays.includes(wire)}
                      onCheckedChange={() => form.change({ allowedWeekdays: toggled(values.allowedWeekdays, wire) }, "allowedWeekdays")}
                    />
                  );
                }),
              )}
              {group(
                "people",
                t("chores.form.people.legend"),
                <SegmentedControl
                  block
                  label={t("chores.form.people.legend")}
                  value={String(values.people)}
                  onValueChange={(people) => form.change({ people: Number(people) }, "people")}
                  options={[
                    { value: "1", label: t("chores.form.people.one") },
                    { value: "2", label: t("chores.form.people.two") },
                  ]}
                />,
                { segmented: true },
              )}
            </div>
            )}
          </details>

          {status.kind === "invalid" && (
            <p role="alert" className="my-2 text-danger">
              {t("chores.form.invalid.summary")}
            </p>
          )}
          {status.kind === "failed" && (
            <p role="alert" className="my-2 text-danger">
              {t(SAVE_FAILURE_KEY[status.reason])}
            </p>
          )}

          {!inDialog && <ButtonRow className="mt-4" start={cancel} end={submit} />}
        </fieldset>
      </form>
    </ChoreFormFrame>
  );
}

interface FrameProps {
  inDialog: boolean;
  heading: string;
  headingId: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  saving: boolean;
  onCancel(): void;
  /** The Sheet header's ⋯ menu; none inline. */
  tools?: ReactNode;
  /** Pinned below the Sheet's body. Inline, the form shows its own buttons instead. */
  footer: ReactNode;
  children: ReactNode;
}

/** A Sheet that stays open while the write is out, so its answer shows inside it, or a card with the heading. */
function ChoreFormFrame({ inDialog, heading, headingId, headingRef, saving, onCancel, tools, footer, children }: FrameProps) {
  const { t } = useI18n();
  if (inDialog) {
    return (
      <Sheet open onOpenChange={(open) => !open && !saving && onCancel()} title={heading} closeLabel={t("chores.sheet.close")} tools={tools} footer={footer} size="full">
        <div className="pb-4">{children}</div>
      </Sheet>
    );
  }
  return (
    <Card as="section" aria-labelledby={headingId} className="mt-4">
      <h3 id={headingId} ref={headingRef} tabIndex={-1}>
        {heading}
      </h3>
      {children}
    </Card>
  );
}

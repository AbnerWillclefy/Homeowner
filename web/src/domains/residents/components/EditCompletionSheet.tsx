import {
  Button,
  Choice,
  ChoiceGroup,
  Input,
  List,
  Row,
  Sheet,
} from "@homeowner/bedrock";
import { Check, TriangleAlert } from "lucide-react";
import { useId, useState, type FormEvent, type RefObject } from "react";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { useUndoable } from "../../../shared/undo/useUndoable";
import type { HistoryEntry, Resident } from "../api/api";
import { useCorrectCompletion } from "../hooks/useCorrectCompletion";
import {
  completionBounds,
  parsePicked,
  toLocalInput,
} from "../logic/completionTimeBounds";
import {
  correctionBody,
  residentChoiceProblem,
  undoBody,
  type CompletionFields,
} from "../logic/correction";
import { moveFailureKey, pickedProblemKey } from "../logic/moveFailures";
import { Avatar } from "./Avatar";
import { ResidentsError } from "./ResidentsError";

/**
 * Corrects a history entry's time and who did it, in a Sheet the entry's Row opens (focus returns to `returnFocusRef`).
 * The picker works in the device's zone and is bounded to now and the start of `today - 29` in the Home's zone; the
 * server decides which day that counts for. "Quem fez" lists the Home's current Residents, exactly `people` of
 * them. Saving closes the Sheet and sends at once, only the fields that changed; a toast says it and Desfazer
 * writes the old values of those fields back in one request (`undoableChange`, ADR 0029). A server refusal,
 * including Desfazer landing on a Resident who left meanwhile, is the usual error toast, and the entry shows what
 * the server has once the history is read again. iOS Safari ignores `min` and `max`, so Save checks the bounds and
 * the count itself and says a problem in the Sheet, which stays open.
 */
export function EditCompletionSheet({
  entry,
  people,
  today,
  timeZone,
  open,
  onOpenChange,
  returnFocusRef,
}: {
  entry: HistoryEntry;
  /** How many Residents the Chore takes: 1 or 2. */
  people: number;
  /** The Home's date, YYYY-MM-DD. */
  today: string;
  /** The Home's zone. */
  timeZone: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  const formId = useId();
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      returnFocusRef={returnFocusRef}
      title={t("completion.edit.title")}
      subtitle={entry.choreName}
      closeLabel={t("dayplan.task.sheet.close")}
      footer={
        <Button type="submit" form={formId} size="lg" className="w-full">
          {t("completion.edit.save")}
        </Button>
      }
    >
      {/* Mounted only while open, so the bounds, the time and the choice start fresh each time. */}
      <EditForm
        id={formId}
        entry={entry}
        people={people}
        today={today}
        timeZone={timeZone}
        onClose={() => onOpenChange(false)}
      />
    </Sheet>
  );
}

function EditForm({
  id,
  entry,
  people,
  today,
  timeZone,
  onClose,
}: {
  id: string;
  entry: HistoryEntry;
  people: number;
  today: string;
  timeZone: string;
  onClose(): void;
}) {
  const { t } = useI18n();
  const { correct } = useCorrectCompletion();
  const { undoableChange } = useUndoable();
  const { state: roster, reload } = useShell().residents;
  const [bounds] = useState(() =>
    completionBounds(new Date(), today, timeZone),
  );
  const [value, setValue] = useState(() => toLocalInput(entry.completedAt));
  // Null until a choice is made: then it is the entry's Residents who are still in the roster.
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [countProblem, setCountProblem] = useState(false);
  const before: CompletionFields = {
    completedAt: entry.completedAt,
    residentIds: entry.residents.map((resident) => resident.id),
  };
  const residents = roster.kind === "ready" ? roster.residents : null;
  const selected =
    chosen ??
    before.residentIds.filter((rid) =>
      residents?.some((resident) => resident.id === rid),
    );
  const whoId = useId();
  const whoErrorId = useId();

  function choose(next: string[]) {
    setChosen(next);
    setCountProblem(false);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const picked = parsePicked(value, bounds);
    if ("problem" in picked)
      return setProblem(pickedProblemKey(picked.problem));
    // Residents are checked and sent only once "Quem fez" was touched: a time-only change keeps them, even one who left.
    if (
      chosen !== null &&
      residentChoiceProblem(chosen.length, people) !== null
    )
      return setCountProblem(true);
    const body = correctionBody(before, {
      completedAt: picked.date.toISOString(),
      residentIds: chosen ?? before.residentIds,
    });
    onClose();
    if (body === null) return;
    let refusal: MessageKey = "completion.edit.error";
    // Both writes say why they failed in the toast's words, which are known only once the server answered.
    const write = async (sent: typeof body) => {
      const result = await correct({ id: entry.id, body: sent });
      if (result.kind !== "ok") refusal = moveFailureKey(result);
      return result;
    };
    void undoableChange({
      key: `correct-completion:${entry.id}`,
      titleKey: "completion.edit.undo.title",
      get failedKey() {
        return refusal;
      },
      // The entry changes when the history is read again, so there is nothing to show or restore here.
      apply: () => {},
      revert: () => {},
      send: () => write(body),
      sendRevert: () => write(undoBody(before, body)),
    });
  }

  return (
    <form
      id={id}
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-4 pb-4"
    >
      <Input
        label={t("completion.edit.label")}
        type="datetime-local"
        value={value}
        min={toLocalInput(bounds.min)}
        max={toLocalInput(bounds.max)}
        onChange={(event) => {
          setValue(event.target.value);
          setProblem(null);
        }}
        hint={t("completion.edit.hint")}
        error={problem === null ? undefined : t(problem)}
      />
      <div className="flex flex-col gap-2">
        <span id={whoId} className="label text-text-muted">
          {t("completion.edit.who")}
        </span>
        {roster.kind === "failed" && <ResidentsError onRetry={reload} />}
        {residents !== null && (
          <RosterChoice
            labelledBy={whoId}
            describedBy={countProblem ? whoErrorId : undefined}
            residents={residents}
            people={people}
            selected={selected}
            onChange={choose}
          />
        )}
        {/* Always in the page, so a screen reader speaks what is put into it. */}
        <div role="alert">
          {countProblem && (
            <p
              id={whoErrorId}
              className="caption m-0 flex items-start gap-1 text-danger"
            >
              <TriangleAlert aria-hidden className="size-4 shrink-0" />
              {t(
                people === 1
                  ? "completion.edit.choose.one"
                  : "completion.edit.choose.two",
              )}
            </p>
          )}
        </div>
      </div>
    </form>
  );
}

/** One person: radios, as Bedrock draws a single choice. Two: a list of checkbox rows (Bedrock has no checkbox with a face, so the row is the control). Each row has the face. */
function RosterChoice({
  labelledBy,
  describedBy,
  residents,
  people,
  selected,
  onChange,
}: {
  labelledBy: string;
  describedBy: string | undefined;
  residents: Resident[];
  people: number;
  selected: string[];
  onChange(next: string[]): void;
}) {
  const { t } = useI18n();
  const nameOf = (resident: Resident) =>
    resident.you
      ? `${resident.name} (${t("home.residents.you")})`
      : resident.name;
  if (people === 1) {
    return (
      <ChoiceGroup
        label={t("completion.edit.who")}
        value={selected[0]}
        onValueChange={(rid) => onChange([rid])}
      >
        {residents.map((resident) => (
          <Choice
            key={resident.id}
            value={resident.id}
            label={nameOf(resident)}
            leading={<Avatar resident={resident} />}
          />
        ))}
      </ChoiceGroup>
    );
  }
  return (
    // The group wraps the list, so the <ul> keeps its list role and its rows stay list items.
    <div
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
    >
      <List>
        {residents.map((resident) => {
          const on = selected.includes(resident.id);
          return (
            <Row
              key={resident.id}
              asChild
              leading={<Avatar resident={resident} />}
              title={nameOf(resident)}
              trailing={<Box checked={on} />}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() =>
                  onChange(
                    on
                      ? selected.filter((rid) => rid !== resident.id)
                      : [...selected, resident.id],
                  )
                }
              />
            </Row>
          );
        })}
      </List>
    </div>
  );
}

/** The box at the end of a Resident's row, drawn as Bedrock's Checkbox; the row's button is the control. */
function Box({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-6 shrink-0 place-items-center rounded-sm border ${checked ? "border-brand bg-brand text-on-brand" : "border-border-strong bg-surface-sunken"}`}
    >
      {checked && <Check className="size-4" strokeWidth={3} />}
    </span>
  );
}

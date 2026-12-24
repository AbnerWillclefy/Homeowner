import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Badge, Button, Card, Input } from "@homeowner/bedrock";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import type { Away, SetAwayResult, WriteResult } from "../api/api";
import { shortDate } from "../logic/awayDates";

/** The 409 codes of `PUT /me/away`, each shown by the field it is about. */
const PROBLEMS = {
  away_end_before_start: { field: "end", key: "away.error.endBeforeStart" },
  away_start_in_past: { field: "start", key: "away.error.startInPast" },
} as const satisfies Record<string, { field: "start" | "end"; key: MessageKey }>;

type Problem = keyof typeof PROBLEMS | "failed";

/**
 * Me's Away card: none, upcoming or current, edited in place with two date fields. `today` is the Home's date, so
 * "current" (it started) and the locked start never follow the device's clock. A running period keeps its start and
 * only the end changes. Save and the two quiet actions wait while a write is in flight or `offline`; a 409 shows its
 * message by its field and Save waits for the next edit (a transport failure can be retried at once). When the editor closes, or the period is cleared, focus
 * goes to the card's main action.
 */
export function AwayCard({
  away,
  today,
  offline,
  onSave,
  onClear,
}: {
  away: Away | null;
  /** The Home's date, YYYY-MM-DD. */
  today: string;
  offline: boolean;
  onSave(startsOn: string, endsOn: string): Promise<SetAwayResult>;
  onClear(): Promise<WriteResult>;
}) {
  const { t, locale } = useI18n();
  const titleId = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);
  const [restoreFocus, setRestoreFocus] = useState(0);

  // Runs after the editor's closing render, when the opener exists again.
  useEffect(() => {
    if (restoreFocus > 0) opener.current?.focus();
  }, [restoreFocus]);

  const current = away !== null && away.startsOn <= today;
  const busy = saving || offline;
  // A transport failure is not about the dates, so Save stays usable to try again.
  const blocked = problem !== null && problem !== "failed";

  function open() {
    setStart(away?.startsOn ?? today);
    setEnd(away?.endsOn ?? today);
    setProblem(null);
    setEditing(true);
  }

  function close() {
    setEditing(false);
    setProblem(null);
    setRestoreFocus((n) => n + 1);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || blocked || !start || !end) return;
    setSaving(true);
    const result = await onSave(start, end);
    setSaving(false);
    if (result.kind === "ok") close();
    else setProblem(result.kind === "away_end_before_start" || result.kind === "away_start_in_past" ? result.kind : "failed");
  }

  async function clear() {
    if (busy) return;
    setProblem(null);
    setSaving(true);
    const result = await onClear();
    setSaving(false);
    if (result.kind === "ok") setRestoreFocus((n) => n + 1);
    else setProblem("failed");
  }

  const shown = problem === null || problem === "failed" ? null : PROBLEMS[problem];

  return (
    <Card role="region" aria-labelledby={titleId}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={titleId} className="section-title m-0">{t("away.title")}</h2>
        {!editing && away !== null && (
          <Badge tone={current ? "positive" : "neutral"}>{t(current ? "away.badge.current" : "away.badge.upcoming")}</Badge>
        )}
      </div>

      {editing ? (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Input
            label={t("away.from")}
            type="date"
            value={start}
            min={current ? undefined : today}
            disabled={current}
            error={shown?.field === "start" ? t(shown.key) : undefined}
            onChange={(e) => {
              setStart(e.target.value);
              setProblem(null);
            }}
          />
          <Input
            label={t("away.to")}
            type="date"
            value={end}
            min={start || undefined}
            error={shown?.field === "end" ? t(shown.key) : undefined}
            onChange={(e) => {
              setEnd(e.target.value);
              setProblem(null);
            }}
          />
          {offline && <p className="caption m-0 text-text-muted">{t("away.offline")}</p>}
          {problem === "failed" && <p role="alert" className="caption m-0 text-danger">{t("away.saveFailed")}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="lg" className="flex-1" disabled={busy || blocked || !start || !end}>
              {t(saving ? "away.saving" : "away.save")}
            </Button>
            <Button type="button" variant="ghost" size="lg" disabled={saving} onClick={close}>
              {t("away.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className={`m-0 ${current ? "page-title" : "body text-text-muted"}`}>
            {away === null
              ? t("away.none")
              : current
                ? t("away.current", { end: shortDate(away.endsOn, locale) })
                : t("away.upcoming", { start: shortDate(away.startsOn, locale), end: shortDate(away.endsOn, locale) })}
          </p>
          {problem === "failed" && <p role="alert" className="caption m-0 text-danger">{t("away.saveFailed")}</p>}
          {/* The second action drops to its own row where the two labels do not fit; each then takes the width. px-4 lets
              both fit at 390px in pt-BR, where Me.dc.html draws them side by side. */}
          <div className="flex flex-wrap gap-2">
            <Button ref={opener} variant="secondary" size="lg" className="grow-999 px-4" disabled={busy} onClick={open}>
              {t(away === null ? "away.mark" : current ? "away.changeEnd" : "away.change")}
            </Button>
            {away !== null && (
              <Button variant="ghost" size="lg" className="grow px-4" disabled={busy} onClick={() => void clear()}>
                {t(current ? "away.end" : "away.remove")}
              </Button>
            )}
          </div>
        </>
      )}
      <p className="caption m-0 text-text-muted">{t("away.promise")}</p>
    </Card>
  );
}

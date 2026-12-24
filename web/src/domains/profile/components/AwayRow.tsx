import { useId, useState, type FormEvent } from "react";
import { Button, Input } from "@homeowner/bedrock";
import { Calendar, Check } from "lucide-react";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { SheetRow } from "../../../shared/ui/SheetRow";
import type { Away, SetAwayResult, WriteResult } from "../api/api";
import { awayCaption, isAwayNow } from "../logic/awayDates";

/** The 409 codes of `PUT /me/away`, each shown by the field it is about. */
const PROBLEMS = {
  away_end_before_start: { field: "end", key: "away.error.endBeforeStart" },
  away_start_in_past: { field: "start", key: "away.error.startInPast" },
} as const satisfies Record<string, { field: "start" | "end"; key: MessageKey }>;

type Problem = keyof typeof PROBLEMS | "failed";

/**
 * Me's Ausência row, with the caption of the period (none, scheduled, running) and the Sheet that sets, changes,
 * removes or ends it (AwaySheet.dc.html). `today` is the Home's date, so "running" and the read-only start never
 * follow the device's clock. A running period keeps its start and only the end changes. Save, Remover and Encerrar
 * wait while a write is in flight or `offline` (the row itself stays open offline) and close the Sheet when they
 * succeed; a 409 shows its message by its field and Save waits for the next edit (a failed write can be retried at
 * once and says so). What was typed stays while the Sheet is open. The Sheet cannot be dismissed mid-write.
 */
export function AwayRow({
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
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);

  const running = away !== null && isAwayNow(away, today);
  const busy = saving || offline;
  // A transport failure is not about the dates, so Save stays usable to try again.
  const blocked = problem !== null && problem !== "failed";
  const cannotSave = busy || blocked || !start || !end;

  function onOpenChange(next: boolean) {
    if (next) {
      setStart(away?.startsOn ?? today);
      setEnd(away?.endsOn ?? today);
      setProblem(null);
    }
    setOpen(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (cannotSave) return;
    setSaving(true);
    const result = await onSave(start, end);
    setSaving(false);
    if (result.kind === "ok") onOpenChange(false);
    else setProblem(result.kind === "away_end_before_start" || result.kind === "away_start_in_past" ? result.kind : "failed");
  }

  async function clear() {
    if (busy) return;
    setProblem(null);
    setSaving(true);
    const result = await onClear();
    setSaving(false);
    if (result.kind === "ok") onOpenChange(false);
    else setProblem("failed");
  }

  const shown = problem === null || problem === "failed" ? null : PROBLEMS[problem];

  return (
    <SheetRow
      icon={<RowTile icon={Calendar} />}
      title={t("away.title")}
      caption={awayCaption(away, today, t, locale)}
      subtitle={t("away.subtitle")}
      open={open}
      onOpenChange={onOpenChange}
      dismissible={!saving}
      footer={
        <>
          <Button type="submit" form={formId} size="lg" className="w-full" disabled={cannotSave}>
            <Check aria-hidden="true" />
            {t(saving ? "away.saving" : "away.save")}
          </Button>
          {away !== null && (
            <Button type="button" variant="ghost" size="lg" className="w-full" disabled={busy} onClick={() => void clear()}>
              {t(running ? "away.end" : "away.remove")}
            </Button>
          )}
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          label={t("away.from")}
          type="date"
          value={start}
          min={running ? undefined : today}
          readOnly={running}
          hint={running ? t("away.locked") : undefined}
          disabled={saving}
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
          disabled={saving}
          error={shown?.field === "end" ? t(shown.key) : undefined}
          onChange={(e) => {
            setEnd(e.target.value);
            setProblem(null);
          }}
        />
        {problem === "failed" && <p role="alert" className="caption m-0 text-danger">{t("away.saveFailed")}</p>}
        {offline && <p role="status" className="caption m-0 text-text-muted">{t("away.offline")}</p>}
        <p className="caption m-0 text-text-muted">{t("away.promise")}</p>
      </form>
    </SheetRow>
  );
}

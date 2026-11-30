import { Button } from "@homeowner/bedrock";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { useI18n } from "../../../shared/i18n";
import type { Baseline, Weekday } from "../../profile/api/api";
import { BaselineChoice } from "../../profile/components/BaselineChoice";
import { BaselineFields } from "../../profile/components/ProfileSections";
import { commonLevel } from "../../profile/logic/commonLevel";
import { WEEKDAYS } from "../../profile/api/api";

/** The Baseline question: one level for the week, and a disclosure that opens the seven days for a week that varies. */
export function BaselineStep({
  baseline,
  onPickAll,
  onSaveDay,
}: {
  baseline: Baseline;
  onPickAll(points: number): void;
  onSaveDay(day: Weekday, points: number | null): void;
}) {
  const { t } = useI18n();
  const id = useId();
  // Mixed days (some set, no one level) start open, so the saved week is not hidden behind the choice.
  const [open, setOpen] = useState(() => commonLevel(baseline) === null && WEEKDAYS.some((day) => baseline[day] !== null));
  return (
    <>
      <BaselineChoice baseline={baseline} onPick={onPickAll} />
      <Button variant="ghost" className="self-start" icon={open ? ChevronDown : ChevronRight} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {t("onboarding.baseline.varies")}
      </Button>
      {open && (
        <div id={id} className="flex flex-col gap-4">
          <BaselineFields baseline={baseline} onSave={onSaveDay} />
          <p className="caption my-0 text-text-muted">{t("onboarding.baseline.later")}</p>
        </div>
      )}
    </>
  );
}

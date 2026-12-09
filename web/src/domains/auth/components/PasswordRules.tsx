import { Circle, CircleCheck } from "lucide-react";
import type { RuleResult } from "../../../../../shared/auth/passwordPolicy";
import { ruleLabel, ruleStatus } from "../logic/ruleText";
import { useI18n } from "../../../shared/i18n";

interface Props {
  id: string;
  rules: RuleResult[];
}

/**
 * The evaluated password rules as a checklist, drawn as the design's `hm-rule`: 12/16, muted, with a circled check in
 * `positive` when met. Presentational: unmet is guidance, never an error. The check or the empty circle shows it, and a screen reader hears it in words.
 */
export function PasswordRules({ id, rules }: Props) {
  const { t } = useI18n();
  return (
    <ul id={id} className="m-0 grid list-none grid-cols-2 gap-x-2 gap-y-1 p-0">
      {rules.map((rule) => {
        const Icon = rule.met ? CircleCheck : Circle;
        return (
          <li key={rule.id} className={`caption m-0 flex items-center gap-2 ${rule.met ? "text-positive" : "text-text-muted"}`}>
            <Icon aria-hidden="true" size={16} className="shrink-0" />
            <span aria-hidden="true">{ruleLabel(t, rule)}</span>
            <span className="sr-only">{ruleStatus(t, rule)}</span>
          </li>
        );
      })}
    </ul>
  );
}

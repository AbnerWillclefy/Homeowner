import { ChoreIcon } from "@homeowner/bedrock/home";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { choreCategory } from "../../chores/logic/choreCategory";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { CHIP } from "../../../shared/ui/chip";
import type { Preference } from "../api/api";

const STATE_KEY: Record<Preference, MessageKey> = {
  neutral: "onboarding.preferences.state.neutral",
  like: "onboarding.preferences.state.like",
  dislike: "onboarding.preferences.state.dislike",
};

/**
 * One Category as a chip that cycles neutral, like, dislike on each tap (the design's `hm-chip`). Pressed once set;
 * the accessible name carries the state ("Cozinha: gosto"), and a dislike also shows dashed, so it is not colour alone.
 */
export function PreferenceChip({ id, name, preference, onTap }: { id: string; name: string; preference: Preference; onTap(): void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      aria-pressed={preference !== "neutral"}
      aria-label={t("onboarding.preferences.chip", { name, state: t(STATE_KEY[preference]) })}
      onClick={onTap}
      className={`${CHIP} ${preference === "dislike" ? "border-dashed! border-border-strong! bg-surface-hover!" : ""}`}
    >
      <ChoreIcon category={choreCategory(id)} size="sm" />
      {name}
      {preference === "like" && <ThumbsUp aria-hidden="true" size={16} />}
      {preference === "dislike" && <ThumbsDown aria-hidden="true" size={16} />}
    </button>
  );
}

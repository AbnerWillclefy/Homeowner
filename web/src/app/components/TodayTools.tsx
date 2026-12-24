import { RankButton } from "../../domains/ranks/components/RankButton";
import { MicButton } from "../../domains/voice/components/MicButton";
import { useMicHidden } from "../../domains/voice/hooks/useMicHidden";
import { recognitionCtor } from "../../domains/voice/logic/speech";
import { useShell } from "./ShellContext";

/**
 * Today's tools, in the `tools` slot of its page header: the tier chip, then the voice microphone in a 2.75rem
 * slot (the touch target, no more) that exists only where the browser has speech recognition. The chip's slot is 8.5rem
 * wide from the first frame, whatever the data, and at large text as tall as the chip's three lines and border, so filling it moves nothing (see `useRank`). The group is never wider
 * than 52% of the screen and wraps, so at the largest text size the title keeps room beside it.
 */
export function TodayTools() {
  const { rank } = useShell();
  // Set after a "service not allowed" error (Siri off in Safari): the mic stays away until the app reloads.
  const micHidden = useMicHidden();
  return (
    <div data-testid="today-tools" className="flex max-w-[52vw] flex-wrap items-center justify-end gap-2">
      <div data-slot="rank" className="@container flex min-h-[max(var(--control-lg),min(var(--spacing)*12+2px,2.5rem))] w-34 max-w-full items-center justify-end">
        <RankButton rank={rank.rank} loading={rank.loading} />
      </div>
      {recognitionCtor(window) && !micHidden && <MicButton />}
    </div>
  );
}

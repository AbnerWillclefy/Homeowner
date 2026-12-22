import { Mic } from "lucide-react";
import { useRef } from "react";
import { LazyDialog } from "../../../app/components/LazyPage";
import { lazyNamed } from "../../../app/lazyWithReload";
import { useI18n } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { useOnline } from "../../../shared/useOnline";
import { useVoice } from "../hooks/useVoice";

// Only this button is in the first load; the panel comes with the first tap.
const VoicePanel = lazyNamed(() => import("./VoicePanel"), "VoicePanel");

/** Today's header microphone. The caller shows it only where the browser has speech recognition. */
export function MicButton() {
  const { t } = useI18n();
  const voice = useVoice();
  // Voice needs the API, so the mic is away while offline; an open Sheet stays, or its actions would be lost.
  const online = useOnline();
  const mic = useRef<HTMLButtonElement>(null);
  // Read when the Sheet closes: the mic may be gone by then (offline, or voice not allowed), and the page's title stays.
  const returnFocusRef = {
    get current() {
      return mic.current ?? document.querySelector<HTMLElement>("h1");
    },
  };
  return (
    <>
      {online && (
        <div data-slot="voice" className="flex h-11 min-w-11 items-center justify-end">
          <Button ref={mic} variant="secondary" icon aria-label={t("voice.mic")} onClick={voice.open}>
            <Mic aria-hidden="true" size={20} />
          </Button>
        </div>
      )}
      {voice.isOpen && (
        <LazyDialog>
          <VoicePanel voice={voice} returnFocusRef={returnFocusRef} />
        </LazyDialog>
      )}
    </>
  );
}

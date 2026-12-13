import { Switch } from "@homeowner/bedrock";
import { Mic } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { readVoiceConfirm, writeVoiceConfirm } from "../../../shared/voice/confirmSetting";
import { useMicHidden } from "../../voice/hooks/useMicHidden";
import { recognitionCtor } from "../../voice/logic/speech";

/**
 * Me's "Confirm voice actions" row: on, voice actions wait for Confirm instead of a timer (WCAG 2.2.1). It is a
 * per-device choice kept in localStorage, applies at once and is undone by switching it back, so there is no toast.
 * It shows only where the microphone does.
 */
export function VoiceConfirmRow() {
  const { t } = useI18n();
  const micHidden = useMicHidden();
  const [on, setOn] = useState(readVoiceConfirm);
  if (micHidden || !recognitionCtor(window)) return null;
  return (
    <li data-slot="row" className="m-0 px-4">
      <Switch
        label={t("settings.voiceConfirm.label")}
        caption={t("settings.voiceConfirm.caption")}
        leading={<RowTile icon={Mic} />}
        checked={on}
        onCheckedChange={(next) => {
          writeVoiceConfirm(next);
          setOn(next);
        }}
      />
    </li>
  );
}

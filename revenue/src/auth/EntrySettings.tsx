import { ChevronDown } from "lucide-react";
import { useI18n } from "../shared/i18n/I18nProvider";
import { Preferences } from "../shared/Preferences";

/** Language and theme on sign-in and sign-up, folded under "Configurações" so they stay out of the form's way. */
export function EntrySettings() {
  const { t } = useI18n();
  return (
    <details className="group w-full text-start">
      <summary className="body-strong mx-auto flex min-h-control-lg w-fit cursor-pointer list-none items-center gap-2 rounded-md text-text-muted outline-none focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
        {t("auth.settings")}
        <ChevronDown aria-hidden className="size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180" />
      </summary>
      <div className="pt-2">
        <Preferences rows />
      </div>
    </details>
  );
}

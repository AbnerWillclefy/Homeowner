import { ChevronDown } from "lucide-react";
import { SegmentedControl } from "@homeowner/bedrock";
import { isLocale, LANGUAGE_NAME, LOCALES, useI18n } from "../../../shared/i18n";
import { THEME_CHOICES, isThemeChoice, useTheme } from "../../../shared/theme";

/**
 * Language and appearance on sign-in and sign-up, folded under "Configurações" so they stay out of the form's way.
 * A pick applies at once and is stored, as in Me › Aparência e idioma (no undo toast: nothing is sent).
 */
export function EntrySettings() {
  const { t, locale, setLocale } = useI18n();
  const { choice, setChoice } = useTheme();
  return (
    <details className="group w-full text-start">
      <summary className="body-strong mx-auto flex min-h-control-lg w-fit cursor-pointer list-none items-center gap-2 rounded-md text-text-muted outline-none focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
        {t("auth.settings")}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 pt-2">
        <SegmentedControl
          block
          label={t("settings.appearance.label")}
          options={THEME_CHOICES.map((value) => ({ value, label: t(`settings.appearance.${value}`) }))}
          value={choice}
          onValueChange={(next) => isThemeChoice(next) && setChoice(next)}
        />
        <SegmentedControl
          block
          label={t("settings.language.label")}
          options={LOCALES.map((tag) => ({ value: tag, label: LANGUAGE_NAME[tag] }))}
          value={locale}
          onValueChange={(next) => isLocale(next) && setLocale(next)}
        />
      </div>
    </details>
  );
}

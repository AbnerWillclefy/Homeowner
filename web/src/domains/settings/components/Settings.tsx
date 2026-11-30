import { SegmentedControl } from "@homeowner/bedrock";
import { SunMoon } from "lucide-react";
import type { ReactNode } from "react";
import { RowTile } from "../../../shared/ui/RowTile";
import { SheetRow } from "../../../shared/ui/SheetRow";
import { useUndoable } from "../../../shared/undo/useUndoable";
import { isLocale, LANGUAGE_NAME, LOCALES, useI18n, type MessageKey } from "../../../shared/i18n";
import { THEME_CHOICES, isThemeChoice, useTheme, type ThemeChoice } from "../../../shared/theme";

const CHOICE_KEY: Record<ThemeChoice, MessageKey> = {
  system: "settings.appearance.system",
  light: "settings.appearance.light",
  dark: "settings.appearance.dark",
};

const LOCAL_OK = () => Promise.resolve({ kind: "ok" });

/** One setting of the Sheet: its label, the control, and a line under it. */
function Choice({ label, caption, children }: { label: string; caption?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span aria-hidden="true" className="label text-text-muted">
        {label}
      </span>
      {children}
      {caption && <span className="caption text-text-muted">{caption}</span>}
    </div>
  );
}

/**
 * Appearance and Language as one row of Me that opens a Sheet. Both choices apply at once and are local
 * (`homeowner.theme` and the stored language), so there is no request and nothing can fail; each one's toast
 * offers Desfazer, which writes the old choice back.
 */
export function AppearanceRow() {
  const { t, locale, setLocale } = useI18n();
  const { choice, setChoice } = useTheme();
  const { undoableChange } = useUndoable();
  function pickTheme(next: string) {
    if (!isThemeChoice(next) || next === choice) return;
    const before = choice;
    void undoableChange({
      key: "setting:theme",
      titleKey: "profile.saved",
      failedKey: "profile.saveFailed",
      apply: () => setChoice(next),
      revert: () => setChoice(before),
      send: LOCAL_OK,
      sendRevert: LOCAL_OK,
    });
  }
  function pickLanguage(next: string) {
    if (!isLocale(next) || next === locale) return;
    const before = locale;
    void undoableChange({
      key: "setting:language",
      titleKey: "profile.saved",
      failedKey: "profile.saveFailed",
      apply: () => setLocale(next),
      revert: () => setLocale(before),
      send: LOCAL_OK,
      sendRevert: LOCAL_OK,
    });
  }
  return (
    <SheetRow
      icon={<RowTile icon={SunMoon} />}
      title={t("settings.appearanceLanguage.label")}
      caption={`${t(CHOICE_KEY[choice])} · ${LANGUAGE_NAME[locale]}`}
    >
      <div className="flex flex-col gap-4 pb-4">
        <Choice label={t("settings.appearance.label")} caption={t("settings.appearance.caption")}>
          <SegmentedControl
            block
            label={t("settings.appearance.label")}
            options={THEME_CHOICES.map((value) => ({ value, label: t(CHOICE_KEY[value]) }))}
            value={choice}
            onValueChange={pickTheme}
          />
        </Choice>
        <Choice label={t("settings.language.label")}>
          <SegmentedControl
            block
            label={t("settings.language.label")}
            options={LOCALES.map((tag) => ({ value: tag, label: LANGUAGE_NAME[tag] }))}
            value={locale}
            onValueChange={pickLanguage}
          />
        </Choice>
        <span className="caption text-text-muted">{t("settings.language.caption")}</span>
      </div>
    </SheetRow>
  );
}

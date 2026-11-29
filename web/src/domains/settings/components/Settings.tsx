import { SegmentedControl } from "@homeowner/bedrock";
import { Settings2, SunMoon } from "lucide-react";
import type { ReactNode } from "react";
import { RowTile } from "../../../shared/ui/RowTile";
import { SheetRow } from "../../../shared/ui/SheetRow";
import { useUndoable } from "../../../shared/undo/useUndoable";
import { SectionCard } from "../../../shared/ui/SectionCard";
import { isLocale, LANGUAGE_NAME, LOCALES, useI18n, type MessageKey } from "../../../shared/i18n";
import { THEME_CHOICES, isThemeChoice, useTheme, type ThemeChoice } from "../../../shared/theme";

const CHOICE_KEY: Record<ThemeChoice, MessageKey> = {
  system: "settings.appearance.system",
  light: "settings.appearance.light",
  dark: "settings.appearance.dark",
};

// A select inside a row sizes to its options, not to the whole width.
const IN_ROW = "mt-0 w-auto max-w-full";

// A setting's name on the left and its select on the right, wrapping under it when the text is large.
const ROW = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3";

function AppearanceSelect({ className }: { className?: string }) {
  const { t } = useI18n();
  const { choice, setChoice } = useTheme();
  return (
    <select
      id="settings-appearance"
      className={className}
      value={choice}
      onChange={(event) => {
        if (isThemeChoice(event.target.value)) setChoice(event.target.value);
      }}
    >
      {THEME_CHOICES.map((value) => (
        <option key={value} value={value}>
          {t(CHOICE_KEY[value])}
        </option>
      ))}
    </select>
  );
}

function LanguageSelect({ className }: { className?: string }) {
  const { locale, setLocale } = useI18n();
  return (
    <select
      id="settings-language"
      className={className}
      value={locale}
      onChange={(event) => {
        if (isLocale(event.target.value)) setLocale(event.target.value);
      }}
    >
      {LOCALES.map((tag) => (
        <option key={tag} value={tag} lang={tag}>
          {LANGUAGE_NAME[tag]}
        </option>
      ))}
    </select>
  );
}

/** The Appearance control: one labelled native select, no heading or card, so any layout can place it. */
export function AppearanceSetting() {
  const { t } = useI18n();
  return (
    <div>
      <label htmlFor="settings-appearance">{t("settings.appearance.label")}</label>
      <AppearanceSelect />
    </div>
  );
}

/** The Language control: one labelled native select, no heading or card. */
export function LanguageSetting() {
  const { t } = useI18n();
  return (
    <div>
      <label htmlFor="settings-language">{t("settings.language.label")}</label>
      <LanguageSelect />
    </div>
  );
}

/**
 * Both settings under one Settings heading, for the onboarding screens. The signed-out screens use
 * `SettingsCard` instead; the Me tab uses `AppearanceRow`.
 */
export function Settings() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="settings-heading">
      <h2 id="settings-heading">{t("settings.heading")}</h2>
      <AppearanceSetting />
      <LanguageSetting />
    </section>
  );
}

/** Appearance and Language on the signed-out screens: one titled card, a row each, the name on the left as its label. */
export function SettingsCard({ headingLevel }: { headingLevel?: 3 | 4 }) {
  const { t } = useI18n();
  return (
    <SectionCard id="settings-card-heading" icon={Settings2} title={t("settings.heading")} headingLevel={headingLevel}>
      <div className="flex flex-col divide-y divide-border/30">
        <div className={ROW}>
          <label htmlFor="settings-appearance" className="mt-0">
            {t("settings.appearance.label")}
          </label>
          <AppearanceSelect className={IN_ROW} />
        </div>
        <div className={ROW}>
          <label htmlFor="settings-language" className="mt-0">
            {t("settings.language.label")}
          </label>
          <LanguageSelect className={IN_ROW} />
        </div>
      </div>
    </SectionCard>
  );
}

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

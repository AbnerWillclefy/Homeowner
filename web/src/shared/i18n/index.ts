// The only import path for the rest of the app.
export { I18nProvider } from "./I18nProvider";
export { useI18n } from "./useI18n";
export { isLocale, LOCALES, type Locale } from "./locales";
/** @internal used only by tests or e2e/ */
export { DEFAULT_LOCALE } from "./locales";
export { LANGUAGE_NAME } from "./languageNames";
/** @internal used only by tests or e2e/ */
export { LOCALE_STORAGE_KEY } from "./localeStorage";
/** @internal used only by tests or e2e/ */
export { resolveLocale } from "./resolveLocale";
export type { MessageKey } from "./catalogs/en-US";
export type { Translate } from "./context";

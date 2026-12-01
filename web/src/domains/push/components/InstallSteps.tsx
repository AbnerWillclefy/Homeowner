import { useI18n } from "../../../shared/i18n";
import { INSTALL_STEP_KEYS } from "../logic/installStepKeys";

/** The iPhone Add to Home Screen steps. Onboarding supplies its own heading, so it turns this one off. */
export function InstallSteps({ showHeading = true }: { showHeading?: boolean }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby={showHeading ? "install-heading" : undefined}>
      {showHeading && <h2 id="install-heading">{t("install.heading")}</h2>}
      <ol className="m-0 flex list-decimal flex-col gap-2 ps-5 leading-normal">
        {INSTALL_STEP_KEYS.map((key) => (
          <li key={key} className="m-0">{t(key)}</li>
        ))}
      </ol>
    </section>
  );
}

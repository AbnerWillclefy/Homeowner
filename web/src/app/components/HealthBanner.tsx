import { useI18n } from "../../shared/i18n";
import { Button } from "../../shared/ui/Button";
import { bannerFor } from "../logic/bannerFor";
import { useHealthStatus } from "./HealthProvider";

/** A slim banner with Retry, shown only when the API is unavailable or unreachable. It reads the one shared check, which also re-runs when the browser comes back online; a successful read clears `unreachable`. The Guard's retry screen leaves it out (`PageFrame banner={false}`). */
export function HealthBanner() {
  const { t } = useI18n();
  const { state, retry } = useHealthStatus();
  const key = bannerFor(state);
  if (key === null) return null;
  return (
    <div
      role="status"
      data-state={state.kind}
      className="my-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border-strong bg-surface-raised px-3 py-1 text-sm"
    >
      <p className="my-1 min-w-0 flex-1">{t(key)}</p>
      <Button variant="secondary" className="my-1" onClick={retry}>
        {t("health.retry")}
      </Button>
    </div>
  );
}

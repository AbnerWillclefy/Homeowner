import { useParams } from "react-router";
import type { Home } from "../../../domains/home/api/api";
import { HomeGate } from "../../../domains/home/components/HomeGate";
import { ResidentPage } from "../../../domains/residents/components/ResidentPage";
import { ResidentPageSkeleton } from "../../../domains/residents/components/ResidentPageSkeleton";
import { useI18n } from "../../../shared/i18n";
import { useShell } from "../ShellContext";
import { BackLink } from "../../../shared/ui/BackLink";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { HOME_PATH } from "../../logic/routes";

/**
 * A housemate's page, nested under the Home tab. The back link is outside the Home gate so it is there while the
 * Home loads and when it fails. The id comes from the address; the route always has one.
 */
export function ResidentRoute() {
  const { t } = useI18n();
  const { id } = useParams();
  const { home } = useShell();
  // The Home's name while it is known; the stand-in before it loads and for a Home with no name.
  const homeName = home.state.kind === "ready" ? home.state.home.name : "";
  if (id === undefined) return null;
  return (
    <PageLoading message={t("resident.loading")}>
      <div className="pt-6 pb-6">
        <BackLink to={HOME_PATH} label={homeName || t("resident.back")} />
        <HomeGate skeleton={<ResidentPageSkeleton />}>{(current: Home) => <ResidentPage id={id} timeZone={current.timezone} />}</HomeGate>
      </div>
    </PageLoading>
  );
}

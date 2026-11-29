import type { Home } from "../../../domains/home/api/api";
import { HomeGate } from "../../../domains/home/components/HomeGate";
import { MyCompletionsPage } from "../../../domains/residents/components/MyCompletionsPage";
import { CompletionDaysSkeleton } from "../../../domains/residents/components/ResidentPageSkeleton";
import { useI18n } from "../../../shared/i18n";
import { BackLink } from "../../../shared/ui/BackLink";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { ME_COMPLETIONS_ROW_ID } from "../../logic/meRows";
import { ME_PATH } from "../../logic/routes";

/** Minhas conclusões, under the Me tab. The back link is outside the Home gate so it is there while the Home loads and when it fails. */
export function MeCompletionsRoute() {
  const { t } = useI18n();
  return (
    <PageLoading message={t("me.completions.loading")}>
      <BackLink to={ME_PATH} label={t("nav.me")} focusId={ME_COMPLETIONS_ROW_ID} />
      <HomeGate skeleton={<CompletionDaysSkeleton />}>{(home: Home) => <MyCompletionsPage timeZone={home.timezone} />}</HomeGate>
    </PageLoading>
  );
}

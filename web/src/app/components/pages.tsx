import { HomeDay } from "../../domains/home/components/HomeDay";
import { HomeGate } from "../../domains/home/components/HomeGate";
import { TodaySkeleton } from "../../domains/home/components/HomeSkeleton";
import { useI18n } from "../../shared/i18n";
import { PageLoading } from "../../shared/ui/PageLoading";

/**
 * Today: the Day Plan. It stays in the main bundle with the sign-in path; every other screen is
 * its own module under `pages/`, loaded on demand (see AppRoutes).
 */
export function TodayPage() {
  const { t } = useI18n();
  return (
    <PageLoading message={t("dayplan.loading")}>
      <HomeGate reserve skeleton={<TodaySkeleton />}>{() => <HomeDay />}</HomeGate>
    </PageLoading>
  );
}

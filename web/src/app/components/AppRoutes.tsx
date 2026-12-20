import { Navigate, Route, Routes } from "react-router";
import { ChoresPageSkeleton, HomeSkeleton } from "../../domains/home/components/HomeSkeleton";
import { lazyNamed } from "../lazyWithReload";
import { AuthLayout } from "./AuthLayout";
import { ConfirmPage, ForgotPasswordPage, InvitePage, SignInPage, SignUpPage } from "./AuthPages";
import { Guard } from "./Guard";
import { LazyPage } from "./LazyPage";
import { InsightHistoryFallback, MeEditFallback, MeFallback, NicknameFallback, RankingFallback, ResidentFallback } from "./lazyFallbacks";
import { TodayPage } from "./pages";
import { CHORES_CATALOG_PATH, CHORES_PATH, CONFIRM_PATH, FORGOT_PASSWORD_PATH, HOME_PATH, INVITE_PATH, ME_EDIT_PATH, ME_INSIGHTS_PATH, ME_PATH, NICKNAME_PATH, RANKING_PATH, RESIDENT_PATH, SIGN_IN_PATH, SIGN_UP_PATH, TODAY_PATH, WELCOME_PREFIX } from "../logic/routes";
import { Shell } from "./Shell";
import { WelcomeLayout } from "./WelcomeLayout";

// Every screen but Today loads on demand. Declared at module level: a lazy() inside a component would be a new
// component type on every render and remount the screen.
const ChoresPage = lazyNamed(() => import("./pages/ChoresPage"), "ChoresPage");
const CatalogPage = lazyNamed(() => import("../../domains/catalog/components/CatalogPage"), "CatalogPage");
const HomePage = lazyNamed(() => import("./pages/HomePage"), "HomePage");
const ResidentRoute = lazyNamed(() => import("./pages/ResidentRoute"), "ResidentRoute");
const MePage = lazyNamed(() => import("./pages/MePage"), "MePage");
const InsightHistory = lazyNamed(() => import("../../domains/insight/components/InsightHistory"), "InsightHistory");
const RankingPage = lazyNamed(() => import("../../domains/ranks/components/RankingPage"), "RankingPage");
const NicknamePage = lazyNamed(() => import("../../domains/ranks/components/NicknamePage"), "NicknamePage");
const MeEdit = lazyNamed(() => import("../../domains/profile/components/MeEdit"), "MeEdit");

/**
 * Every route sits under the Guard, which decides where the person may be (see resolveRoute). The catch-all
 * renders nothing: the guard redirects any unknown path before it is reached, so there is never a blank screen.
 *
 * Each lazy screen has its own LazyPage with its own key (see LazyPage for why), whose fallback is that page's
 * skeleton.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Guard />}>
        <Route element={<AuthLayout />}>
          <Route path={SIGN_IN_PATH} element={<SignInPage />} />
          <Route path={SIGN_UP_PATH} element={<SignUpPage />} />
          <Route path={CONFIRM_PATH} element={<ConfirmPage />} />
          <Route path={FORGOT_PASSWORD_PATH} element={<ForgotPasswordPage />} />
          <Route path={INVITE_PATH} element={<InvitePage />} />
        </Route>
        <Route path={`${WELCOME_PREFIX}/*`} element={<WelcomeLayout />} />
        <Route element={<Shell />}>
          <Route path={TODAY_PATH} element={<TodayPage />} />
          <Route
            path={CHORES_PATH}
            element={
              <LazyPage key="chores" message="chores.loading" skeleton={<ChoresPageSkeleton />}>
                <ChoresPage />
              </LazyPage>
            }
          />
          <Route
            path={CHORES_CATALOG_PATH}
            element={
              <LazyPage key="catalog" message="chores.loading" skeleton={<ChoresPageSkeleton />}>
                <CatalogPage />
              </LazyPage>
            }
          />
          <Route
            path={HOME_PATH}
            element={
              <LazyPage key="home" message="home.loading" skeleton={<HomeSkeleton />}>
                <HomePage />
              </LazyPage>
            }
          />
          <Route
            path={RESIDENT_PATH}
            element={
              <LazyPage key="resident" message="resident.loading" skeleton={<ResidentFallback />}>
                <ResidentRoute />
              </LazyPage>
            }
          />
          <Route
            path={ME_PATH}
            element={
              <LazyPage key="me" message="profile.loading" skeleton={<MeFallback />}>
                <MePage />
              </LazyPage>
            }
          />
          <Route
            path={ME_EDIT_PATH}
            element={
              <LazyPage key="me-edit" message="profile.loading" skeleton={<MeEditFallback />}>
                <MeEdit />
              </LazyPage>
            }
          />
          <Route
            path={RANKING_PATH}
            element={
              <LazyPage key="ranking" message="ranking.loading" skeleton={<RankingFallback />}>
                <RankingPage />
              </LazyPage>
            }
          />
          <Route
            path={NICKNAME_PATH}
            element={
              <LazyPage key="nickname" message="profile.loading" skeleton={<NicknameFallback />}>
                <NicknamePage />
              </LazyPage>
            }
          />
          <Route
            path={ME_INSIGHTS_PATH}
            element={
              <LazyPage key="me-insights" message="insight.loading" skeleton={<InsightHistoryFallback />}>
                <InsightHistory />
              </LazyPage>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to={TODAY_PATH} replace />} />
      </Route>
    </Routes>
  );
}

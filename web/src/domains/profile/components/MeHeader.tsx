import { Pencil } from "lucide-react";
import { Link } from "react-router";
import { useShell } from "../../../app/components/ShellContext";
import { ME_HEADER_LINK_ID } from "../../../app/logic/meRows";
import { ME_EDIT_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { PageFetchingSlot, useReportFetching, useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { MeHeaderSkeleton, ROW } from "./MeHeaderSkeleton";
import { MeLoadFailed } from "./MeLoadFailed";
import { Avatar } from "../../residents/components/Avatar";
import type { Me } from "../../auth/api/meApi";
import type { Tier } from "../../ranks/api/api";
import { TIER_KEY } from "../../ranks/logic/tierKey";

// Wraps at large text only, as Bedrock's Row does; there an ellipsis would leave the name a letter or two.
const ONE_LINE = "truncate max-[20em]:whitespace-normal max-[20em]:wrap-anywhere @max-[12rem]:whitespace-normal @max-[12rem]:wrap-anywhere";

/**
 * The person's own row: Avatar in its tier frame, name (the page's `h1`) and email, and a pencil, all one link to the edit screen.
 * The pencil is decoration: the link's name carries the name, the email and where it goes. The page's one
 * refresh indicator sits at the end of the row, out of the layout.
 */
function Loaded({ me, tier }: { me: Me; tier: Tier | null }) {
  const { t } = useI18n();
  return (
    <div className="@container relative">
      <Link id={ME_HEADER_LINK_ID} to={ME_EDIT_PATH} className={`${ROW} rounded-md text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`}>
        <Avatar size="lg" resident={me} tier={tier} />
        <span className="flex min-w-0 flex-1 flex-col">
          <h1 className={`page-title my-0 ${ONE_LINE}`}>{me.name}</h1>
          {tier && <span className="sr-only">{t("rank.emblem", { tier: t(TIER_KEY[tier]) })}</span>}
          <span className={`body text-text-muted ${ONE_LINE}`}>{me.email}</span>
        </span>
        {/* The name comes from the visible text plus this, so a label never drifts from what is shown (axe label-content-name-mismatch). */}
        <span className="sr-only">{t("me.header.link")}</span>
        <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-hover">
          <Pencil size={16} />
        </span>
      </Link>
      <span className="absolute end-0 top-0">
        <PageFetchingSlot />
      </span>
    </div>
  );
}

/**
 * The top of Me: the person first. While `GET /me` loads there is a skeleton of the same size (after 300ms, like
 * the other sections), and when it fails an inline message with Retry; the rows below never wait on it. Both keep an
 * `sr-only` `h1`, because the name is the page's title and the page always has one.
 */
export function MeHeader() {
  const { t } = useI18n();
  const { me, rank } = useShell();
  const loading = me.state.kind === "loading";
  const showSkeleton = useReportFirstLoad(loading);
  useReportFetching(me.refreshing);

  return (
    <div>
      {me.state.kind !== "ready" && <h1 className="sr-only">{t("me.heading")}</h1>}
      {loading && <MeHeaderSkeleton showBars={showSkeleton} />}
      {me.state.kind === "ready" && <Loaded me={me.state.me} tier={rank.rank?.tier ?? null} />}
      {me.state.kind === "failed" && <MeLoadFailed className="items-start pb-4" />}
    </div>
  );
}

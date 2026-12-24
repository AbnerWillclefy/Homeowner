import { useEffect, useRef } from "react";
import { CircleX, House, Lock, LogOut, TriangleAlert, type LucideIcon } from "lucide-react";
import { Banner, Button, Sheet, Skeleton } from "@homeowner/bedrock";
import { useI18n } from "../../../shared/i18n";
import { useJoinInvite, type JoinOutcome } from "../hooks/useJoinInvite";
import { joinView, type JoinView } from "../logic/joinView";

const TILES: Record<JoinView["tile"], { icon: LucideIcon; tone: string }> = {
  home: { icon: House, tone: "bg-brand-soft text-brand" },
  leave: { icon: LogOut, tone: "bg-danger-soft text-danger" },
  problem: { icon: TriangleAlert, tone: "bg-surface-hover text-text-muted" },
  dead: { icon: CircleX, tone: "bg-surface-hover text-text-muted" },
  lock: { icon: Lock, tone: "bg-surface-hover text-text-muted" },
};

interface Props {
  token: string;
  /** Forget the Invite without joining. Escape, a tap outside and a drag down do the same. */
  onDismiss(): void;
  /** The Invite is spent (joined) or pointless (already in that Home). */
  onFinished(outcome: JoinOutcome): void;
}

/**
 * A Sheet over Today for a signed-in person with a pending Invite: a Join button, or, when they already live in
 * another Home, the warning that joining means leaving it, or, in the Invite's own Home, that they live there. One
 * Sheet for every state (JoinInvite.dc.html), which
 * cannot be dismissed while the join is being sent.
 */
export function JoinInvite({ token, onDismiss, onFinished }: Props) {
  const { t } = useI18n();
  const { state, join, reload } = useJoinInvite(token, onFinished);
  const view = joinView(state);
  const titleRef = useRef<HTMLHeadingElement>(null);

  // The Sheet's content changes in place: focus its title so the warning, "already live here", a dead Invite and a failed load are announced.
  useEffect(() => {
    if (state.kind === "warn" || state.kind === "already-here" || state.kind === "dead" || state.kind === "load-failed") titleRef.current?.focus();
  }, [state.kind]);

  const { icon: Icon, tone } = TILES[view.tile];
  const run = {
    join: () => void join(false),
    leave: () => void join(true),
    reload,
    dismiss: onDismiss,
  };

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onDismiss()}
      title={t(view.title)}
      titleRef={titleRef}
      subtitle={view.body && t(view.body)}
      closeLabel={t("invite.join.close")}
      closeButton={false}
      dismissible={!view.busy}
      headerLayout="stacked"
      leading={
        <span aria-hidden className={`grid size-14 shrink-0 place-items-center rounded-md ${tone}`}>
          <Icon className="size-5" />
        </span>
      }
      footer={
        <>
          {view.primary && (
            <Button size="lg" variant={view.tile === "leave" ? "danger" : "primary"} loading={view.busy} onClick={run[view.primary.action]}>
              {t(view.primary.label)}
            </Button>
          )}
          {view.second && (
            <Button size="lg" variant={view.second.variant} disabled={view.busy} onClick={onDismiss}>
              {t(view.second.label)}
            </Button>
          )}
        </>
      }
    >
      {/* The padding is JoinInvite.dc.html's: 24px from the body to the buttons, and above the skeleton too. */}
      {state.kind === "loading" ? (
        <div role="status" className="flex flex-col gap-2 py-2">
          <span className="sr-only">{t(view.title)}</span>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      ) : (
        view.failure && (
          <div className="pb-2">
            <Banner tone="danger" icon={TriangleAlert}>{t(view.failure)}</Banner>
          </div>
        )
      )}
    </Sheet>
  );
}

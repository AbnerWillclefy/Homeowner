import { Banner, Button, Dialog } from "@homeowner/bedrock";
import { Check, WifiOff } from "lucide-react";
import { useEffect, useRef, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { CHORES_PATH } from "../../../app/logic/routes";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { BackLink } from "../../../shared/ui/BackLink";
import { useOnline } from "../../../shared/useOnline";
import { useChores } from "../../chores/hooks/useChores";
import { useCatalogFlow, type SaveStatus, type SuggestStatus } from "../hooks/useCatalogFlow";
import { checkedItems } from "../logic/review";
import { joinNames } from "../logic/name";
import { Questionnaire } from "./Questionnaire";
import { ReviewList } from "./ReviewList";

const SUGGEST_FAILURE_KEY = {
  offline: "catalog.questions.offline",
  error: "catalog.questions.error",
  "not-signed-in": "chores.notSignedIn",
} as const satisfies Record<Extract<SuggestStatus, { kind: "failed" }>["reason"], MessageKey>;

const SAVE_FAILURE_KEY = {
  offline: "catalog.save.offline",
  error: "catalog.save.error",
  "not-signed-in": "chores.notSignedIn",
} as const satisfies Record<Extract<SaveStatus, { kind: "failed" }>["reason"], MessageKey>;

// Fills the screen inside the frame's safe-area padding (no tab bar here), so the actions sit at the foot.
const SCREEN = "flex min-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col";

// The buttons are at the foot of a long page, so a banner stays in view while it scrolls. At the top it sits where the artboards draw it.
const BANNER = "sticky top-[calc(env(safe-area-inset-top)+0.5rem)] z-(--z-sticky)";

/**
 * The Catalog as a page under Chores: the questions, then the suggested Chores to review. Saving creates each checked
 * Chore one by one. If some fail, the page stays on the review with only those, says which, and "Tentar de novo" sends
 * just them: the Chores that saved are already in the list. Without a Home there is nothing to suggest for, so it goes to Chores.
 */
export function CatalogPage() {
  const { home } = useShell();
  if (home.state.kind === "loading") return null;
  if (home.state.kind !== "ready") return <Navigate to={CHORES_PATH} replace />;
  return <CatalogSteps />;
}

function CatalogSteps() {
  const { t, locale } = useI18n();
  const online = useOnline();
  const { state, upsert } = useChores();
  const flow = useCatalogFlow({ onCreated: upsert, existing: state.kind === "ready" ? state.chores : [] });
  const { step, suggest, save } = flow;
  // What opened the Catalog, so Chores puts focus back on it (see `useFocusFromState`).
  const focusId = (useLocation().state as { focusId?: string } | null)?.focusId;
  const toChores = { to: CHORES_PATH, focusId };
  const working = suggest.kind === "working";
  const saving = save.kind === "saving";
  const kept = checkedItems(flow.items);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const savedRef = useRef<HTMLAnchorElement>(null);
  const arrived = useRef(false);
  // Each step replaces the last, so move the reader to the new h1 (not on the very first render).
  useEffect(() => {
    if (arrived.current) headingRef.current?.focus();
    arrived.current = true;
  }, [step]);
  // The button that saved is replaced by the link to the list.
  useEffect(() => {
    if (save.kind === "saved") savedRef.current?.focus();
  }, [save.kind]);

  const onQuestions = (event: FormEvent) => {
    event.preventDefault();
    flow.continueFromQuestions();
  };

  if (step === "questions") {
    return (
      <div className={SCREEN}>
        <BackLink {...toChores} label={t("chores.heading")} />
        <form onSubmit={onQuestions} noValidate className="flex flex-1 flex-col gap-6 pt-4 pb-8">
          <div className="flex flex-col gap-1">
            <h1 ref={headingRef} tabIndex={-1} className="page-title my-0">
              {t("catalog.questions.heading")}
            </h1>
            <p className="body my-0 text-text-muted">{t("catalog.questions.lead")}</p>
          </div>
          {suggest.kind === "failed" && suggest.reason === "offline" && (
            <Banner className={BANNER} tone="warning" icon={WifiOff}>
              {t("catalog.questions.offline")}
            </Banner>
          )}
          {suggest.kind === "failed" && suggest.reason !== "offline" && <Banner className={BANNER} tone="danger">{t(SUGGEST_FAILURE_KEY[suggest.reason])}</Banner>}
          {suggest.kind === "invalid" && <Banner className={BANNER} tone="danger">{t("catalog.questions.invalid")}</Banner>}
          <Questionnaire
            idPrefix="catalog-questions"
            value={flow.answers}
            onChange={flow.setAnswers}
            errors={suggest.kind === "invalid" ? suggest.fields : {}}
            disabled={working}
          />
          <div className="mt-auto flex flex-col gap-2">
            <Button ref={submitRef} type="submit" size="lg" className="w-full" loading={working}>
              {t("catalog.questions.submit")}
            </Button>
            <Button asChild variant="ghost" size="lg" className="w-full">
              <Link to={CHORES_PATH} state={focusId === undefined ? undefined : { focusId }}>
                {t("catalog.questions.skip")}
              </Link>
            </Button>
          </div>
        </form>
        <Dialog
          open={suggest.kind === "confirming"}
          onOpenChange={(open) => !open && flow.cancelRegenerate()}
          returnFocusRef={submitRef}
          title={t("catalog.regenerate.title")}
          description={t("catalog.regenerate.prompt")}
          cancelLabel={t("catalog.regenerate.cancel")}
          confirmLabel={t("catalog.regenerate.confirm")}
          layout="stacked"
          // Passing `pending` hands closing to the caller: the confirm itself closes it, through the flow's status.
          pending={false}
          onConfirm={flow.confirmRegenerate}
        />
      </div>
    );
  }

  const retrying = save.kind === "partial" || save.kind === "failed" || save.kind === "refused";
  const refusedKept = kept.some((item) => flow.itemErrors[item.key] !== undefined);
  const offline = !online || (save.kind === "failed" && save.reason === "offline");

  return (
    <div className={SCREEN}>
      {flow.committed ? (
        <BackLink {...toChores} label={t("chores.heading")} />
      ) : (
        <BackLink onBack={() => flow.setStep("questions")} label={t("catalog.review.back")} />
      )}
      <div className="flex flex-1 flex-col gap-4 pt-4 pb-6">
        <div className="flex flex-col gap-1">
          <h1 ref={headingRef} tabIndex={-1} className="page-title my-0">
            {t("catalog.review.heading")}
          </h1>
          <p className="body my-0 text-text-muted">{t("catalog.review.lead")}</p>
        </div>
        {/* One sticky block: two banners can show at once, and each stuck on its own would cover the other. Capped, since a partial save names every Chore left. */}
        <div className={`${BANNER} flex max-h-[40dvh] flex-col gap-4 overflow-y-auto *:shrink-0 empty:hidden`}>
          {offline && save.kind !== "saved" && (
            <Banner tone="warning" icon={WifiOff}>
              {t("catalog.save.offline")}
            </Banner>
          )}
          {save.kind === "failed" && save.reason !== "offline" && <Banner tone="danger">{t(SAVE_FAILURE_KEY[save.reason])}</Banner>}
          {save.kind === "partial" && (
            <Banner tone="danger">{t("catalog.save.partial", { saved: save.saved, count: save.names.length, names: joinNames(save.names, locale) })}</Banner>
          )}
          {save.kind === "refused" && refusedKept && <Banner tone="danger">{t("catalog.save.refused")}</Banner>}
        </div>
        <ReviewList items={flow.items} errors={flow.itemErrors} tooMany={false} onChange={flow.changeItems} disabled={saving || save.kind === "saved"} />
      </div>
      <div className="sticky bottom-0 -mx-4 border-t border-border bg-surface px-4 pt-4 pb-8">
        {save.kind === "saved" ? (
          <Button asChild variant="success" size="lg" className="w-full">
            <Link ref={savedRef} to={CHORES_PATH} state={focusId === undefined ? undefined : { focusId }}>
              <Check className="size-4" aria-hidden="true" />
              {t("catalog.saved.view", { count: save.count })}
            </Link>
          </Button>
        ) : (
          <Button size="lg" className="w-full" loading={saving} disabled={kept.length === 0 || !online} onClick={() => void flow.submit()}>
            {retrying ? t("chores.retry") : t("catalog.review.submit", { count: kept.length })}
          </Button>
        )}
      </div>
    </div>
  );
}

import { Banner, Button, Card, Dialog, EmptyState, Skeleton } from "@homeowner/bedrock";
import { Landmark, Lock, Plus, RefreshCw } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { useI18n } from "../../shared/i18n/I18nProvider";
import { useMonthParam } from "../../shared/month/useMonthParam";
import { PageHeader } from "../../shared/PageHeader";
import { timeAgo } from "../../shared/timeAgo";
import { useNow } from "../../shared/useNow";
import type { Investment } from "../goals/api";
import { InvestmentFormSheet } from "./components/InvestmentFormSheet";
import { InvestmentsSection } from "./components/InvestmentsSection";
import { useSavings } from "../goals/hooks/useSavings";
import { Block } from "../overview/components/Block";
import { useCommitments } from "../overview/hooks/useOverviewData";
import { AccountsCard } from "./components/AccountsCard";
import { BanksCard } from "./components/BanksCard";
import { CardsCard } from "./components/CardsCard";
import { ManualCardSheet } from "./components/ManualCardSheet";
import { useManualCards } from "./hooks/useManualCards";
import type { ManualCard } from "./api";
import { useConnectBanks, useSources } from "./hooks/useSources";
import { FAILURE_KEY } from "./logic/failureMessages";
import { BODY_COLUMN, BODY_GRID } from "../../shared/grid";

const DESKTOP = "(min-width: 1024px)";

/**
 * "Fontes" at `/sources` on the 12-column grid: the accounts, the Investments and the credit cards (connected, then typed by hand) on the left; the connected
 * banks and the read-only note on the right. A bank that needs reconnecting is a Banner and a button above the cards on the phone, and the note and button under the bank list on the desktop. Connect banks through Pluggy Connect; the saved credentials live in Settings.
 */
export function SourcesPage() {
  const { t, locale } = useI18n();
  const desktop = useMediaQuery(DESKTOP);
  const { thisMonth } = useMonthParam();
  const { data, loading, failed, reload } = useSources();
  const { connect, connecting, problem, closed } = useConnectBanks();
  const savings = useSavings();
  const commitments = useCommitments(thisMonth);
  const now = useNow();
  const [form, setForm] = useState<{ investment: Investment | null } | null>(null);
  const [deleting, setDeleting] = useState<Investment | null>(null);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const manual = useManualCards();
  const [manualForm, setManualForm] = useState<{ card: ManualCard | null } | null>(null);
  // These Sheets open from state, with no trigger of their own, so the page hands focus back to what opened them.
  const opener = useRef<HTMLElement | null>(null);
  const remember = () => void (opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const restore = () => void setTimeout(() => opener.current?.focus(), 0);

  // The same read the overview's card bills use, so the cache is shared; a card without a bill there simply shows none.
  const openBills = useMemo(() => new Map((commitments.data?.month.cards ?? []).map((c) => [c.sourceId, c.amountCents])), [commitments.data]);
  const accounts = data?.sources.filter((s) => s.kind !== "credit_card") ?? [];
  const cards = data?.sources.filter((s) => s.kind === "credit_card") ?? [];
  const subtitle = data
    ? [
        data.items.length > 0 && t(data.items.length === 1 ? "sources.subtitle.banks.one" : "sources.subtitle.banks.other", { n: data.items.length }),
        data.lastSyncedAt && t("sources.subtitle.updated", { when: timeAgo(data.lastSyncedAt, now, locale) }),
      ].filter(Boolean).join(" · ")
    : undefined;

  return (
    <section className="flex flex-col gap-6">
      <PageHeader
        title={t("nav.sources")}
        subtitle={subtitle}
        hideValues
        action={{ label: t("sources.connect"), icon: Plus, loading: connecting, onClick: () => void connect() }}
      />

      {/* Always in the page, so a screen reader hears it appear. */}
      <p role="status" className="caption text-text-muted">{data?.importing ? t("sources.importing") : closed ? t("sources.connect.closed") : ""}</p>
      {problem && (
        <Banner tone="danger">
          {t(FAILURE_KEY[problem])}
          {(problem === "no-credentials" || problem === "rejected") && (
            <>
              {" "}
              <Link to="/settings">{t("sources.settingsLink")}</Link>
            </>
          )}
        </Banner>
      )}
      {!desktop && (data?.items ?? []).filter((i) => i.status === "reconnect").map((item) => {
        const bank = item.bankName ?? t("sources.banks.unnamed");
        return (
          <div key={item.id} className="flex flex-col gap-4">
            <Banner tone="warning">{t("sources.banks.reconnectNote", { bank: item.bankName ?? t("plan.sources.aBank") })}</Banner>
            <Button variant="secondary" size="lg" icon={RefreshCw} loading={connecting} className="w-full desktop:w-auto desktop:self-start" onClick={() => void connect(item.id)}>
              {t("sources.reconnect", { bank })}
            </Button>
          </div>
        );
      })}
      {deleteFailed && <Banner tone="danger">{t("investments.failed")}</Banner>}

      {loading ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">{t("sources.loading")}</span>
          {[0, 1].map((i) => <Skeleton key={i} className="h-28 w-full" />)}
        </div>
      ) : failed || !data ? (
        <EmptyState icon={Landmark} kind="no-results" title={t("sources.loadFailed.title")} message={t("sources.loadFailed.message")} action={{ label: t("sources.loadFailed.retry"), onClick: reload }} />
      ) : (
        <div className={BODY_GRID}>
          <div className={`${BODY_COLUMN} desktop:col-span-8`}>
            {data.sources.length === 0 && <EmptyState icon={Landmark} title={t("nav.sources")} message={t("sources.none")} action={{ label: t("sources.connect"), onClick: () => void connect() }} />}
            {accounts.length > 0 && <AccountsCard sources={accounts} desktop={desktop} />}
            <Block label={t("investments.title")} failed={t("sources.failed.investments")} state={savings}>
              {(s) => (
                <InvestmentsSection desktop={desktop}
                  investments={s.investments}
                  takeBankValue={savings.takeBankValue}
                  onAdd={() => { remember(); setForm({ investment: null }); }}
                  onEdit={(investment) => { remember(); setForm({ investment }); }}
                />
              )}
            </Block>
            <CardsCard desktop={desktop}
              sources={cards}
              manualCards={manual.cards}
              manualFailed={manual.failed}
              openBills={openBills}
              onAddManual={() => { remember(); setManualForm({ card: null }); }}
              onEditManual={(card) => { remember(); setManualForm({ card }); }}
              onRetryManual={manual.reload}
            />
          </div>
          <div className={`${BODY_COLUMN} desktop:col-span-4`}>
            {data.items.length > 0 && <BanksCard desktop={desktop} items={data.items} sources={data.sources} reconnect={desktop ? { connecting, run: (id) => void connect(id) } : undefined} />}
            <Card>
              <div className="flex items-start gap-2">
                <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-text-muted" />
                <p className="text-text-muted">{t("sources.readOnly")}</p>
              </div>
            </Card>
          </div>
        </div>
      )}

      {form && <InvestmentFormSheet key={form.investment?.id ?? "new"} investment={form.investment} save={(input) => savings.saveInvestment(form.investment?.id ?? null, input)} pick={(serves) => savings.pickServes(form.investment!.id, serves)} onDelete={form.investment && form.investment.source !== "pluggy" ? () => { const investment = form.investment!; setForm(null); setDeleteFailed(false); setDeleting(investment); } : undefined} onClose={() => { setForm(null); restore(); }} />}
      {manualForm && (
        <ManualCardSheet
          key={manualForm.card?.id ?? "new"}
          card={manualForm.card}
          thisMonth={thisMonth}
          save={(input) => manual.save(manualForm.card?.id ?? null, input)}
          remove={() => manual.remove(manualForm.card!.id)}
          onClose={() => { setManualForm(null); restore(); }}
        />
      )}
      {deleting && (
        <Dialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={t("investments.delete.title")}
          description={t("investments.delete.body", { name: deleting.name })}
          cancelLabel={t("goals.form.cancel")}
          confirmLabel={t("goals.delete")}
          onConfirm={() => void savings.removeInvestment(deleting.id).then((r) => setDeleteFailed(r.kind === "failed"))}
        />
      )}
    </section>
  );
}

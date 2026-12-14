import { Badge, Banner, Button, Card, List } from "@homeowner/bedrock";
import { Check, ChevronLeft, Plus, RefreshCw, TriangleAlert } from "lucide-react";
import { BankLogo } from "../../../shared/BankLogo";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { useConnectBanks, useSources } from "../../sources/hooks/useSources";
import { FAILURE_KEY } from "../../sources/logic/failureMessages";
import { StepActions, StepHeading } from "./StepFrame";

/** Step 2: connect banks with Sources' own flow. A 409 or a refused credential sends the User back to step 1. */
export function BanksStep({ onBack, onNext, onSkip, onCredentials }: { onBack(): void; onNext(): void; onSkip(): void; onCredentials(): void }) {
  const { t } = useI18n();
  const { data } = useSources();
  const { connect, connecting, problem, closed } = useConnectBanks();
  const items = data?.items ?? [];
  const credentialsProblem = problem === "no-credentials" || problem === "rejected";

  return (
    <>
      <StepHeading title={t("onboarding.banks.title")} why={t("onboarding.banks.why")} />
      <Card className="gap-4">
        {items.length === 0 ? (
          <p className="body text-text-muted">{t("onboarding.banks.none")}</p>
        ) : (
          <List className="overflow-visible rounded-none border-0 bg-transparent">
            {items.map((item) => {
              const name = item.bankName ?? t("onboarding.banks.unnamed");
              // `importing` is one flag for the whole connection set, so while any bank imports every healthy row says so.
              const importing = item.status === "ok" && data?.importing;
              return (
                <li key={item.id} className="flex items-center gap-2 py-2">
                  <BankLogo name={name} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="body-strong">{name}</span>
                    <span className="caption text-text-muted">
                      {importing ? t("onboarding.banks.importingMeta") : t(item.products === 1 ? "sources.banks.products.one" : "sources.banks.products.other", { n: item.products })}
                    </span>
                  </div>
                  {importing ? (
                    <Badge tone="neutral" icon={RefreshCw}>{t("onboarding.banks.importing")}</Badge>
                  ) : item.status === "ok" ? (
                    <Badge tone="positive" icon={Check}>{t("onboarding.banks.ok")}</Badge>
                  ) : (
                    <Badge tone="warning" icon={TriangleAlert}>{t("onboarding.banks.reconnect")}</Badge>
                  )}
                </li>
              );
            })}
          </List>
        )}
        <Button variant="secondary" className="w-full" icon={Plus} loading={connecting} onClick={() => void connect()}>
          {t(items.length === 0 ? "onboarding.banks.connect" : "onboarding.banks.connectAnother")}
        </Button>
      </Card>
      {/* Always in the page, so a screen reader hears it appear. */}
      <p role="status" className="caption text-text-muted">{data?.importing ? t("sources.importing") : closed ? t("sources.connect.closed") : ""}</p>
      {problem && (
        <Banner tone="danger">
          {t(credentialsProblem ? "onboarding.banks.needCreds" : FAILURE_KEY[problem])}
          {credentialsProblem && (
            <>
              {" "}
              <Button size="sm" variant="secondary" onClick={onCredentials}>{t("onboarding.banks.toCreds")}</Button>
            </>
          )}
        </Banner>
      )}
      <StepActions back={<Button variant="ghost" icon={ChevronLeft} onClick={onBack}>{t("onboarding.back")}</Button>}>
        <Button variant="ghost" onClick={onSkip}>{t("onboarding.skip")}</Button>
        <Button size="lg" onClick={onNext}>{t("onboarding.next")}</Button>
      </StepActions>
    </>
  );
}

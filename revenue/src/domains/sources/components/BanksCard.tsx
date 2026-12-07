import { Badge, Button, Card, List } from "@homeowner/bedrock";
import { Check, TriangleAlert } from "lucide-react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { BankItem, Source } from "../api";
import { RemoveBank } from "./RemoveBank";
import { BankLogo } from "../../../shared/BankLogo";
import { SourceRow } from "./SourceRow";

interface Props {
  items: BankItem[];
  sources: Source[];
  desktop: boolean;
  /** On the desktop, the note and the Reconnect button of each bank that needs it sit under the list; on the phone the page's top banner says it. */
  reconnect?: { connecting: boolean; run(itemId: string): void };
}

/** The connected banks, each with Ok or Reconectar, its product count and Remover (the whole connection and its Sources). */
export function BanksCard({ items, sources, reconnect, desktop }: Props) {
  const { t } = useI18n();
  return (
    <Card variant={desktop ? "default" : "compact"} role="group" aria-labelledby="sources-banks">
      <h2 id="sources-banks" className="card-label text-text-muted">{t("sources.banks.title")}</h2>
      <List className="overflow-visible rounded-none border-0 bg-transparent">
        {items.map((item) => {
          const name = item.bankName ?? t("sources.banks.unnamed");
          return (
            <li key={item.id}>
              <SourceRow
                leading={<BankLogo name={name} />}
                title={name}
                subtitle={t(item.products === 1 ? "sources.banks.products.one" : "sources.banks.products.other", { n: item.products })}
                end={
                  <span className="flex items-center gap-2">
                    {item.status === "ok" ? <Badge tone="positive" icon={Check}>{t("sources.banks.ok")}</Badge> : <Badge tone="warning" icon={TriangleAlert}>{t("sources.banks.reconnect")}</Badge>}
                    <RemoveBank itemId={item.id} name={name} sourceNames={sources.filter((s) => s.itemId === item.id).map((s) => s.name)} />
                  </span>
                }
              />
            </li>
          );
        })}
      </List>
      {reconnect && items.filter((i) => i.status === "reconnect").map((item) => (
        <div key={item.id} className="flex flex-col gap-2">
          <span className="caption text-text-muted">{t("sources.banks.reconnectNote", { bank: item.bankName ?? t("plan.sources.aBank") })}</span>
          <Button variant="secondary" loading={reconnect.connecting} className="w-full" onClick={() => reconnect.run(item.id)}>
            {t("sources.reconnect", { bank: item.bankName ?? t("sources.banks.unnamed") })}
          </Button>
        </div>
      ))}
    </Card>
  );
}

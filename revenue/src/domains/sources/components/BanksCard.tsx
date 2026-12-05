import { Badge, Card } from "@homeowner/bedrock";
import { Check, TriangleAlert } from "lucide-react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { BankItem, Source } from "../api";
import { RemoveBank } from "./RemoveBank";
import { BankLogo } from "../../../shared/BankLogo";
import { SourceRow } from "./SourceRow";

/** The connected banks, each with Ok or Reconectar, its product count and Remover (the whole connection and its Sources). Reconnecting is the page's banner. */
export function BanksCard({ items, sources }: { items: BankItem[]; sources: Source[] }) {
  const { t } = useI18n();
  return (
    <Card role="group" aria-labelledby="sources-banks">
      <h2 id="sources-banks" className="card-label text-text-muted">{t("sources.banks.title")}</h2>
      <ul className="divide-y divide-border">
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
      </ul>
    </Card>
  );
}

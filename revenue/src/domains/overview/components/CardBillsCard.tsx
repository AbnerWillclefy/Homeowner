import { Card, List } from "@homeowner/bedrock";
import { Amount, ListRow } from "@homeowner/bedrock/finance";
import { useHiddenProps } from "../../../shared/HideValues";
import { BankLogo } from "../../../shared/BankLogo";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { CommitmentMonth } from "../api/api";
import { useSources } from "../../sources/hooks/useSources";
import { formatDay } from "../logic/month";
import { CardHead } from "./CardHead";

/** The month's card bills and their total; closing and due dates only where the card's days are known. */
export function CardBillsCard({ data }: { data: CommitmentMonth }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
  // The Shell has loaded the Sources already; until they arrive, or for a manual card, the display name stands in for the bank.
  const sources = useSources().data?.sources;
  const meta = (c: CommitmentMonth["cards"][number]) =>
    c.dueOn && c.closesOn
      ? t("overview.cards.meta", { closes: formatDay(c.closesOn, locale), due: formatDay(c.dueOn, locale) })
      : c.dueOn
        ? t("overview.cards.metaDue", { due: formatDay(c.dueOn, locale) })
        : undefined;
  return (
    <Card>
      <CardHead label={t("overview.cards.heading")} to="/card-bills" name={t("nav.cardBills")} />
      {data.cards.length === 0 ? (
        <p className="text-text-muted">{t("overview.cards.none")}</p>
      ) : (
        <>
          <Amount cents={data.cards.reduce((n, c) => n + c.amountCents, 0)} size="md" locale={locale} {...hidden} />
          <List className="overflow-visible rounded-none border-0 bg-transparent">
            {data.cards.map((c) => (
              <li key={c.sourceId}>
                <ListRow
                  leading={<BankLogo name={sources?.find((s) => s.id === c.sourceId)?.bankName ?? c.name} />}
                  title={c.name}
                  subtitle={meta(c)}
                  cents={c.amountCents}
                  locale={locale}
                  {...hidden}
                />
              </li>
            ))}
          </List>
        </>
      )}
    </Card>
  );
}

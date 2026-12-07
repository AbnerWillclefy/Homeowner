import { Badge, Banner, Button, Card, List } from "@homeowner/bedrock";
import { Amount } from "@homeowner/bedrock/finance";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { Investment } from "../../goals/api";
import { useMoney } from "../../goals/hooks/useMoney";
import type { SaveOutcome } from "../../goals/hooks/useSavings";
import { groupInvestments } from "../../goals/logic/investments";
import { BankLogo } from "../../../shared/BankLogo";
import { SourceRow } from "./SourceRow";

interface Props {
  investments: Investment[];
  takeBankValue(id: string): Promise<SaveOutcome>;
  onAdd(): void;
  onEdit(investment: Investment): void;
  /** The edited badge and "Usar valor do banco" sit in and beside the row on the desktop, under it on the phone. */
  desktop: boolean;
}

/**
 * Investimentos, one single-line row each, ordered by what they count toward (reserve, goals, not picked). On the phone a
 * row is the button to its form; on the desktop a pencil beside it opens the form. An edited bank one says "Editado" with
 * the bank's value in a badge and offers "Usar valor do banco" (beside the row on the desktop, by the badge under it on the
 * phone) where the pencil would be; one with nothing picked has the "Escolher" badge, is itself the button to the form,
 * and counts toward neither meanwhile. A bank one cannot be deleted.
 */
export function InvestmentsSection({ investments, takeBankValue, onAdd, onEdit, desktop }: Props) {
  const { t, locale } = useI18n();
  const money = useMoney();
  const hidden = useHiddenProps();
  const [failed, setFailed] = useState(false);
  const run = async (write: Promise<SaveOutcome>) => setFailed((await write).kind === "failed");
  return (
    <Card variant={desktop ? "default" : "compact"} role="group" aria-labelledby="investments-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="investments-title" className="card-label text-text-muted">{t("investments.title")}</h2>
        <Amount cents={investments.reduce((n, i) => n + i.valueCents, 0)} size="sm" locale={locale} {...hidden} />
      </div>
      {failed && <Banner tone="danger">{t("investments.failed")}</Banner>}
      {investments.length === 0 && <p className="body text-text-muted">{t("investments.empty")}</p>}
      <List className="overflow-visible rounded-none border-0 bg-transparent">
        {groupInvestments(investments).flatMap((g) => g.items).map((inv) => {
          const unpicked = inv.serves === null;
          const showEdited = inv.edited && inv.bankValueCents !== null;
          const subtitle = [
            t(unpicked ? "sources.investment.none" : inv.serves === "reserve" ? "goals.reserve.title" : "goals.title"),
            inv.source === "pluggy" && !inv.reportedByBank && t("investments.gone"),
          ].filter(Boolean).join(" · ");
          const edited = showEdited
            ? <Badge tone="neutral" icon={Pencil}>{t("investments.edited", { amount: hidden.hidden ? hidden.hiddenLabel : money(inv.bankValueCents!) })}</Badge>
            : undefined;
          const edit = t("sources.investment.edit", { name: inv.name });
          const control = showEdited ? (
            <Button variant="secondary" size="sm" aria-label={t("investments.useBank.row", { name: inv.name })} onClick={() => void run(takeBankValue(inv.id))}>
              {t("investments.useBank")}
            </Button>
          ) : (
            <Button variant="ghost" icon={Pencil} onClick={() => onEdit(inv)}><span className="sr-only">{edit}</span></Button>
          );
          const end = unpicked ? <Badge tone="warning">{t("sources.investment.choose")}</Badge> : desktop ? edited : undefined;
          return (
            <li key={inv.id} className={desktop ? "flex items-center gap-2" : undefined}>
              <SourceRow leading={<BankLogo name={inv.name} />} title={inv.name} subtitle={subtitle} cents={inv.valueCents} end={end} className={desktop ? "min-w-0 flex-1" : undefined}>
                {unpicked || !desktop ? <button type="button" aria-label={edit} onClick={() => onEdit(inv)} /> : undefined}
              </SourceRow>
              {desktop && !unpicked && control}
              {!desktop && edited && <div className="flex flex-wrap items-center gap-2 pb-2 pl-12">{edited}{control}</div>}
            </li>
          );
        })}
      </List>
      <p className="caption text-text-muted desktop:hidden">{t("investments.hint")}</p>
      <Button variant="ghost" icon={Plus} className="w-full desktop:w-auto desktop:self-start" onClick={onAdd}>
        {t("investments.add")}
      </Button>
    </Card>
  );
}

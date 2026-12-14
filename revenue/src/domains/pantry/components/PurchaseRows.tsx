import { Badge, Button, List, Sheet } from "@homeowner/bedrock";
import { Amount, formatAmount } from "@homeowner/bedrock/finance";
import { TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { useHiddenProps, useHideValues } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { formatDay } from "../../../shared/month/month";
import type { ItemPrice, UnitKind } from "../api";
import type { CorrectOutcome } from "../hooks/useCorrectAmount";
import { amountLabel, kindOf } from "../logic/amount";
import { amountInput } from "../logic/amountForm";
import { countUnitKey } from "../logic/list";
import { AmountForm } from "./AmountForm";

interface Props {
  prices: ItemPrice[];
  /** The item's kind; null falls back to the line's own unit. */
  unitKind: UnitKind | null;
  /** The item has a write pending: "Corrigir" waits. */
  busy: boolean;
  /** From 1024px the form opens inline under its row; below it, in a Sheet. */
  desktop: boolean;
  /** The purchase being corrected, or null. */
  fixing: { receiptId: string; n: number } | null;
  onFix(price: ItemPrice | null): void;
  submit(price: ItemPrice, amountMilli: number): Promise<CorrectOutcome>;
}

const same = (a: { receiptId: string; n: number } | null, b: ItemPrice) => a?.receiptId === b.receiptId && a.n === b.n;
const fixId = (p: ItemPrice) => `${p.receiptId}:${p.n}`;

/**
 * The item's purchases, newest first: store and date, then the amount (or "Sem peso" while the purchase is left out of the
 * duration), the line total, and "Corrigir", which fixes the amount only: the price has no control. Focus goes back to a row's
 * "Corrigir" when its form closes.
 */
export function PurchaseRows({ prices, unitKind, busy, desktop, fixing, onFix, submit }: Props) {
  const { t, locale } = useI18n();
  const { hidden } = useHideValues();
  const hiddenProps = useHiddenProps();
  const returnTo = useRef<string | null>(null);
  useEffect(() => {
    if (fixing || !returnTo.current) return;
    document.querySelector<HTMLElement>(`[data-fix="${returnTo.current}"]`)?.focus();
    returnTo.current = null;
  }, [fixing]);
  const open = (p: ItemPrice) => { returnTo.current = fixId(p); onFix(p); };
  const close = () => onFix(null);

  const where = (p: ItemPrice) => `${p.storeName} · ${formatDay(p.issuedOn, locale)}`;
  const form = (p: ItemPrice, inline: boolean) => {
    const kind = unitKind ?? kindOf(p.unit);
    return <AmountForm key={fixId(p)} kind={kind} initial={amountInput(p.amountMilli, kind)} submit={(milli) => submit(p, milli)} onCancel={inline ? close : undefined} onDone={close} />;
  };
  const target = prices.find((p) => same(fixing, p));

  return (
    <>
      <List aria-label={t("pantry.history.title")} className="overflow-visible rounded-none border-0 bg-transparent">
        {prices.map((p) => (
          <li key={fixId(p)}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 py-2">
              <span className="flex min-w-0 flex-col gap-1">
                <span className="body-strong">{where(p)}</span>
                {p.amountMilli === null ? (
                  <Badge tone="warning" icon={TriangleAlert} className="self-start">{t("pantry.history.missing")}</Badge>
                ) : (
                  <span className="caption text-text-muted">{amountLabel(p.amountMilli, unitKind ?? kindOf(p.unit), locale, t(countUnitKey(p.amountMilli)))}</span>
                )}
              </span>
              <Amount cents={p.totalCents} size="sm" locale={locale} {...hiddenProps} />
              <Button
                variant="ghost"
                size="sm"
                data-fix={fixId(p)}
                aria-expanded={desktop ? same(fixing, p) : undefined}
                aria-haspopup={desktop ? undefined : "dialog"}
                aria-label={t("pantry.history.correctOf", { where: where(p) })}
                disabled={busy}
                onClick={() => open(p)}
              >
                {t("pantry.history.correct")}
              </Button>
            </div>
            {desktop && same(fixing, p) && <div className="pb-4">{form(p, true)}</div>}
          </li>
        ))}
      </List>
      {!desktop && target && (
        <Sheet
          open
          onOpenChange={(next) => !next && close()}
          title={t("pantry.history.form.title")}
          subtitle={`${where(target)} · ${hidden ? t("hide.label") : formatAmount(target.totalCents, { locale })}`}
          closeLabel={t("app.close")}
        >
          <div className="pb-4">{form(target, false)}</div>
        </Sheet>
      )}
    </>
  );
}

import { Badge, Banner, Button, Card, CardContent, CardLabel, ChartContainer, ChartTooltipContent, EmptyState, SegmentedControl, Sheet, Skeleton } from "@homeowner/bedrock";
import { formatAmount, StatCard } from "@homeowner/bedrock/finance";
import { Clock, PackageX, Pencil, Receipt, RefreshCw, Repeat, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { useMediaQuery } from "../../../shared/useMediaQuery";
import { useHiddenProps, useHideValues } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { formatDay, saoPauloDay } from "../../../shared/month/month";
import type { PantryItem, UnitKind } from "../api";
import { useCorrectAmount } from "../hooks/useCorrectAmount";
import { useItem } from "../hooks/useItem";
import type { RanOutOutcome, SaveOutcome } from "../hooks/usePantry";
import { amountLabel } from "../logic/amount";
import { daysCopy, detailView, lastsKey, ranOutBounds, type PricePoint } from "../logic/itemDetail";
import { PurchaseRows } from "./PurchaseRows";
import { RanOutDateForm } from "./RanOutDateForm";

// Duplicates --bp-desktop in Bedrock's tokens.css: matchMedia cannot read custom properties.
const DESKTOP = "(min-width: 1024px)";

interface Props {
  item: PantryItem;
  /** The item's run-out or undo write is still pending. */
  busy: boolean;
  onRanOut(item: PantryItem): void;
  /** "Foi outro dia" (in stock) or "Alterar" (ran out): the chosen day; resolves when the write answers. */
  onRanOutOn(item: PantryItem, on: string): Promise<RanOutOutcome>;
  /** The "Medir por" choice: resolves when the write answers; the Pantry and this item are read again after. */
  onKind(item: PantryItem, kind: UnitKind): Promise<SaveOutcome>;
  /** "Renomear": opens the edit Sheet (name, brand, "Sempre comprar"). */
  onEdit(item: PantryItem): void;
  /** "Excluir": asks before deleting. */
  onDelete(item: PantryItem): void;
  onClose(): void;
  /** The item is gone (404): the Pantry reads again. */
  onGone(): void;
}

/**
 * What an item costs and how fast it goes: how long its usual amount lasts, last price with store and date, and the price history.
 * The head comes from the Pantry row, so it shows at once; the rest is read when the Sheet opens.
 * The purchases follow the chart, each with its amount and "Corrigir" (the amount, never the price), in a Sheet on the phone and inline on desktop.
 * A forecast has no data behind it yet, so its place holds static copy. It also holds the item's actions: "Acabou"
 * (in stock only) with "Foi outro dia", or the run-out's day with "Alterar", then "Medir por" (once it has a purchase and a kind), "Renomear" and "Excluir" under rules; all wait while a write on the item is pending.
 */
export function ItemDetailSheet({ item, busy, onRanOut, onRanOutOn, onKind, onEdit, onDelete, onClose, onGone }: Props) {
  const { t, locale } = useI18n();
  const { hidden } = useHideValues();
  const hiddenProps = useHiddenProps();
  const query = useItem(item.id);
  const read = query.data;
  const gone = read?.kind === "not-found";
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);

  const desktop = useMediaQuery(DESKTOP);
  const correct = useCorrectAmount();
  const [fixing, setFixing] = useState<{ receiptId: string; n: number } | null>(null);
  // A refused correction reads the item again; if that purchase left it (unmatched elsewhere), its row and form are gone, so say why here.
  const [left, setLeft] = useState(false);
  useEffect(() => {
    if (!fixing || read?.kind !== "ok" || read.detail.prices.some((p) => p.receiptId === fixing.receiptId && p.n === fixing.n)) return;
    setFixing(null);
    setLeft(true);
  }, [fixing, read]);
  // Focus goes to the first remaining "Corrigir", or to the message when the item has no purchase left.
  const leftRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (left) (document.querySelector<HTMLElement>("[data-fix]") ?? leftRef.current)?.focus();
  }, [left]);

  const [dateOpen, setDateOpen] = useState(false);
  // After the form closes focus goes back to its opener; a write that moves the item swaps the opener, so wait for that.
  const refocus = useRef<string | null | false>(false);
  useEffect(() => {
    if (dateOpen || refocus.current === false) return;
    document.querySelector<HTMLElement>("[data-date-opener]")?.focus();
    if (refocus.current !== item.state) refocus.current = false;
  }, [dateOpen, item.state]);
  const closeDate = (changed: boolean) => { refocus.current = changed ? item.state : null; setDateOpen(false); };
  // The detail's purchases set the first valid day, so nothing is offered until it is read; a purchase today leaves no valid day.
  const bounds = read?.kind === "ok" ? ranOutBounds(read.detail.prices, saoPauloDay(new Date())) : null;
  const canPickDay = bounds?.any === true;

  // The kind being written. It stays on screen until the read after the write lands, because the duration and amounts change with it, server-side.
  const [kindWrite, setKindWrite] = useState<{ kind: UnitKind; answered: boolean } | null>(null);
  const [kindFailed, setKindFailed] = useState(false);
  const settled = kindWrite?.answered === true && !query.isFetching;
  useEffect(() => {
    if (settled) setKindWrite(null);
  }, [settled]);
  const chooseKind = async (kind: UnitKind) => {
    setKindFailed(false);
    setKindWrite({ kind, answered: false });
    const outcome = await onKind(item, kind);
    if (outcome.kind === "ok") setKindWrite({ kind, answered: true });
    else {
      setKindWrite(null);
      setKindFailed(true);
    }
  };
  const unitKind = read?.kind === "ok" ? read.detail.item.unitKind : null;

  const money = (cents: number) => (hidden ? t("hide.label") : formatAmount(cents, { locale }));
  const view = read?.kind === "ok" ? detailView(read.detail) : null;

  const chart = (v: { points: PricePoint[]; last: PricePoint; lowest: PricePoint }) =>
    v.points.length === 1 ? (
      <p className="body text-text-muted">{t("pantry.item.oneBuy")}</p>
    ) : (
      <ChartContainer
        label={t("pantry.item.chartLabel", { name: item.name, last: money(v.last.cents), lowest: money(v.lowest.cents) })}
        className="h-48"
        alternative={<p>{t("pantry.item.chartText", { last: money(v.last.cents), lastDay: formatDay(v.last.day, locale), lowest: money(v.lowest.cents), lowestDay: formatDay(v.lowest.day, locale) })}</p>}
      >
        <LineChart accessibilityLayer={false} data={v.points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} tickFormatter={(d: string) => formatDay(d, locale)} />
          <YAxis orientation="right" hide={hidden} tickCount={3} tickLine={false} axisLine={false} width={64} domain={["auto", "auto"]} tickFormatter={(c: number) => formatAmount(c, { locale, precision: "whole" })} />
          <Line dataKey="cents" type="monotone" stroke="var(--brand)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--brand)", stroke: "var(--brand)" }} activeDot={{ r: 5 }} isAnimationActive={false} />
          <Tooltip content={<ChartTooltipContent formatValue={money} />} labelFormatter={(d) => formatDay(String(d), locale)} />
        </LineChart>
      </ChartContainer>
    );

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={item.name}
      subtitle={item.preferredBrand ?? undefined}
      closeLabel={t("app.close")}
    >
      <div className="flex flex-col gap-4">
        {item.fixed && <Badge tone="brand" icon={Repeat} className="self-start">{t("pantry.always")}</Badge>}
        {query.isPending || gone ? (
          <div role="status" aria-busy="true" aria-label={t("pantry.item.loading")} className="flex flex-col gap-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : !view ? (
          <Banner tone="danger" action={<Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => void query.refetch()}>{t("pantry.error.retry")}</Button>}>
            {t("pantry.item.error")}
          </Banner>
        ) : view.kind === "empty" ? (
          <EmptyState icon={Receipt} title={t("pantry.item.emptyTitle")} message={t("pantry.item.emptyText")} />
        ) : (
          <>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-4">
              <Card variant="compact">
                <CardLabel>{t("pantry.item.avg")}</CardLabel>
                <CardContent>
                  {view.avgDays !== null && view.amountMilli !== null && view.unitKind !== null ? (
                    <p className="section-title">
                      {t(lastsKey(view.amountMilli, view.unitKind, locale), {
                        amount: amountLabel(view.amountMilli, view.unitKind, locale, t(lastsKey(view.amountMilli, view.unitKind, locale) === "pantry.item.lasts.one" ? "pantry.unit.count.one" : "pantry.unit.count.many")),
                        days: t(daysCopy(view.avgDays).key, { count: view.avgDays }),
                      })}
                    </p>
                  ) : (
                    <p className="caption text-text-muted">{t("pantry.item.noCycle")}</p>
                  )}
                </CardContent>
              </Card>
              <StatCard
                {...hiddenProps}
                label={t("pantry.item.lastPrice")}
                cents={view.last.cents}
                locale={locale}
                hint={t("pantry.item.lastWhere", { store: view.last.store, date: formatDay(view.last.day, locale) })}
              />
            </div>
            <h3 className="body-strong">{t("pantry.item.history")}</h3>
            {chart(view)}
            <h3 className="body-strong">{t("pantry.history.title")}</h3>
            <PurchaseRows
              prices={read?.kind === "ok" ? read.detail.prices : []}
              unitKind={unitKind}
              busy={busy}
              desktop={desktop}
              fixing={fixing}
              onFix={(p) => { setLeft(false); setFixing(p && { receiptId: p.receiptId, n: p.n }); }}
              submit={(p, milli) => correct(p.receiptId, p.n, milli)}
            />
          </>
        )}
        {left && <div ref={leftRef} tabIndex={-1}><Banner tone="danger">{t("pantry.field.amountMilli.not_matched")}</Banner></div>}
        <Banner icon={Clock}>
          <strong>{t("pantry.item.forecast")}</strong> · {t("pantry.item.soon")}
        </Banner>
        {item.state === "in_stock" && (
          <div className="flex gap-2">
            <Button variant="secondary" size="lg" icon={PackageX} loading={busy} onClick={() => onRanOut(item)} className="flex-1">{t("pantry.ranOut")}</Button>
            {canPickDay && <Button variant="ghost" size="lg" disabled={busy} aria-expanded={dateOpen} data-date-opener onClick={() => setDateOpen(true)}>{t("pantry.ranOut.otherDay")}</Button>}
          </div>
        )}
        {item.state === "ran_out" && item.ranOutOn && (
          <div className="flex items-center justify-between gap-2">
            <span className="body">{t("pantry.ranOut.on", { day: formatDay(item.ranOutOn, locale) })}</span>
            {canPickDay && <Button variant="ghost" size="sm" disabled={busy} aria-expanded={dateOpen} aria-label={t("pantry.ranOut.changeNamed")} data-date-opener onClick={() => setDateOpen(true)}>{t("pantry.ranOut.change")}</Button>}
          </div>
        )}
        {dateOpen && bounds && (
          <RanOutDateForm initial={item.ranOutOn ?? bounds.max} bounds={bounds} submit={(on) => onRanOutOn(item, on)} onClose={closeDate} />
        )}
        {view?.kind === "ready" && unitKind && (
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <span aria-hidden className="body-strong">{t("pantry.kind.label")}</span>
            <SegmentedControl
              label={t("pantry.kind.label")}
              block
              disabled={busy || kindWrite !== null}
              value={kindWrite?.kind ?? unitKind}
              options={[{ value: "weight", label: t("pantry.kind.weight") }, { value: "count", label: t("pantry.kind.count") }]}
              onValueChange={(next) => void chooseKind(next as UnitKind)}
            />
            <p className="caption text-text-muted">{t("pantry.kind.hint")}</p>
            {kindFailed && <Banner tone="danger">{t("pantry.kind.failed")}</Banner>}
          </div>
        )}
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <Button variant="ghost" size="lg" icon={Pencil} disabled={busy} onClick={() => onEdit(item)} className="w-full">{t("pantry.rename")}</Button>
          <Button variant="ghost" size="lg" icon={Trash2} disabled={busy} onClick={() => onDelete(item)} className="w-full text-danger">{t("pantry.delete")}</Button>
        </div>
      </div>
    </Sheet>
  );
}

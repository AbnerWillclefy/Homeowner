import { Badge, Button, Card, CardContent, Menu, ProgressBar } from "@homeowner/bedrock";
import { Amount, MoneyInput } from "@homeowner/bedrock/finance";
import { Pencil, Shield } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useHiddenProps } from "../../../shared/HideValues";
import { useMediaQuery } from "../../../shared/useMediaQuery";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { Savings } from "../api";
import { useMoney } from "../hooks/useMoney";
import type { SaveOutcome } from "../hooks/useSavings";
import { progressPercent, RESERVE_TONE, reserveTargetOf, whenOf } from "../logic/savings";
import { GoalFacts } from "./GoalFacts";
import { SettingSheet } from "./SettingSheet";

type Write = (cents: number | null) => Promise<SaveOutcome>;

/** Reserva de emergência: the target, and how much of it the Investments marked for the reserve already cover. */
export function ReserveCard({ savings, save, where, className }: { savings: Savings; save: Write; where: string[]; className?: string }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLSpanElement>(null);
  const setButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const cleared = useRef(false);
  const target = savings.reserveTargetCents;
  const noTarget = target === null;
  const desktop = useMediaQuery("(min-width: 1024px)");
  // The sheet opens from a menu item that is gone by the time it closes, so focus would fall to the page.
  useEffect(() => {
    if (wasOpen.current && !open) setTimeout(() => (menu.current?.querySelector("button") ?? setButton.current)?.focus());
    wasOpen.current = open;
  }, [open]);
  // Clearing swaps the menu for "Set a target" once the refetch lands, which can be after the sheet has closed.
  useEffect(() => {
    if (noTarget && cleared.current) {
      cleared.current = false;
      setButton.current?.focus();
    }
  }, [noTarget]);
  const { savedCents: saved, monthCents } = savings.reserve;
  const money = useMoney();
  const when = whenOf({ ...savings.reserve, targetCents: target ?? 0 });
  const hide = useHiddenProps();
  return (
    <Card className={className}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="body-strong flex min-w-0 items-center gap-2">
          <span className="grid size-6 desktop:size-8 shrink-0 place-items-center rounded-sm desktop:rounded-md" style={{ background: RESERVE_TONE.soft, color: RESERVE_TONE.color }}>
            <Shield className="size-4" aria-hidden data-testid="reserve-icon" />
          </span>
          <span className="[overflow-wrap:anywhere]">{t("goals.reserve.title")}</span>
        </h2>
        {target !== null && (
          <span ref={menu}>
            <Menu
              label={t("goals.reserve.menu")}
              closeLabel={t("app.close")}
              items={[{ label: t("goals.reserve.change"), icon: Pencil, onSelect: () => setOpen(true) }]}
            />
          </span>
        )}
      </div>
      {target !== null ? (
        <>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <Amount cents={saved} size="md" reference={target} locale={locale} {...hide} />
          </p>
          <ProgressBar
            tone="brand"
            value={saved}
            max={target}
            label={t("goals.reserve.progress")}
            valueText={t("goals.saved", { saved: money(saved), target: money(target) })}
            start={<strong>{t("goals.percent", { percent: progressPercent(saved, target) })}</strong>}
            end={t("goals.form.noDate")}
          />
          <GoalFacts
            monthCents={monthCents}
            when={when}
            badge={desktop && when.kind === "expected" ? <Badge tone="positive">{t("goals.card.onTime")}</Badge> : null}
            where={where}
          />
        </>
      ) : (
        <CardContent>
          <p className="body text-text-muted">{t("goals.reserve.empty")}</p>
          <Button ref={setButton} className="self-start" onClick={() => setOpen(true)}>
            {t("goals.reserve.set")}
          </Button>
        </CardContent>
      )}
      {open && <ReserveSheet target={target} save={save} onClear={() => (cleared.current = true)} onClose={() => setOpen(false)} />}
    </Card>
  );
}

function ReserveSheet({ target, save, onClear, onClose }: { target: number | null; save: Write; onClear(): void; onClose(): void }) {
  const { t, locale } = useI18n();
  const [cents, setCents] = useState<number | null>(target);
  return (
    <SettingSheet
      title={t("goals.reserve.formTitle")}
      subtitle={t("goals.reserve.formIntro")}
      onClose={onClose}
      clear={target === null ? undefined : () => (onClear(), save(null))}
      submit={async () => {
        const result = reserveTargetOf(cents);
        return result.ok ? save(result.cents) : { kind: "fields", fields: result.errors };
      }}
    >
      {(error) => <MoneyInput label={t("goals.reserve.field")} value={cents} onValueChange={setCents} error={error("targetCents")} locale={locale} />}
    </SettingSheet>
  );
}

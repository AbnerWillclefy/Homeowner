import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@homeowner/bedrock";
import { TierEmblem } from "@homeowner/bedrock/home";
import { X } from "lucide-react";
import { useRef, type CSSProperties } from "react";
import { useI18n } from "../../../shared/i18n";
import { TIERS, type Tier } from "../api/api";
import { rankUpArt } from "../logic/rankUpArt";
import { TIER_KEY } from "../logic/tierKey";
import "./tier.css";

interface Props {
  tier: Tier;
  /** The rise passed a tier: the line says "from" two tiers down, and the text says so. */
  skipped: boolean;
  onClose(): void;
}

const VIEW = "0 0 224 224";

/**
 * The rank-up moment: a full screen over Today (a dialog, not a Sheet) that says the new tier once, with the ladder of
 * the five shapes and that one lit. Announced by its title and "De X para Y"; focus starts on "Continuar" and returns
 * to where it was on close. The X and "Continuar" both close it. Under reduced motion the picture is the final image.
 */
export function RankUpMoment({ tier, skipped, onClose }: Props) {
  const { t } = useI18n();
  const proceed = useRef<HTMLButtonElement>(null);
  // Radix returns focus to a trigger; there is none here (the moment opens by itself), so it is kept by hand.
  const before = useRef<Element | null>(null);
  const level = TIERS.indexOf(tier);
  const art = rankUpArt(tier);
  const name = t(TIER_KEY[tier]);
  const from = t(TIER_KEY[TIERS[level - (skipped ? 2 : 1)] ?? "bronze"]);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-modal="true"
          data-slot="rank-up"
          className="fixed inset-0 z-(--z-overlay) mx-auto flex max-w-[32rem] flex-col bg-bg text-text"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            before.current = document.activeElement;
            proceed.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (before.current instanceof HTMLElement && before.current.isConnected && before.current !== document.body) before.current.focus();
            else document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true });
          }}
        >
          <div className="flex min-h-control-lg items-center justify-end px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <Dialog.Close asChild>
              <Button variant="secondary" size="lg" className="size-12 shrink-0 rounded-full p-0">
                <X className="size-5" aria-hidden />
                <span className="sr-only">{t("rank.close")}</span>
              </Button>
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col items-center gap-6 overflow-y-auto px-4 text-center">
            <div className="ru" style={{ "--tier": `var(--tier-${tier})` } as CSSProperties} aria-hidden="true">
              {art.halo && <span className="ru__halo" />}
              {art.rays && (
                <svg className="ru__layer ru__rays" viewBox={VIEW}>
                  <g style={{ stroke: "var(--tier)", strokeWidth: 3, strokeLinecap: "round" }}>
                    {art.rays.map((r) => (
                      <line key={`${r.x1},${r.y1}`} {...r} />
                    ))}
                  </g>
                </svg>
              )}
              {art.dots && (
                <svg className="ru__layer ru__orbit" viewBox={VIEW}>
                  {art.dots.map((d) => (
                    <circle key={`${d.x},${d.y}`} cx={d.x} cy={d.y} r={4} style={{ fill: "var(--tier)" }} />
                  ))}
                </svg>
              )}
              <span className="ru__emblem">
                <TierEmblem tier={tier} size={144} shaded decorative />
              </span>
              <svg className="ru__layer" viewBox={VIEW}>
                <polygon className="ru__draw" pathLength={1} points={art.rim} fill="none" style={{ stroke: "var(--tier)", strokeWidth: 2, strokeLinejoin: "round" }} />
              </svg>
              {art.sparks && (
                <svg className="ru__layer" viewBox={VIEW}>
                  {art.sparks.map((d) => (
                    <path key={d} className="ru__spark" d={d} style={{ fill: "var(--tier)" }} />
                  ))}
                </svg>
              )}
            </div>
            <div className="flex flex-col items-center gap-2">
              <span role="status" data-slot="section-heading" className="label text-text-muted">
                {t("rank.up.from", { from, tier: name })}
              </span>
              <Dialog.Title className="value-lg m-0">{t("rank.up.title", { tier: name })}</Dialog.Title>
              <Dialog.Description className="body m-0 max-w-[18.5rem] text-text-muted">
                {t(skipped ? "rank.up.text.skipped" : "rank.up.text", { tier: name })}
              </Dialog.Description>
            </div>
            <ul aria-label={t("rank.ladder.label")} className="m-0 flex w-full list-none justify-between p-0">
              {TIERS.map((step) => (
                <li
                  key={step}
                  aria-current={step === tier ? "true" : undefined}
                  className={`caption flex w-16 flex-col items-center gap-1 ${step === tier ? "font-semibold text-text" : "text-text-muted"}`}
                >
                  <TierEmblem tier={step} size={24} decorative className={step === tier ? "" : "opacity-40"} />
                  {t(TIER_KEY[step])}
                </li>
              ))}
            </ul>
          </div>
          <div className="px-4 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))]">
            <Button ref={proceed} size="lg" className="w-full" onClick={onClose}>
              {t("rank.up.continue")}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

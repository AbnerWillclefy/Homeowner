import type { LucideIcon } from "lucide-react";
import { useI18n } from "../shared/i18n/I18nProvider";

/** Revenue's hero: the app's name and a stack of coins with a sprout (the artboards' `rev` subject), and the step's `pin` beside the sprout (`.en-pin`). Decorative, theme tokens only, no mascot. */
export function EntryIllustration({ pin: Pin }: { pin?: LucideIcon }) {
  const { t } = useI18n();
  return (
    <>
      <span aria-hidden className="absolute inset-x-0 top-6 text-center text-lg font-bold tracking-tight text-on-hero desktop:inset-x-auto desktop:left-8 desktop:top-8 desktop:text-xl">
        {t("app.name")}
      </span>
      <svg viewBox="0 0 240 200" className="h-full" aria-hidden="true">
        <ellipse className="fill-hero-line/40" cx="120" cy="184" rx="100" ry="10" />
        {[164, 148, 132, 116].map((y) => (
          <g key={y}>
            {y === 164 && <ellipse className="fill-cat-household-bills" cx="110" cy="178" rx="38" ry="8" />}
            <rect className="fill-cat-household-bills" x="72" y={y} width="76" height="14" rx="2" />
            <ellipse className="fill-warning" cx="110" cy={y} rx="38" ry="8" />
          </g>
        ))}
        <ellipse className="fill-cat-household-bills" cx="110" cy="116" rx="22" ry="4" />
        <rect className="fill-cat-household-bills" x="150" y="166" width="56" height="12" rx="2" />
        <ellipse className="fill-cat-household-bills" cx="178" cy="178" rx="28" ry="6" />
        <ellipse className="fill-warning" cx="178" cy="166" rx="28" ry="6" />
        <path className="stroke-brand" d="M110 116c0-22 2-38 4-56" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path className="fill-brand" d="M111 88C84 88 70 70 72 52c20-2 38 12 39 36z" />
        <path className="fill-hero-line" d="M113 72c6-24 30-36 52-30-2 22-26 36-52 30z" />
        <path className="fill-brand" d="M114 62c-6-14-2-26 6-32 8 10 6 24-6 32z" />
        <path className="fill-on-hero-muted" d="M44 70l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM196 96l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
        <circle className="fill-on-hero-muted" cx="186" cy="34" r="3" />
        <circle className="fill-on-hero-muted" cx="54" cy="128" r="2.5" />
      </svg>
      {Pin && (
        <span aria-hidden className="absolute left-1/2 top-1/2 grid size-12 translate-x-8 -translate-y-16 place-items-center rounded-full bg-on-hero text-hero shadow-md desktop:size-20">
          <Pin className="size-6 desktop:size-10" />
        </span>
      )}
    </>
  );
}

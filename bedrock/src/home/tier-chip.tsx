import { Shield } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";
import { TierEmblem, type Tier } from "./tier-emblem";

type TierChipProps = Omit<ComponentProps<"button">, "children" | "aria-label"> & {
  tier: Tier;
  /** The tier's name as the Resident reads it, such as "Ouro". */
  name: string;
  /** The second line, such as "faltam 1.240" or "até 28/11". */
  sub: string;
  /** A shield before the second line: the tier holds for a few days. */
  shielded?: boolean;
  /** Required: the accessible name, such as "Nível Ouro: faltam 1.240 pontos para o próximo nível". */
  label: string;
};

/**
 * The Resident's tier in a button: the emblem, the tier's name and one muted line (the distance to the next tier,
 * the protection date, or what to do first). Calm at every number: the same neutral colours whatever the points
 * did. Tapping opens the tier `Sheet`. Home layer.
 */
export function TierChip({ tier, name, sub, shielded, label, className, type = "button", ...props }: TierChipProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        "inline-flex min-h-control-md max-w-full items-center gap-2 rounded-full border border-border bg-surface pr-4 pl-2 text-text cursor-pointer outline-none touch-target max-tablet:min-h-control-lg pointer-coarse:min-h-control-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        className,
      )}
      {...props}
    >
      {/* In a narrower `@container` than the chip needs (the largest text size on a small phone) the name and line take its room: the tier is written in them. */}
      <TierEmblem tier={tier} size={24} decorative className="@max-[8.4rem]:hidden" />
      <span className="flex min-w-0 flex-col text-start">
        <span className="text-sm leading-4 font-semibold">{name}</span>
        {/* A space for the readers of the text: the name and the line are one phrase to the accessible name check. */}
        {" "}
        <span className="inline-flex items-center gap-1 text-xs leading-4 font-medium tabular-nums text-text-muted">
          {shielded && <Shield aria-hidden className="size-3.5" />}
          {sub}
        </span>
      </span>
    </button>
  );
}

export type { TierChipProps };

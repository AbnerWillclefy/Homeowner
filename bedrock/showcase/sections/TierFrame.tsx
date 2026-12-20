import { Avatar } from "../../src";
import { TierFrame, type Tier } from "../../src/home";
import type { Locale } from "../App";
import { Section } from "../Section";

const TIERS: Tier[] = ["bronze", "silver", "gold", "platinum", "diamond"];

export default function TierFrameSection({ locale }: { locale: Locale }) {
  return (
    <Section name="TierFrame">
      <p className="body text-text-muted">{locale === "en" ? "Decorative: the tier is written beside it." : "Decorativa: o nível vem escrito ao lado."}</p>
      <ul className="m-0 flex list-none flex-wrap items-center gap-6 p-0">
        {TIERS.map((tier, i) => (
          <li key={tier}>
            <TierFrame tier={tier} size={i === 4 ? "lg" : i % 2 ? "sm" : "md"}>
              <Avatar size={i === 4 ? "lg" : i % 2 ? "sm" : "md"} initials="AM" />
            </TierFrame>
          </li>
        ))}
      </ul>
    </Section>
  );
}

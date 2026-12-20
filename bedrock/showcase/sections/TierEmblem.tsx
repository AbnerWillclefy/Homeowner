import { TierEmblem, type Tier } from "../../src/home";
import type { Locale } from "../App";
import { Section } from "../Section";

const TIERS: [Tier, { "pt-BR": string; en: string }][] = [
  ["bronze", { "pt-BR": "Bronze", en: "Bronze" }],
  ["silver", { "pt-BR": "Prata", en: "Silver" }],
  ["gold", { "pt-BR": "Ouro", en: "Gold" }],
  ["platinum", { "pt-BR": "Platina", en: "Platinum" }],
  ["diamond", { "pt-BR": "Diamante", en: "Diamond" }],
];

export default function TierEmblemSection({ locale }: { locale: Locale }) {
  const level = locale === "en" ? "Tier" : "Nível";
  return (
    <Section name="TierEmblem">
      <ul className="flex flex-wrap items-end gap-6 m-0 list-none p-0">
        {TIERS.map(([tier, names]) => (
          <li key={tier} className="flex flex-col items-center gap-2">
            <TierEmblem tier={tier} size={56} label={`${level} ${names[locale]}`} />
            <span className="caption text-text-muted">{names[locale]}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-end gap-4">
        {[16, 24, 40, 56].map((size) => (
          <TierEmblem key={size} tier="gold" size={size} decorative />
        ))}
      </div>
    </Section>
  );
}

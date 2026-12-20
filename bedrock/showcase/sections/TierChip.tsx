import { TierChip } from "../../src/home";
import type { Locale } from "../App";
import { Section } from "../Section";

const strings = {
  "pt-BR": {
    normal: { name: "Ouro", sub: "faltam 1.240", label: "Nível Ouro: faltam 1.240 pontos para o próximo nível" },
    protectedChip: { name: "Ouro", sub: "até 28/11", label: "Nível Ouro: protegido até 28 de novembro" },
    start: { name: "Bronze", sub: "sem pontos", label: "Nível Bronze: sem pontos" },
    max: { name: "Diamante", sub: "nível máximo", label: "Nível Diamante: nível máximo" },
  },
  en: {
    normal: { name: "Gold", sub: "1,240 to go", label: "Tier Gold: 1,240 points to the next tier" },
    protectedChip: { name: "Gold", sub: "until 11/28", label: "Tier Gold: protected until November 28" },
    start: { name: "Bronze", sub: "no points", label: "Tier Bronze: no points" },
    max: { name: "Diamond", sub: "top tier", label: "Tier Diamond: top tier" },
  },
};

export default function TierChipSection({ locale }: { locale: Locale }) {
  const t = strings[locale];
  return (
    <Section name="TierChip">
      <div className="flex flex-wrap gap-2">
        <TierChip tier="gold" {...t.normal} />
        <TierChip tier="gold" shielded {...t.protectedChip} />
        <TierChip tier="bronze" {...t.start} />
        <TierChip tier="diamond" {...t.max} />
      </div>
    </Section>
  );
}

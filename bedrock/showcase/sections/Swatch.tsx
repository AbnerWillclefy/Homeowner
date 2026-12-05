import { Swatch, type SwatchColor } from "../../src/finance";
import type { Locale } from "../App";
import { Section } from "../Section";

const text = {
  "pt-BR": { positive: "Entradas", danger: "Saídas", brand: "Marca", warning: "Atenção", housing: "Moradia", groceries: "Mercado" },
  en: { positive: "Income", danger: "Spending", brand: "Brand", warning: "Warning", housing: "Housing", groceries: "Groceries" },
};

export default function SwatchSection({ locale }: { locale: Locale }) {
  const t = text[locale];
  return (
    <Section name="Swatch">
      <ul className="flex flex-wrap gap-6">
        {(Object.keys(t) as (keyof typeof t & SwatchColor)[]).map((c) => (
          <li key={c} className="inline-flex items-center gap-2 body text-text">
            <Swatch color={c} />
            {t[c]}
          </li>
        ))}
      </ul>
    </Section>
  );
}

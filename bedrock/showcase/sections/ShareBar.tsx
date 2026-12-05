import { ShareBar } from "../../src/finance";
import type { Locale } from "../App";
import { Section } from "../Section";

const text = {
  "pt-BR": "Moradia 68%, Mercado 12%, Restaurantes 7,5%, resto 12,5%",
  en: "Housing 68%, Groceries 12%, Eating out 7.5%, rest 12.5%",
};

export default function ShareBarSection({ locale }: { locale: Locale }) {
  return (
    <Section name="ShareBar">
      <div className="max-w-md">
        <ShareBar
          label={text[locale]}
          segments={[
            { category: "housing", share: 0.68 },
            { category: "groceries", share: 0.12 },
            { category: "eating-out", share: 0.075 },
            { category: "other", share: 0.125 },
          ]}
        />
      </div>
    </Section>
  );
}

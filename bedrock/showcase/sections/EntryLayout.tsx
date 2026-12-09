import { useState } from "react";
import { Button, EntryLayout, Input } from "../../src";
import type { Locale } from "../App";
import { Section } from "../Section";

const strings = {
  "pt-BR": {
    name: "EntryLayout",
    next: "Próximo passo",
    steps: ["Entrar", "Confirme o seu e-mail"],
    long: "Crie a sua conta e comece a organizar a casa com quem mora com você",
    sub: "Leva menos de um minuto.",
    email: "E-mail",
    footer: "Já tem conta? Entrar",
  },
  en: {
    name: "EntryLayout",
    next: "Next step",
    steps: ["Sign in", "Confirm your e-mail"],
    long: "Create your account and start organising the home with the people who live in it",
    sub: "It takes less than a minute.",
    email: "E-mail",
    footer: "Have an account? Sign in",
  },
};

// A tile of the page: the layout is min-h-dvh, so the frame clips it to a phone-sized window.
function Art() {
  return (
    <svg aria-hidden viewBox="0 0 120 100" className="h-full">
      <rect x="28" y="44" width="64" height="44" className="fill-on-hero" />
      <path d="M18 48 60 12l42 36z" className="fill-brand" />
    </svg>
  );
}

export default function EntryLayoutSection({ locale }: { locale: Locale }) {
  const t = strings[locale];
  const [step, setStep] = useState(0);
  const next = () => setStep((s) => (s + 1) % 2);
  const frame = "h-[640px] overflow-auto rounded-lg border border-border";
  const form = (
    <div className="flex flex-col gap-4">
      <Input label={t.email} type="email" />
      <Button onClick={next}>{t.next}</Button>
    </div>
  );
  return (
    <Section name={t.name}>
      <div className="flex flex-col gap-4">
        <div className={frame}>
          <EntryLayout illustration={<Art />} title={t.steps[step]!} subtitle={t.sub} stepKey={String(step)} celebrate={step === 1} footer={<span>{t.footer}</span>}>
            {form}
          </EntryLayout>
        </div>
        <div className={`${frame} entry-blue`}>
          <EntryLayout illustration={<Art />} title={t.long} subtitle={t.sub} celebrate footer={<span>{t.footer}</span>}>
            {form}
          </EntryLayout>
        </div>
      </div>
    </Section>
  );
}

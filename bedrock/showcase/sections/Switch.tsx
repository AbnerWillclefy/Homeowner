import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Switch } from "../../src";
import type { Locale } from "../App";
import { Section } from "../Section";

const strings = {
  "pt-BR": { name: "Switch", reminder: "Lembrar 3 dias antes do vencimento", hide: "Ocultar valores", locked: "Sincronizar com o banco", chem: "Produtos químicos", chemCaption: "1 afazer exige" },
  en: { name: "Switch", reminder: "Remind 3 days before the due date", hide: "Hide amounts", locked: "Sync with the bank", chem: "Strong chemicals", chemCaption: "1 Chore needs this" },
};

export default function SwitchSection({ locale }: { locale: Locale }) {
  const t = strings[locale];
  const [reminder, setReminder] = useState(true);
  const [hide, setHide] = useState(false);
  const [chem, setChem] = useState(true);
  return (
    <Section name={t.name}>
      <div className="flex max-w-sm flex-col">
        <Switch label={t.reminder} checked={reminder} onCheckedChange={setReminder} />
        <Switch label={t.hide} checked={hide} onCheckedChange={setHide} />
        <Switch label={t.locked} checked disabled />
        <Switch
          label={t.chem}
          caption={t.chemCaption}
          leading={<span aria-hidden className="inline-flex size-10 items-center justify-center rounded-md bg-surface-hover text-text-muted"><ShieldAlert className="size-5" /></span>}
          checked={chem}
          onCheckedChange={setChem}
        />
      </div>
    </Section>
  );
}

import { LogOut } from "lucide-react";
import { useState } from "react";
import { Button, Dialog } from "../../src";
import type { Locale } from "../App";
import { Section } from "../Section";

const strings = {
  "pt-BR": { name: "Dialog", open: "Excluir conta", title: "Excluir conta?", description: "Isso apaga seus dados e não dá para desfazer.", cancel: "Cancelar", confirm: "Excluir", leave: "Sair do lar", leaveTitle: "Sair deste lar?", leaveText: "Isto não dá para desfazer.", leaveOne: "Suas preferências para os afazeres dele são apagadas.", leaveTwo: "Sua energia base vai com você.", leaveConfirm: "Sair do lar" },
  en: { name: "Dialog", open: "Delete account", title: "Delete account?", description: "This erases your data and cannot be undone.", cancel: "Cancel", confirm: "Delete", leave: "Leave home", leaveTitle: "Leave this home?", leaveText: "This cannot be undone.", leaveOne: "Your preferences for its chores are erased.", leaveTwo: "Your base energy goes with you.", leaveConfirm: "Leave home" },
};

export default function DialogSection({ locale }: { locale: Locale }) {
  const t = strings[locale];
  const [open, setOpen] = useState(false);
  const [leave, setLeave] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <Section name={t.name}>
      <div>
        <Dialog
          open={open}
          onOpenChange={setOpen}
          trigger={<Button variant="secondary">{t.open}</Button>}
          title={t.title}
          description={t.description}
          cancelLabel={t.cancel}
          confirmLabel={t.confirm}
          onConfirm={() => setOpen(false)}
        />
      </div>
      <div>
        <Dialog
          open={leave}
          onOpenChange={setLeave}
          trigger={<Button variant="secondary">{t.leave}</Button>}
          icon={LogOut}
          layout="stacked"
          title={t.leaveTitle}
          description={
            <>
              <p className="m-0">{t.leaveText}</p>
              <ul className="m-0 flex list-disc flex-col gap-2 ps-5 [&_li]:m-0">
                <li>{t.leaveOne}</li>
                <li>{t.leaveTwo}</li>
              </ul>
            </>
          }
          cancelLabel={t.cancel}
          confirmLabel={t.leaveConfirm}
          pending={pending}
          onConfirm={() => {
            setPending(true);
            setTimeout(() => {
              setPending(false);
              setLeave(false);
            }, 800);
          }}
        />
      </div>
    </Section>
  );
}

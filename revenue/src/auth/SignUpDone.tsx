import { Button } from "@homeowner/bedrock";
import { CircleCheck } from "lucide-react";
import { useI18n } from "../shared/i18n/I18nProvider";
import { EntryPage } from "./EntryPage";

/** After the code is confirmed: the account exists, and the access is still the administrator's to grant. */
export function SignUpDone({ onSignIn }: { onSignIn: () => void }) {
  const { t } = useI18n();
  return (
    <EntryPage title={t("signUpDone.title")} subtitle={t("signUpDone.intro")} stepKey="sign-up-done" hero="tall" celebrate>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {(["signUpDone.confirmed", "signUpDone.password", "signUpDone.access"] as const).map((item) => (
          <li key={item} className="body flex items-center gap-2">
            <CircleCheck aria-hidden className="size-4 shrink-0 text-positive" />
            {t(item)}
          </li>
        ))}
      </ul>
      <Button size="lg" onClick={onSignIn}>
        {t("signUpDone.submit")}
      </Button>
    </EntryPage>
  );
}

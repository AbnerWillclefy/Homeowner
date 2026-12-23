import { Button, DescriptionList, type DescriptionListItem } from "@homeowner/bedrock";
import { KeyRound, LogOut } from "lucide-react";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { SheetRow } from "../../../shared/ui/SheetRow";

interface Props {
  email: string | null;
  offline: boolean;
  onSignOut(): void;
}

/** The account row of Me: its Sheet says who is signed in, reassures that the data stays, and has Sign out at the foot. */
export function AccountRow({ email, offline, onSignOut }: Props) {
  const { t } = useI18n();
  const items: DescriptionListItem[] = [{ label: t("me.account.signedInAs"), value: <span className="body-strong">{email ?? t("signedIn.emailFallback")}</span> }];
  // The "Lar" row waits for the Home to have a name (#959): the API has none yet.
  return (
    <SheetRow
      icon={<RowTile icon={KeyRound} />}
      title={t("me.account.title")}
      caption={t("me.account.caption")}
      footer={
        <Button variant="secondary" size="lg" icon={LogOut} className="w-full text-danger" onClick={onSignOut}>
          {t("signedIn.signOut")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <DescriptionList items={items} />
        <p className="body my-0 text-text-muted">{t("me.account.keep")}</p>
        {offline && (
          <p role="status" className="my-0 text-text-muted">
            {t("signedIn.offline")}
          </p>
        )}
      </div>
    </SheetRow>
  );
}

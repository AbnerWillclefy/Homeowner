import { Button, EntryLayout } from "@homeowner/bedrock";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../shared/i18n/I18nProvider";
import { Preferences } from "../shared/Preferences";
import { EntryIllustration } from "./EntryIllustration";

/** The frame of every signed-out screen and no-access: Bedrock's entry layout with Revenue's illustration, `Preferences` in the footer and an optional back control. */
export function EntryPage({
  title,
  subtitle,
  stepKey,
  celebrate,
  onBack,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  stepKey: string;
  celebrate?: boolean;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <EntryLayout
      illustration={<EntryIllustration />}
      title={title}
      subtitle={subtitle}
      stepKey={stepKey}
      celebrate={celebrate}
      footer={
        <>
          {footer}
          {onBack && (
            <Button variant="ghost" icon={ArrowLeft} onClick={onBack}>
              {t("auth.back")}
            </Button>
          )}
          <Preferences />
        </>
      }
    >
      {children}
    </EntryLayout>
  );
}

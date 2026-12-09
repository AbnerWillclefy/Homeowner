import { Button, EntryLayout, type EntryLayoutProps } from "@homeowner/bedrock";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { useI18n } from "../shared/i18n/I18nProvider";
import { EntryIllustration } from "./EntryIllustration";

/** The frame of every signed-out screen and no-access, as the page's `<main>`: Bedrock's entry layout with Revenue's illustration (and the step's `pin`) and an optional back control. No language or theme control, as on the artboards: those come from the stored choice or the device, and Settings changes them. */
export function EntryPage({
  title,
  subtitle,
  stepKey,
  celebrate,
  overline,
  hero,
  pin,
  onBack,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  stepKey: string;
  celebrate?: boolean;
  overline?: string;
  hero?: EntryLayoutProps["hero"];
  /** A round badge on the subject naming the step (a mail on confirm). */
  pin?: LucideIcon;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <main id="main" tabIndex={-1} className="outline-none">
      <EntryLayout
        illustration={<EntryIllustration pin={pin} />}
        overline={overline}
        hero={hero}
        title={title}
        subtitle={subtitle}
        stepKey={stepKey}
        celebrate={celebrate}
        footer={
          (footer || onBack) && (
            <>
              {footer}
              {onBack && (
                <Button variant="ghost" icon={ArrowLeft} onClick={onBack}>
                  {t("auth.back")}
                </Button>
              )}
            </>
          )
        }
      >
        {children}
      </EntryLayout>
    </main>
  );
}

/** A link inside a sentence of the entry screens ("Novo por aqui? Criar conta"), drawn as the artboards' `.br-link`: brand ink, no box. */
export function EntryLink({ small, ...props }: Omit<ComponentProps<"button">, "className"> & { /** 12px, for the link in a label row. */ small?: boolean }) {
  return (
    <button
      type="button"
      className={`${small ? "caption font-bold" : "body-strong"} m-0 cursor-pointer border-0 bg-transparent p-0 text-brand hover:underline focus-visible:outline-2 focus-visible:outline-focus`}
      {...props}
    />
  );
}

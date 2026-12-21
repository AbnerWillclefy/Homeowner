import { Banner, Button } from "@homeowner/bedrock";
import { Info, TriangleAlert, User } from "lucide-react";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { ME_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { useOnline } from "../../../shared/useOnline";
import { OnboardHomeFields } from "../../onboarding/components/OnboardHomeFields";
import { useOnboardHome } from "../../onboarding/hooks/useOnboardHome";
import type { Home } from "../api/api";
import { CREATE_FAILURE_KEY } from "../logic/failureMessages";
import { leftLineKey } from "../logic/leftLine";

interface Props {
  /** The Home this session's Resident just left, or null on a later sign-in or after a reload. */
  left: { name: string } | null;
  onSaved(home: Home): void;
  /** The person already had a Home, and it was loaded instead of a new one made. */
  onRecovered(home: Home): void;
}

/**
 * What every Home tab shows for a signed-in Resident with no Home (NoHome.dc.html): no tab bar, a top bar whose "Eu" opens
 * Me (sign out, appearance, language), the one `h1`, the line saying which Home was left, and the onboarding Home step's
 * choice and fields. It sits inside the Shell's own `main`. Right after a leave the Leave Row that opened the Dialog is
 * gone, so focus goes to the `h1`.
 */
export function NoHome({ left, onSaved, onRecovered }: Props) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const online = useOnline();
  const form = useOnboardHome({ onSaved, onRecovered });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { pending, failed } = form;

  // After the Dialog has closed and given up its focus, not before: its own return finds no opener and drops focus on the body.
  useEffect(() => {
    if (left === null) return;
    const id = setTimeout(() => headingRef.current?.focus());
    return () => clearTimeout(id);
  }, [left]);

  return (
    <div className="flex min-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col">
      <div className="flex items-center justify-between pt-2">
        <span className="body font-medium text-text-muted">{t("app.name")}</span>
        <Button variant="ghost" size="lg" icon={User} disabled={pending} onClick={() => void navigate(ME_PATH)}>
          {t("nav.me")}
        </Button>
      </div>
      <div className="flex flex-1 flex-col gap-6 pt-2 pb-4">
        <div className="flex flex-col gap-2">
          <h1 ref={headingRef} tabIndex={-1} className="page-title my-0 text-balance focus:outline-none">
            {t("noHome.heading")}
          </h1>
          {left !== null && (
            <p role="status" className="body my-0 flex items-center gap-2 text-text-muted">
              <Info aria-hidden="true" size={16} className="shrink-0" />
              <span>{t(leftLineKey(left.name), { name: left.name })}</span>
            </p>
          )}
        </div>
        {failed !== null && <Banner tone="danger" icon={TriangleAlert}>{t(CREATE_FAILURE_KEY[failed])}</Banner>}
        <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0">
          <OnboardHomeFields form={form} />
        </fieldset>
      </div>
      <div className="sticky bottom-0 bg-bg pt-2 pb-8">
        <Button size="lg" className="w-full" loading={pending} disabled={!online} onClick={form.submit}>
          {pending ? t("noHome.creating") : failed !== null ? t("onboarding.retry") : t("onboarding.next")}
        </Button>
      </div>
    </div>
  );
}

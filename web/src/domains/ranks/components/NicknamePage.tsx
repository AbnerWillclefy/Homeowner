import { Banner, Button, Input, List, Row, SectionHeading } from "@homeowner/bedrock";
import { TierEmblem } from "@homeowner/bedrock/home";
import { Eye, Lock } from "lucide-react";
import type { FormEvent } from "react";
import { useShell } from "../../../app/components/ShellContext";
import { RANKING_NICKNAME_LINK_ID } from "../../../app/logic/meRows";
import { RANKING_PATH } from "../../../app/logic/routes";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { UpLink } from "../../../shared/navigation/GoUp";
import { BackLink } from "../../../shared/ui/BackLink";
import { MeLoadFailed } from "../../profile/components/MeLoadFailed";
import { useMe } from "../../profile/hooks/useMe";
import type { Rank } from "../api/api";
import { useNicknameForm } from "../hooks/useNicknameForm";
import { showControls } from "../logic/nickname";
import { formatCount } from "../logic/rankingText";
import { TIER_KEY } from "../logic/tierKey";

const PUBLIC_FIELDS = ["nickname.public.nickname", "nickname.public.tier", "nickname.public.points", "nickname.public.position"] as const satisfies readonly MessageKey[];

/**
 * The form to join the ranking, rename or leave: a page under the ranking, not a dialog. It says first what becomes
 * public (the nickname, the tier, the points and the position, and nothing else), and shows the row as everyone will
 * see it. Joining offers "Agora não"; renaming offers "Sair do ranking", which leaves at once with no confirmation
 * (ADR 0039). Back and "Agora não" return to the ranking with focus on the link that opened this form.
 */
export function NicknamePage() {
  const { t } = useI18n();
  const { rank } = useShell();
  const me = useMe();
  const current = me.state.kind === "ready" ? me.state.me.nickname : null;
  // The title says what the form does; while the User is read it is the screen's name, so it never changes under the Resident.
  const title = me.state.kind !== "ready" ? "ranking.title" : current === null ? "nickname.title.join" : "nickname.title.rename";
  return (
    // min-h fills the screen inside the frame's safe-area padding (this page draws no tab bar), so the actions sit at the foot as the artboard draws them.
    <div className="flex min-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col gap-6 pb-8">
      <div>
        <BackLink to={RANKING_PATH} label={t("nickname.back")} focusId={RANKING_NICKNAME_LINK_ID} />
        <h1 className="page-title my-0 pt-2">{t(title)}</h1>
      </div>
      {me.state.kind === "ready" && <NicknameForm current={current} rank={rank.rank} />}
      {me.state.kind === "loading" && <p role="status" className="my-2">{t("profile.loading")}</p>}
      {me.state.kind === "failed" && <MeLoadFailed className="items-start" />}
    </div>
  );
}

function NicknameForm({ current, rank }: { current: string | null; rank: Rank | null }) {
  const { t, locale } = useI18n();
  const form = useNicknameForm(current);
  const renaming = current !== null;

  function submit(event: FormEvent) {
    event.preventDefault();
    form.submit();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-6">
      {form.leaveFailed && <Banner tone="danger">{t("nickname.error.leave")}</Banner>}
      {form.offline && <Banner tone="warning">{t("nickname.offline")}</Banner>}
      {rank !== null && (
        <div className="flex flex-col gap-2">
          <SectionHeading variant="label" title={t("nickname.preview")} />
          <List>
            <Row
              leading={<span className="min-w-8 text-center text-base/6 font-semibold text-text-muted">?</span>}
              title={showControls(form.value.trim()) || "…"}
              caption={
                <span className="inline-flex items-center gap-1 align-middle">
                  <TierEmblem tier={rank.tier} size={16} decorative />
                  {t(TIER_KEY[rank.tier])}
                </span>
              }
              trailing={<span className="text-sm/5 font-semibold tabular-nums text-text-muted">{formatCount(locale, rank.points)}</span>}
            />
          </List>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <SectionHeading variant="label" title={t("nickname.public")} />
        <List>
          {PUBLIC_FIELDS.map((key) => (
            <li key={key} data-slot="row" className="m-0 flex min-h-12 items-center gap-4 px-4 text-text">
              <Eye size={20} aria-hidden="true" className="shrink-0 text-text-muted" />
              <span className="body-strong">{t(key)}</span>
            </li>
          ))}
        </List>
        <p className="caption m-0 flex items-start gap-1 text-text-muted">
          <Lock size={12} aria-hidden="true" className="mt-1 shrink-0" />
          {t("nickname.private")}
        </p>
      </div>
      {/* No maxLength on purpose: a paste over the limit must show the message, not be cut silently. */}
      <Input
        label={t("nickname.field")}
        // The count is not announced on every key: the error message is the live part.
        labelEnd={t("nickname.count", { count: form.count, max: form.max })}
        hint={t("nickname.help")}
        error={form.problem === null ? undefined : t(form.problem)}
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        // Read-only, not disabled, while saving: a disabled field would drop the focus the Resident needs back when the answer is a refusal.
        readOnly={form.saving}
        className={form.saving ? "opacity-(--opacity-disabled)" : undefined}
        value={form.value}
        onChange={(event) => form.change(event.target.value)}
      />
      <div className="mt-auto flex flex-col gap-2">
        <Button type="submit" size="lg" className="w-full" disabled={!form.canSave} loading={form.saving}>
          {t(form.saving ? "nickname.saving" : renaming ? "nickname.save" : "nickname.join")}
        </Button>
        {renaming ? (
          <Button type="button" variant="ghost" size="lg" className="w-full" disabled={form.busy} loading={form.leaving} onClick={form.leave}>
            {t("nickname.leave")}
          </Button>
        ) : (
          <Button asChild variant="ghost" size="lg" className="w-full">
            <UpLink to={RANKING_PATH} focusId={RANKING_NICKNAME_LINK_ID}>
              {t("nickname.notNow")}
            </UpLink>
          </Button>
        )}
      </div>
    </form>
  );
}

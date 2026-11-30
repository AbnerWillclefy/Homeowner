import { EmptyState, List, Row, SectionHeading, Select, Sheet, Skeleton } from "@homeowner/bedrock";
import { ChoreIcon } from "@homeowner/bedrock/home";
import { ChevronRight, History, SearchX } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { CHIP } from "../../../shared/ui/chip";
import { useChores } from "../../chores/hooks/useChores";
import { choreCategory } from "../../chores/logic/choreCategory";
import { formatTime } from "../../dayplan/logic/format";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import type { HistoryEntry } from "../api/api";
import type { HistoryFilters } from "../api/queries";
import { useHistory } from "../hooks/useHistory";
import { dayHeading, dayHeadingText } from "../logic/dayHeading";
import { residentsLine } from "../logic/history";
import { Avatar } from "./Avatar";
import { EditCompletionSheet } from "./EditCompletionSheet";

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  returnFocusRef: RefObject<HTMLElement | null>;
  /** The Home's zone, for the times. */
  timeZone: string;
}

/** The Select's "no Chore filter" value: an item's value cannot be empty. */
const ALL_CHORES = "all";

/** Every Completion of the Home by day, newest first, with filters; older ones load as the end is reached. */
export function HistorySheet({ open, onOpenChange, returnFocusRef, timeZone }: Props) {
  const { t } = useI18n();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t("history.title")} returnFocusRef={returnFocusRef} closeLabel={t("history.close")} size="full">
      {/* Mounted only while open, so the filters start empty each time. */}
      <HistoryBody timeZone={timeZone} />
    </Sheet>
  );
}

function HistoryBody({ timeZone }: { timeZone: string }) {
  const { t, locale } = useI18n();
  const { residents } = useShell();
  const chores = useChores();
  const [filters, setFilters] = useState<HistoryFilters>({});
  const history = useHistory(filters);
  const filtered = Object.values(filters).some(Boolean);
  const set = (change: HistoryFilters) => setFilters((now) => ({ ...now, ...change }));

  // The strip is every Category the list offers plus any a Chore is under, resolved to ids the app knows.
  const categoryIds =
    chores.state.kind === "ready"
      ? [...new Set([...chores.state.categories, ...chores.state.chores.map((chore) => chore.category)].map((id) => choreCategory(id).id))]
      : [];
  const choreOptions =
    chores.state.kind === "ready"
      ? [...chores.state.chores].sort((a, b) => a.name.localeCompare(b.name, locale)).map((chore) => ({ value: chore.id, label: chore.name }))
      : [];
  const words = { today: t("resident.day.today"), yesterday: t("resident.day.yesterday") };

  // The sentinel after the last group asks for the next page as it scrolls into view.
  const { hasNext, fetchingNext, moreFailed, fetchNext } = history;
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNext || fetchingNext || moreFailed) return;
    const observer = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && fetchNext());
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNext, fetchingNext, moreFailed, fetchNext, history.groups.length]);

  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex flex-col gap-2">
        <span className="label text-text-muted" id="history-residents">{t("history.filter.residents")}</span>
        <div role="group" aria-labelledby="history-residents" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <button type="button" aria-pressed={!filters.resident} onClick={() => set({ resident: undefined })} className={CHIP}>
            {t("history.filter.all")}
          </button>
          {residents.state.kind === "ready" &&
            residents.state.residents.map((resident) => (
              <button
                key={resident.id}
                type="button"
                aria-pressed={filters.resident === resident.id}
                onClick={() => set({ resident: filters.resident === resident.id ? undefined : resident.id })}
                className={`${CHIP} pl-1`}
              >
                <Avatar resident={resident} size="sm" />
                {resident.name}
              </button>
            ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="label text-text-muted" id="history-categories">{t("history.filter.categories")}</span>
        <div role="group" aria-labelledby="history-categories" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <button type="button" aria-pressed={!filters.category} onClick={() => set({ category: undefined })} className={CHIP}>
            {t("chores.filter.all")}
          </button>
          {categoryIds.map((id) => (
            <button key={id} type="button" aria-pressed={filters.category === id} onClick={() => set({ category: filters.category === id ? undefined : id })} className={CHIP}>
              <ChoreIcon size="sm" category={choreCategory(id)} />
              {labelText(t, categoryLabel(id))}
            </button>
          ))}
        </div>
      </div>
      <Select
        label={t("history.filter.chore")}
        options={[{ value: ALL_CHORES, label: t("history.filter.allChores") }, ...choreOptions]}
        value={filters.chore ?? ALL_CHORES}
        onValueChange={(value) => set({ chore: value === ALL_CHORES ? undefined : value })}
      />

      {history.loading && <HistorySkeleton label={t("history.loading")} />}
      {history.failed && (
        <div className="flex flex-col items-start gap-3 py-3">
          <p role="alert" className="my-0 text-danger">{t("history.error")}</p>
          <Button variant="secondary" onClick={history.retry}>{t("home.retry")}</Button>
        </div>
      )}
      {history.today !== undefined && history.groups.length === 0 && (
        <EmptyState
          {...(filtered
            ? { kind: "no-results" as const, icon: SearchX, title: t("history.noResults.title"), message: "", action: { label: t("history.noResults.clear"), onClick: () => setFilters({}) } }
            : { icon: History, title: t("history.empty.title"), message: t("history.empty.message") })}
        />
      )}
      {history.groups.map((group) => (
        <section key={group.day} aria-labelledby={`history-${group.day}`} className="mt-0 flex flex-col gap-2">
          <SectionHeading variant="label" as="h2" id={`history-${group.day}`} title={dayHeadingText(dayHeading(group.day, history.today ?? group.day), locale, words, history.today)} />
          <List>
            {group.entries.map((entry) => (
              <HistoryItem
                key={entry.id}
                entry={entry}
                // A Chore that is gone from the list, or a list not read yet, falls back to who the entry names.
                people={chores.state.kind === "ready" ? chores.state.chores.find((chore) => chore.id === entry.choreId)?.people : undefined}
                today={history.today}
                timeZone={timeZone}
              />
            ))}
          </List>
        </section>
      ))}
      <div ref={sentinel} />
      {history.fetchingNext && <HistorySkeleton label={t("history.loading")} />}
      {moreFailed && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="my-0 text-danger">{t("history.error.more")}</p>
          <Button variant="secondary" onClick={fetchNext}>{t("home.retry")}</Button>
        </div>
      )}
      {!hasNext && !moreFailed && history.groups.length > 0 && <p className="my-0 text-center text-sm text-text-muted">{t("history.end")}</p>}
    </div>
  );
}

/**
 * One Completion. A plain Row when it can no longer be corrected; otherwise a button that opens the edit Sheet
 * (`aria-haspopup="dialog"`, and focus returns to it when the Sheet closes).
 */
function HistoryItem({ entry, people, today, timeZone }: { entry: HistoryEntry; people: number | undefined; today: string | undefined; timeZone: string }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const category = choreCategory(entry.category);
  const row = {
    leading: <ChoreIcon category={category} size="lg" />,
    title: entry.choreName,
    caption: t("history.meta", {
      category: labelText(t, categoryLabel(category.id)),
      time: formatTime(entry.completedAt, locale, timeZone),
      who: residentsLine(t, locale, entry.residents),
    }),
  };
  if (!entry.editable || today === undefined) return <Row {...row} />;
  return (
    <>
      <Row asChild {...row} trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}>
        <button ref={openerRef} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} />
      </Row>
      <EditCompletionSheet
        entry={entry}
        people={people ?? (entry.residents.length > 1 ? 2 : 1)}
        today={today}
        timeZone={timeZone}
        open={open}
        onOpenChange={setOpen}
        returnFocusRef={openerRef}
      />
    </>
  );
}

/** Three placeholder rows at a real Row's height, with the one status that announces the wait. */
function HistorySkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <List aria-hidden="true">
        {[0, 1, 2].map((n) => (
          <li key={n} className="my-0 flex min-h-16 items-center gap-4 px-4 py-2">
            <Skeleton className="size-11 shrink-0 rounded-md" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </span>
          </li>
        ))}
      </List>
    </div>
  );
}

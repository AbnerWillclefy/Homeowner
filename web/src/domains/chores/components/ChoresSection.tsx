import { ChoreIcon } from "@homeowner/bedrock/home";
import { List, Menu, EmptyState, SearchField, SectionHeading } from "@homeowner/bedrock";
import { Library, ListChecks, Plus, SearchX } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { createChore, updateChore, type Chore } from "../api/api";
import { useToast } from "../../../shared/ui/useToast";
import { useI18n } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { useReportFetching, useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import { TabBody } from "../../../app/components/TabBody";
import { TabHeader } from "../../../app/components/TabHeader";
import { useShell } from "../../../app/components/ShellContext";
import { CHORES_CATALOG_PATH } from "../../../app/logic/routes";
import { ChoreForm, type ResponsibleProps } from "./ChoreForm";
import { ChoresSkeleton } from "./ChoresSkeleton";
import { ChoreItem, choreRowId } from "./ChoreItem";
import { choreCategory } from "../logic/choreCategory";
import { CHIP } from "../../../shared/ui/chip";
import { LOAD_FAILURE_KEY } from "../logic/failureMessages";
import { filterChores } from "../logic/filter";
import { emptyForm, formFromChore } from "../logic/form";
import { groupByCategory } from "../logic/groups";
import { useChores } from "../hooks/useChores";

/** The query parameter that opens a Chore's edit form on arrival. */
export const EDIT_PARAM = "edit";

/**
 * Which Sheet is open: none, a new Chore (from the wrapper of the button that asked, in a Category when that was its
 * empty chip), or the Chore with this id.
 */
type Editing = { kind: "none" } | { kind: "new"; from: RefObject<HTMLDivElement | null>; category?: string } | { kind: "edit"; id: string };

/** The ids of what opens the Catalog page, which Chores puts focus back on when it returns (see `useFocusFromState`). */
const ADD_ID = "chores-add";
const EMPTY_ID = "chores-empty";

// React Query tells the list of a cache write in a timeout, so a frame alone can come before the list is drawn.
const afterDraw = (run: () => void) => setTimeout(() => requestAnimationFrame(run));

/**
 * A Home's Chores: a search, Category chips, then the Chores grouped by Category. "+" adds one by hand or from the
 * Catalog (a page of its own, `CatalogPage`); a tap on a row opens its Sheet, where it is edited or deleted (with Desfazer). Search and chip are
 * local: they start over each time the tab opens. Rendered inside the Home section, so it only exists while the
 * signed-in User has a Home.
 */
export function ChoresSection() {
  const { t } = useI18n();
  const toast = useToast();
  const { residents } = useShell();
  const navigate = useNavigate();
  const { state, refreshing, reload, upsert, forget, destroy } = useChores();
  // The page's one status announces the wait; the skeleton shows after 300ms. Only the first load and a Retry load.
  const showSkeleton = useReportFirstLoad(state.kind === "loading");
  // A refetch behind the cached lists shows the quiet indicator in the page header, never a skeleton.
  useReportFetching(refreshing);
  // A Task Sheet's two-person hint links here with ?edit=<choreId>, which opens that Chore's Sheet.
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<Editing>(() => {
    const id = params.get(EDIT_PARAM);
    return id ? { kind: "edit", id } : { kind: "none" };
  });
  const [query, setQuery] = useState("");
  // The chosen Category chip's id, or null for All.
  const [chip, setChip] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLDivElement>(null);
  const emptyChipRef = useRef<HTMLDivElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);

  // After a Chore goes away, the focused element is gone: land on the heading.
  function focusHeading() {
    afterDraw(() => headingRef.current?.focus());
  }

  const openCatalog = (focusId: string) => void navigate(CHORES_CATALOG_PATH, { state: { focusId } });

  // Back to what opened the Sheet: the Chore's row, or the last button of the wrapper that asked for a new one.
  // Looked up after the list has drawn what was saved. A new Chore can take its opener (an
  // empty state) away, so focus goes to "+"; with neither there, to the heading.
  const close = () => {
    if (editing.kind !== "none") {
      afterDraw(() => {
        const opener =
          editing.kind === "edit"
            ? document.getElementById(choreRowId(editing.id))
            : ([...(editing.from.current?.querySelectorAll("button") ?? [])].at(-1) ?? addRef.current?.querySelector("button"));
        (opener ?? headingRef.current)?.focus();
      });
    }
    setEditing({ kind: "none" });
    if (params.has(EDIT_PARAM)) setParams({}, { replace: true });
  };

  const onSaved = async (saved: Chore) => {
    await upsert(saved);
    toast.show({ messageKey: "chores.form.saved", tone: "success" });
    close();
  };

  // The Responsible field needs the shared Residents list, which is not ready while it loads or after it failed.
  const responsibleFor = (existing: Chore | null): ResponsibleProps => ({
    residents: residents.state.kind === "ready" ? residents.state.residents : null,
    reloadResidents: residents.reload,
    onStored: upsert,
    existing,
  });

  const ready = state.kind === "ready";
  const editedChore = ready && editing.kind === "edit" ? state.chores.find((chore) => chore.id === editing.id) : undefined;
  const clearFilters = () => {
    setQuery("");
    setChip(null);
  };

  // The chips: every Category the list offers, plus any a Chore is under, each resolved to an id the app knows.
  const chipIds = ready ? [...new Set([...state.categories, ...state.chores.map((chore) => chore.category)].map((id) => choreCategory(id).id))] : [];
  const groups = ready
    ? groupByCategory(filterChores(state.chores, query, chip, (chore) => choreCategory(chore.category).id), state.categories)
    : [];

  return (
    <section aria-labelledby="chores-heading" className="mt-0">
      <TabHeader
        id="chores-heading"
        headingRef={headingRef}
        title={t("chores.heading")}
        subtitle={ready ? (state.chores.length > 0 ? t("chores.count", { count: state.chores.length }) : t("chores.empty.subtitle")) : undefined}
        tools={
          ready &&
          state.chores.length > 0 && (
            <div id={ADD_ID} ref={addRef}>
              <Menu
                primary
                icon={Plus}
                label={t("chores.add")}
                closeLabel={t("chores.sheet.close")}
                items={[
                  { label: t("chores.menu.new"), icon: Plus, onSelect: () => setEditing({ kind: "new", from: addRef }) },
                  { label: t("chores.menu.catalog"), icon: Library, onSelect: () => openCatalog(ADD_ID) },
                ]}
              />
            </div>
          )
        }
      />

      <TabBody>
      {showSkeleton && <ChoresSkeleton />}

      {state.kind === "failed" && (
        <>
          <p role="alert" className="my-0 text-danger">
            {t(LOAD_FAILURE_KEY[state.reason])}
          </p>
          {state.reason !== "not-signed-in" && (
            <Button variant="secondary" onClick={reload} className="self-start">
              {t("chores.retry")}
            </Button>
          )}
        </>
      )}

      {ready && (
        <>
          {state.chores.length === 0 ? (
            <div id={EMPTY_ID} ref={emptyRef}>
              <EmptyState
                icon={ListChecks}
                title={t("chores.empty.title")}
                message={t("chores.empty.message")}
                action={{ label: t("chores.empty.suggest"), icon: Library, onClick: () => openCatalog(EMPTY_ID) }}
                secondaryAction={{ label: t("chores.empty.scratch"), icon: Plus, onClick: () => setEditing({ kind: "new", from: emptyRef }) }}
              />
            </div>
          ) : (
            <>
              <SearchField
                label={t("chores.search.label")}
                placeholder={t("chores.search.label")}
                clearLabel={t("chores.search.clear")}
                value={query}
                onValueChange={setQuery}
              />
              {/* The strip scrolls sideways: pt-BR's long Category names do not fit one row. */}
              <div role="group" aria-label={t("chores.filter.label")} className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                <button type="button" aria-pressed={chip === null} onClick={() => setChip(null)} className={CHIP}>
                  {t("chores.filter.all")}
                </button>
                {chipIds.map((id) => (
                  <button key={id} type="button" aria-pressed={chip === id} onClick={() => setChip(chip === id ? null : id)} className={CHIP}>
                    <ChoreIcon size="sm" category={choreCategory(id)} />
                    {labelText(t, categoryLabel(id))}
                  </button>
                ))}
              </div>

              {/* A blank search that finds nothing is not a failed search: the chip's Category has no Chore. */}
              {groups.length === 0 && chip !== null && query.trim() === "" && (
                <div ref={emptyChipRef}>
                  <EmptyState
                    icon={ListChecks}
                    title={t("chores.emptyCategory.title", { category: labelText(t, categoryLabel(chip)) })}
                    message=""
                    action={{ label: t("chores.add"), icon: Plus, onClick: () => setEditing({ kind: "new", from: emptyChipRef, category: chip }) }}
                  />
                </div>
              )}

              {groups.length === 0 && (chip === null || query.trim() !== "") && (
                <EmptyState
                  kind="no-results"
                  icon={SearchX}
                  title={t("chores.noResults.title")}
                  message={t("chores.noResults.message")}
                  action={{ label: t("chores.noResults.clear"), onClick: clearFilters }}
                />
              )}

              {groups.map((group) => (
                <section key={group.category} aria-labelledby={`chores-${group.category}`} className="mt-0 flex flex-col gap-2">
                  <SectionHeading
                    variant="label"
                    id={`chores-${group.category}`}
                    title={`${labelText(t, categoryLabel(group.category))} · ${group.chores.length}`}
                  />
                  <List>
                    {group.chores.map((chore: Chore) => (
                      <ChoreItem key={chore.id} chore={chore} onOpen={() => setEditing({ kind: "edit", id: chore.id })} />
                    ))}
                  </List>
                </section>
              ))}
            </>
          )}

          {editing.kind === "new" && (
            <ChoreForm
              initial={emptyForm(editing.category)}
              mode="create"
              idKey="new"
              categories={state.categories}
              demands={state.demands}
              save={createChore}
              responsible={responsibleFor(null)}
              onSaved={onSaved}
              onCancel={close}
            />
          )}

          {editedChore && (
            <ChoreForm
              key={editedChore.id}
              initial={formFromChore(editedChore)}
              mode="edit"
              idKey={editedChore.id}
              categories={state.categories}
              demands={state.demands}
              save={(input) => updateChore(editedChore.id, input)}
              responsible={responsibleFor(editedChore)}
              onSaved={onSaved}
              onCancel={close}
              onGone={() => {
                forget(editedChore.id);
                focusHeading();
              }}
              onDelete={() => {
                destroy(editedChore);
                close();
                focusHeading();
              }}
            />
          )}
        </>
      )}
      </TabBody>
    </section>
  );
}

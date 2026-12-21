import { AlertBanner, Button, EmptyState, Skeleton, buttonClasses } from "@tibyan/ui";
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Link, useSearchParams } from "react-router";
import { PageTitle } from "@/components/page-title";
import { ResizableTable } from "@/components/resizable-table";
import {
  AGE_BANDS,
  type ContentPage as ContentList,
  type ContentRow,
  EDITED,
  type Filters,
  KINDS,
  LEVELS,
  PAGE_SIZE,
  MISSION_PLANETS,
  PLANET_KINDS,
  type Scope,
  TABS,
  type Tab,
  filterCount,
  filtersFrom,
  ageLabel,
  dayMonth,
  editedText,
  kindOf,
  levelNumber,
  listContent,
  paramsOf,
} from "@/features/content-admin/content-list";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  GlobeIcon,
  InboxIcon,
  MoreIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { TeacherPageHeader } from "@/features/dashboard/teacher-frame";
import { FilterSelect } from "@/features/sessions/filter-select";
import { formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { DeleteDraftDialog } from "./delete-draft-dialog";

// The content admin's Content page (tibyan v2, "content admin" · Content dashboard, /admin/content):
// the published content, newest edit first, 8 at a time. Search by title or code, five filters,
// and Edit on each row. Phones get cards and a filter sheet ("17 · Admin filter states"). The
// filters live in the address, so a reload or a shared link keeps them.

/** The competencies Ola's design offers, in its order: the pillars as the editor names them. */
const COMPETENCIES = ["faith", "character", "arabic", "quran"] as const;

/** Content, Planets Content, Missions or Drafts: the same list with each page's filters and columns. */
const ScopeContext = createContext<Scope>("all");

/** The page's own words in place of the Content page's. */
function useWords() {
  const { dict } = useI18n();
  const scope = useContext(ScopeContext);
  const t = dict.contentAdmin.content;
  const p = dict.contentAdmin.planets;
  const m = dict.contentAdmin.missions;
  const d = dict.contentAdmin.drafts;
  const r = dict.contentAdmin.inReview;
  const drafts = scope === "drafts";
  const review = scope === "review";
  const own = scope === "planets" ? p : scope === "missions" ? m : drafts ? d : review ? r : null;
  return {
    scope,
    planets: scope === "planets",
    missions: scope === "missions",
    drafts,
    review,
    // Drafts and In review have only two filters: Content type, and Last edited or Submitted
    short: drafts || review,
    edited: review ? r.submitted : t.edited,
    title: own?.title ?? t.title,
    subtitle: own?.subtitle ?? t.subtitle,
    add: scope === "planets" ? p.add : scope === "missions" ? m.add : t.add,
    // Add mission opens Add content with Task picked
    addPath: scope === "planets" ? "planets-content/new" : "content/new",
    emptyTitle: own?.emptyTitle ?? t.emptyTitle,
    emptyBody: own?.emptyBody ?? t.emptyBody,
    kind: drafts ? d.kind : review ? r.kind : own ? p.planet : t.type,
    anyKind: scope === "planets" ? p.allPlanets : scope === "missions" ? m.allPlanets : t.allTypes,
    kinds: scope === "planets" ? PLANET_KINDS : scope === "missions" ? MISSION_PLANETS : KINDS,
  };
}

/** Card: radius/2xl, Elevation/1, on the page's lavender. */
const CARD =
  "rounded-card bg-surface shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
/** Link (LinkButton): bold, underlined 2px at 3px. */
const LINK = `rounded-sm font-bold text-link underline decoration-2 underline-offset-[3px] hover:bg-background ${FOCUS_RING}`;

type State =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; list: ContentList; page: number };

export function Component() {
  return <ContentList scope="all" />;
}

/** The list page: Content, or Planets Content (tibyan v2 432-164337). */
export function ContentList({ scope }: { scope: Scope }) {
  return (
    <ScopeContext value={scope}>
      <ListPage scope={scope} />
    </ScopeContext>
  );
}

function ListPage({ scope }: { scope: Scope }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const words = useWords();
  const [params, setParams] = useSearchParams();
  const filters = filtersFrom(params, scope);
  const page = Math.max(1, Number(params.get("page")) || 1);
  const key = paramsOf(filters, page).toString();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [deleting, setDeleting] = useState<ContentRow | null>(null);

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    setState({ status: "loading" });
    const asked = filtersFrom(new URLSearchParams(key), scope);
    void listContent(session.token, asked, page, PAGE_SIZE, scope).then((result) => {
      if (live)
        setState(result.ok ? { status: "ready", list: result.data, page } : { status: "failed" });
    });
    return () => {
      live = false;
    };
  }, [key, page, attempt, scope]);

  const open = (next: Filters, nextPage = 1) => setParams(paramsOf(next, nextPage));
  const filtered = filterCount(filters) > 0 || Boolean(filters.search);
  const total = state.status === "ready" ? state.list.total : undefined;
  const counts = useCounts(state);
  // Drafts with nothing saved greys its filters out (434-166591), and so does In review with
  // nothing sent (434-168030)
  const nothing =
    (words.drafts && state.status === "ready" && total === 0 && !filtered) ||
    (words.review && counts?.all === 0 && !filtered);
  const empty = words.review ? (
    filtered || filters.tab ? null : (
      <Link to={`/${locale}/admin/drafts`} className={buttonClasses("primary")}>
        {dict.contentAdmin.inReview.openDrafts}
      </Link>
    )
  ) : null;

  return (
    <>
      <PageTitle title={words.title} />
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <TeacherPageHeader title={words.title} subtitle={words.subtitle} />
        {/* Drafts has Add content only on its empty state; In review has none */}
        {!words.short && <AddContent className="w-full md:w-auto" />}
      </div>

      <FilterCard filters={filters} total={total} onChange={open} disabled={nothing} />
      {words.review && (
        <ReviewTabs
          tab={filters.tab ?? "all"}
          counts={counts}
          onTab={(tab) => open({ ...filters, tab: tab === "all" ? undefined : tab })}
        />
      )}

      {state.status === "failed" ? (
        <>
          <AlertBanner
            tone="danger"
            title={t.errorTitle}
            action={
              <button type="button" className={LINK} onClick={() => setAttempt((n) => n + 1)}>
                {t.retry}
              </button>
            }
          >
            {t.errorBody}
          </AlertBanner>
          <section className={`${CARD} overflow-hidden`}>
            <div className="hidden md:block">
              <TableHead />
            </div>
            <p className="px-4 py-8 text-center text-sm leading-5 font-medium text-ink-muted">
              {t.errorTable}
            </p>
          </section>
        </>
      ) : state.status === "ready" && state.list.total === 0 ? (
        <section className={`${CARD} flex min-h-80 items-center justify-center p-6`}>
          <EmptyState
            icon={<InboxIcon />}
            title={filtered || filters.tab ? t.noResultsTitle : words.emptyTitle}
            description={filtered || filters.tab ? t.noResultsBody : words.emptyBody}
            action={
              filtered || filters.tab ? (
                <Button onClick={() => open({})}>{t.clear}</Button>
              ) : (
                (empty ?? <AddContent />)
              )
            }
          />
        </section>
      ) : (
        <ContentTable state={state} onPage={(next) => open(filters, next)} onDelete={setDeleting} />
      )}
      {deleting && (
        <DeleteDraftDialog
          draft={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            // The last draft of a page gone: the page before it
            const last = state.status === "ready" && state.list.items.length === 1 && page > 1;
            if (last) open(filters, page - 1);
            else setAttempt((n) => n + 1);
          }}
        />
      )}
    </>
  );
}

/** "+ Add content": opens Add content (16 · Add content). */
function AddContent({ className = "" }: { className?: string }) {
  const { locale } = useI18n();
  const words = useWords();
  return (
    <Link
      to={`/${locale}/admin/${words.addPath}`}
      // Add mission: Add content with Task picked
      state={words.missions ? { type: "task" } : undefined}
      className={`${buttonClasses("primary")} gap-2 ${className}`}
    >
      <PlusIcon className="size-5 shrink-0" />
      {words.add}
    </Link>
  );
}

/** Search and the five filters; on phones, search and a button that opens them in a sheet. */
function FilterCard({
  filters,
  total,
  onChange,
  disabled = false,
}: {
  filters: Filters;
  total: number | undefined;
  onChange: (next: Filters) => void;
  disabled?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const [search, setSearch] = useState(filters.search ?? "");
  const [sheet, setSheet] = useState(false);
  const count = filterCount(filters);
  const { scope } = useWords();

  // The address changed (Clear filters, back): the field follows it.
  useEffect(() => setSearch(filters.search ?? ""), [filters.search]);

  // The search runs a moment after typing stops.
  useEffect(() => {
    const value = search.trim();
    if (value === (filters.search ?? "")) return;
    const timer = window.setTimeout(
      () => onChange({ ...filters, search: value || undefined }),
      300,
    );
    return () => window.clearTimeout(timer);
  });

  const summary =
    count > 0 && total !== undefined
      ? t.filtersOn
          .replace("{filters}", plural(locale, count, t.filtersCount))
          .replace("{results}", plural(locale, total, t.results))
      : undefined;
  // On phones the line names the filters that are on: "Story · 12–14".
  const chosen = [
    filters.kind && t.kinds[filters.kind],
    filters.age && ageLabel(filters.age, locale),
    filters.pillar && t.pillars[filters.pillar as keyof typeof t.pillars],
    filters.level && fillLevel(t.levelShort, filters.level),
    filters.edited && t.editedOptions[filters.edited],
  ].filter(Boolean);

  return (
    <section className={`${CARD} flex flex-col gap-4 p-4 md:p-5`}>
      <div className="flex flex-col gap-2">
        <label htmlFor="content-search" className="leading-6 font-bold text-ink">
          {t.search}
        </label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
          <input
            id="content-search"
            type="search"
            value={search}
            maxLength={100}
            disabled={disabled}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t.searchHint}
            className={`min-h-16 w-full rounded-control border-2 border-control bg-surface ps-12 pe-4 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover disabled:border-transparent disabled:bg-surface-muted ${FOCUS_RING}`}
          />
        </div>
      </div>

      <div
        className={`hidden gap-3 md:grid ${scope === "all" ? "md:grid-cols-6 xl:grid-cols-5" : scope === "drafts" || scope === "review" ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-4"}`}
      >
        <FilterFields filters={filters} onChange={onChange} disabled={disabled} />
      </div>
      {summary && (
        <div className="hidden items-center justify-between gap-4 md:flex">
          <p className="text-sm leading-5 font-medium text-ink-muted" aria-live="polite">
            {summary}
          </p>
          <button
            type="button"
            className={`${LINK} text-sm leading-5`}
            onClick={() => onChange({})}
          >
            {t.clear}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 md:hidden">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setSheet(true)}
          className={`${buttonClasses("secondary")} w-full`}
        >
          {count > 0 ? t.filtersButton.replace("{count}", formatNumber(locale, count)) : t.filters}
        </button>
        {count > 0 && (
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm leading-5 font-medium text-ink-muted">{chosen.join(" · ")}</p>
            <button
              type="button"
              className={`${LINK} text-sm leading-5`}
              onClick={() => onChange({})}
            >
              {t.clear}
            </button>
          </div>
        )}
      </div>

      {sheet && (
        <FilterSheet
          filters={filters}
          onClose={() => setSheet(false)}
          onApply={(next) => {
            setSheet(false);
            onChange(next);
          }}
        />
      )}
    </section>
  );
}

const fillLevel = (text: string, level: string) => text.replace("{n}", String(levelNumber(level)));

/** The five filters as lists: three and two on tablets, five in a row on computers. */
function FilterFields({
  filters,
  onChange,
  disabled = false,
}: {
  filters: Filters;
  onChange: (next: Filters) => void;
  disabled?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const words = useWords();
  const first = "md:col-span-2 xl:col-span-1";
  const second = "md:col-span-3 xl:col-span-1";
  const kind = (
    <FilterSelect
      label={words.kind}
      any={words.anyKind}
      value={filters.kind ?? null}
      options={words.kinds.map((value) => ({ value, label: t.kinds[value] }))}
      onChange={(next) => onChange({ ...filters, kind: next ?? undefined })}
      disabled={disabled}
    />
  );
  const age = (
    <FilterSelect
      label={t.age}
      any={t.allAges}
      value={filters.age ?? null}
      options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
      onChange={(next) => onChange({ ...filters, age: next ?? undefined })}
    />
  );
  const level = (
    <FilterSelect
      label={t.level}
      any={t.allLevels}
      value={filters.level ?? null}
      options={LEVELS.map((value) => ({ value, label: fillLevel(t.levelShort, value) }))}
      onChange={(next) => onChange({ ...filters, level: next ?? undefined })}
    />
  );
  const edited = (
    <FilterSelect
      label={words.edited}
      any={t.anyTime}
      value={filters.edited ?? null}
      options={EDITED.map((value) => ({ value, label: t.editedOptions[value] }))}
      onChange={(next) => onChange({ ...filters, edited: next ?? undefined })}
      disabled={disabled}
    />
  );
  const competency = (
    <FilterSelect
      label={t.competency}
      any={t.allCompetencies}
      value={filters.pillar ?? null}
      options={COMPETENCIES.map((value) => ({ value, label: t.pillars[value] }))}
      onChange={(pillar) => onChange({ ...filters, pillar: pillar ?? undefined })}
    />
  );
  // Drafts: Content type and Last edited; In review: Content type and Submitted
  if (words.short) {
    return (
      <>
        {kind}
        {edited}
      </>
    );
  }
  // Missions: Planet, Competency, Age band and Last edited, as Ola drew them
  if (words.missions) {
    return (
      <>
        {kind}
        {competency}
        {age}
        {edited}
      </>
    );
  }
  // Planets Content: Age band, Planet, Level and Last edited
  if (words.planets) {
    return (
      <>
        {age}
        {kind}
        {level}
        {edited}
      </>
    );
  }
  return (
    <>
      <div className={first}>{kind}</div>
      <div className={first}>{age}</div>
      <div className={first}>{competency}</div>
      <div className={second}>{level}</div>
      <div className={second}>{edited}</div>
    </>
  );
}

/**
 * Filter sheet (phones): the type as chips, then the other filters, and "Show N results", which
 * counts what the chosen filters would show before they are applied.
 */
function FilterSheet({
  filters,
  onClose,
  onApply,
}: {
  filters: Filters;
  onClose: () => void;
  onApply: (next: Filters) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState<Filters>(filters);
  const [count, setCount] = useState<number | undefined>();
  const draftKey = paramsOf(draft).toString();
  const words = useWords();
  const { scope } = words;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    setCount(undefined);
    const asked = filtersFrom(new URLSearchParams(draftKey), scope);
    void listContent(session.token, asked, 1, 1, scope).then((result) => {
      if (live && result.ok) setCount(result.data.total);
    });
    return () => {
      live = false;
    };
  }, [draftKey, scope]);

  const chip = (selected: boolean) =>
    `min-h-12 rounded-full border-2 px-4 leading-6 font-bold ${FOCUS_RING} ${
      selected
        ? "border-primary bg-secondary text-on-secondary"
        : "border-control bg-surface text-ink"
    }`;

  return (
    // The backdrop closes the sheet, as Escape does.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) ref.current?.close();
      }}
      className={[
        "fixed start-0 end-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto",
        "rounded-t-[28px] border-0 bg-surface p-0 text-ink",
        "shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent)]",
        "backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]",
      ].join(" ")}
    >
      <div className="flex flex-col gap-5 p-6">
        <span
          aria-hidden="true"
          className="-mt-3 h-1 w-12 self-center rounded-full bg-[var(--tibyan-border)]"
        />
        <h2 id={titleId} className="text-xl leading-7 font-bold">
          {t.filters}
        </h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 leading-6 font-bold text-ink">{words.kind}</legend>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={!draft.kind}
              onClick={() => setDraft({ ...draft, kind: undefined })}
              className={chip(!draft.kind)}
            >
              {words.anyKind}
            </button>
            {words.kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={draft.kind === kind}
                onClick={() => setDraft({ ...draft, kind })}
                className={chip(draft.kind === kind)}
              >
                {t.kinds[kind]}
              </button>
            ))}
          </div>
        </fieldset>
        {!words.short && (
          <div className={words.missions ? "" : "grid grid-cols-2 gap-3"}>
            <FilterSelect
              label={t.age}
              any={t.allAges}
              value={draft.age ?? null}
              options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
              onChange={(age) => setDraft({ ...draft, age: age ?? undefined })}
            />
            {!words.missions && (
              <FilterSelect
                label={t.level}
                any={t.allLevels}
                value={draft.level ?? null}
                options={LEVELS.map((value) => ({ value, label: fillLevel(t.levelShort, value) }))}
                onChange={(level) => setDraft({ ...draft, level: level ?? undefined })}
              />
            )}
          </div>
        )}
        {!words.planets && !words.short && (
          <FilterSelect
            label={t.competency}
            any={t.allCompetencies}
            value={draft.pillar ?? null}
            options={COMPETENCIES.map((value) => ({ value, label: t.pillars[value] }))}
            onChange={(pillar) => setDraft({ ...draft, pillar: pillar ?? undefined })}
          />
        )}
        <FilterSelect
          label={words.edited}
          any={t.anyTime}
          value={draft.edited ?? null}
          options={EDITED.map((value) => ({ value, label: t.editedOptions[value] }))}
          onChange={(edited) => setDraft({ ...draft, edited: edited ?? undefined })}
        />
        <Button onClick={() => onApply(draft)} disabled={count === undefined}>
          {count === undefined ? t.loading : plural(locale, count, t.show)}
        </Button>
      </div>
    </dialog>
  );
}

/** Table head: Title, Type, Age band, Level, Status, Last edited, and the Edit column. */
function TableHead({ asRow = false }: { asRow?: boolean }) {
  const { dict } = useI18n();
  const c = dict.contentAdmin.content.columns;
  const words = useWords();
  const m = dict.contentAdmin.missions;
  // Missions: Planet, Competency, Age and Appears on (Age hides on tablets, as Level does)
  const r = dict.contentAdmin.inReview;
  const cells: [string, string][] = words.review
    ? [
        [c.title, ""],
        [c.type, "w-[184px]"],
        [r.submitted, "w-[152px]"],
        [r.status, "w-[136px]"],
      ]
    : words.drafts
      ? [
          [c.title, ""],
          [c.type, "w-[184px]"],
          [c.edited, "w-[172px]"],
        ]
      : words.missions
        ? [
            [c.title, ""],
            [words.kind, "w-[92px]"],
            [m.competencies, "w-[168px]"],
            [m.age, "w-[72px] max-xl:hidden"],
            [c.status, "w-[135px]"],
            [m.appears, "w-[150px]"],
          ]
        : [
            [c.title, ""],
            [words.planets ? words.kind : c.type, "w-[121px]"],
            [c.age, "w-20"],
            [c.level, "w-[72px] max-xl:hidden"],
            [c.status, "w-[135px]"],
            [c.edited, "w-[114px]"],
          ];
  const head = (
    <tr>
      {cells.map(([label, width]) => (
        <th
          key={label}
          scope="col"
          className={`h-10 px-4 text-start text-[13px] leading-5 font-bold whitespace-nowrap text-ink-muted ${width}`}
        >
          {label}
        </th>
      ))}
      <th
        scope="col"
        className={`${words.drafts ? "w-[230px]" : words.review ? "w-16" : "w-[88px]"} px-4`}
      >
        <span className="sr-only">{dict.contentAdmin.content.edit}</span>
      </th>
    </tr>
  );
  if (asRow) return head;
  return (
    <table className="w-full table-fixed border-collapse bg-surface-muted">
      <thead>{head}</thead>
    </table>
  );
}

/** The published content: rows on tablets and computers, cards on phones, and the pages. */
function ContentTable({
  state,
  onPage,
  onDelete,
}: {
  state: State;
  onPage: (page: number) => void;
  onDelete: (row: ContentRow) => void;
}) {
  const { locale } = useI18n();
  const { title, drafts, review, missions, planets } = useWords();
  const tableName =
    "content-" +
    (review ? "review" : drafts ? "drafts" : missions ? "missions" : planets ? "planets" : "all");
  const rows = state.status === "ready" ? state.list.items : null;
  // The fourth column, Level or Age, hides on tablets; Drafts and In review show all theirs
  const hidden = drafts || review ? -1 : 3;
  const widths = review
    ? ["w-40", "w-14", "w-16", "w-20", "w-6"]
    : drafts
      ? ["w-40", "w-14", "w-16", "w-24"]
      : ["w-40", "w-14", "w-8", "w-6", "w-20", "w-14", "w-8"];

  return (
    <section className={`${CARD} overflow-hidden max-md:bg-transparent max-md:shadow-none`}>
      <ResizableTable
        name={tableName}
        aria-busy={rows === null}
        aria-label={title}
        className="hidden w-full table-fixed border-collapse md:table"
      >
        <thead className="bg-surface-muted">
          <TableHead asRow />
        </thead>
        <tbody>
          {rows === null
            ? Array.from({ length: PAGE_SIZE }, (_, index) => (
                <tr key={index} className="h-[70px] border-t border-line first:border-t-0">
                  {widths.map((width, cell) => (
                    <td key={cell} className={`px-4 ${cell === hidden ? "max-xl:hidden" : ""}`}>
                      <Skeleton className={`h-3 rounded-full ${width}`} />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) =>
                review ? (
                  <ReviewRow key={row.id} row={row} />
                ) : drafts ? (
                  <DraftRow key={row.id} row={row} onDelete={() => onDelete(row)} />
                ) : (
                  <Row key={row.id} row={row} />
                ),
              )}
        </tbody>
      </ResizableTable>

      <ul className="flex flex-col gap-3 md:hidden" aria-busy={rows === null}>
        {rows === null
          ? Array.from({ length: 3 }, (_, index) => (
              <li key={index} className={`${CARD} flex flex-col gap-3 p-4`}>
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-3 w-1/2" />
              </li>
            ))
          : rows.map((row) =>
              review ? (
                <ReviewCard key={row.id} row={row} />
              ) : drafts ? (
                <DraftCard key={row.id} row={row} onDelete={() => onDelete(row)} />
              ) : (
                <RowCard key={row.id} row={row} />
              ),
            )}
      </ul>

      {state.status === "ready" && (
        <Pager
          page={state.page}
          pages={state.list.pages}
          total={state.list.total}
          shown={rows?.length ?? 0}
          onPage={onPage}
          locale={locale}
        />
      )}
    </section>
  );
}

/** A mission's day ("2026-12-03") as a date of that day where the reader is. */
function dayOf(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

/** "Wed, 3 Dec" and "الأربعاء، 3 ديسمبر". */
function weekdayMonth(locale: "en" | "ar", date: Date) {
  const weekday = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "ar", {
    weekday: locale === "en" ? "short" : "long",
  }).format(date);
  return `${weekday}${locale === "en" ? "," : "،"} ${dayMonth(locale, date)}`;
}

function useRowText(row: ContentRow) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const m = dict.contentAdmin.missions;
  const missions = useContext(ScopeContext) === "missions";
  const kind = kindOf(row);
  // A mission's planet is its domain: Faith, Manners, Quran or Arabic
  const planet = t.pillars[row.domain as keyof typeof t.pillars];
  const appears = row.story?.after
    ? m.afterStory
    : row.taskDate
      ? row.daily
        ? m.daily.replace("{date}", dayMonth(locale, dayOf(row.taskDate)))
        : weekdayMonth(locale, dayOf(row.taskDate))
      : "—";
  return {
    // On Missions the column is the planet; elsewhere the kind (Task, Story, Faith...)
    kind: missions ? (planet ?? "—") : kind ? t.kinds[kind] : row.type,
    level: levelNumber(row.level) > 0 ? fillLevel(t.levelShort, row.level) : "—",
    age: ageLabel(row.ageBand, locale),
    edited: dayMonth(locale, new Date(row.updatedAt)),
    // Drafts: "Today, 11:05", "Yesterday" or "28 Nov"
    lastEdit: editedText(locale, row.updatedAt, dict.contentAdmin.drafts),
    // In review: when it was sent; content sent before that was saved shows its last edit
    submitted: editedText(locale, row.submittedAt ?? row.updatedAt, dict.contentAdmin.drafts),
    appears,
    story: row.story?.title ? m.story.replace("{title}", row.story.title) : null,
    pillars: (row.pillars ?? [])
      .map((pillar) => t.pillars[pillar as keyof typeof t.pillars])
      .filter(Boolean),
  };
}

const CELL = "px-4 text-sm leading-5 font-medium text-ink";

/** The code, and on Missions "· Story: The dinner table". */
function CodeLine({ row, className }: { row: ContentRow; className: string }) {
  const text = useRowText(row);
  if (!row.code && !text.story) return null;
  return (
    <span className={className}>
      {row.code}
      {row.code && text.story && " · "}
      {text.story && <bdi>{text.story}</bdi>}
    </span>
  );
}

/** Competency chips: Manners, Faith. */
function Pillars({ names }: { names: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {names.map((name) => (
        <span
          key={name}
          className="rounded-sm bg-surface-muted px-2 py-1 text-[13px] leading-5 font-medium text-ink-muted"
        >
          {name}
        </span>
      ))}
    </span>
  );
}

function Row({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  const { missions } = useWords();
  return (
    <tr className="h-[70px] border-t border-line first:border-t-0">
      <td className="px-4 py-3">
        <span className="block truncate text-sm leading-5 font-bold text-ink">
          <bdi>{row.title}</bdi>
        </span>
        <CodeLine
          row={row}
          className="block truncate text-[13px] leading-5 font-medium text-ink-muted"
        />
      </td>
      <td className={CELL}>{text.kind}</td>
      {missions ? (
        <>
          <td className="px-4">
            <Pillars names={text.pillars} />
          </td>
          <td className={`${CELL} max-xl:hidden`}>{text.age}</td>
          <td className="px-4">
            <PublishedPill />
          </td>
          <td className={CELL}>{text.appears}</td>
        </>
      ) : (
        <>
          <td className={CELL}>{text.age}</td>
          <td className={`${CELL} max-xl:hidden`}>{text.level}</td>
          <td className="px-4">
            <PublishedPill />
          </td>
          <td className={CELL}>{text.edited}</td>
        </>
      )}
      <td className="px-4 text-end">
        <EditLink row={row} />
      </td>
    </tr>
  );
}

function RowCard({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  const { missions } = useWords();
  return (
    <li className={`${CARD} flex flex-col gap-2 p-4`}>
      <span className="leading-6 font-bold text-ink">
        <bdi>{row.title}</bdi>
      </span>
      <CodeLine row={row} className="text-sm leading-5 font-medium text-ink-muted" />
      <span className="text-sm leading-5 font-medium text-ink-muted">
        {[text.kind, text.age, missions ? text.appears : text.edited].join(" · ")}
      </span>
      {missions && text.pillars.length > 0 && <Pillars names={text.pillars} />}
      <span className="mt-1 flex items-center justify-between gap-4">
        <PublishedPill />
        <EditLink row={row} />
      </span>
    </li>
  );
}

/** Drafts' Type: a grey chip (Manners, Story, Task). */
function TypeChip({ name }: { name: string }) {
  return (
    <span className="rounded-sm bg-surface-muted px-2 py-1 text-[13px] leading-5 font-medium text-ink-muted">
      {name}
    </span>
  );
}

/** Drafts: Continue editing and the bin. */
function DraftActions({ row, onDelete }: { row: ContentRow; onDelete: () => void }) {
  const { dict } = useI18n();
  const d = dict.contentAdmin.drafts;
  return (
    <span className="flex items-center justify-end gap-2">
      <ContinueLink row={row} />
      <button
        type="button"
        aria-label={d.deleteLabel.replace("{title}", row.title)}
        onClick={onDelete}
        className={`grid size-11 shrink-0 place-items-center rounded-full text-primary hover:bg-background ${FOCUS_RING}`}
      >
        <TrashIcon className="size-5" />
      </button>
    </span>
  );
}

/** A draft as a row: its title and code, its type, when it was last edited, and the actions. */
function DraftRow({ row, onDelete }: { row: ContentRow; onDelete: () => void }) {
  const text = useRowText(row);
  return (
    <tr className="h-[70px] border-t border-line first:border-t-0">
      <td className="px-4 py-3">
        <span className="block truncate text-sm leading-5 font-bold text-ink">
          <bdi>{row.title}</bdi>
        </span>
        <CodeLine
          row={row}
          className="block truncate text-[13px] leading-5 font-medium text-ink-muted"
        />
      </td>
      <td className="px-4">
        <TypeChip name={text.kind} />
      </td>
      <td className={CELL}>{text.lastEdit}</td>
      <td className="px-4">
        <DraftActions row={row} onDelete={onDelete} />
      </td>
    </tr>
  );
}

/** A draft as a card on phones (574-217276). */
function DraftCard({ row, onDelete }: { row: ContentRow; onDelete: () => void }) {
  const text = useRowText(row);
  return (
    <li className={`${CARD} flex flex-col gap-2 p-4`}>
      <span className="leading-6 font-bold text-ink">
        <bdi>{row.title}</bdi>
      </span>
      <CodeLine row={row} className="text-sm leading-5 font-medium text-ink-muted" />
      <span className="text-sm leading-5 font-medium text-ink-muted">
        {[text.kind, text.lastEdit].join(" · ")}
      </span>
      <span className="mt-2">
        <DraftActions row={row} onDelete={onDelete} />
      </span>
    </li>
  );
}

/**
 * Continue editing: the form the draft was made in, filled in. A story and its missions open
 * Building a Story; a mission, Faith or Manners, Add content. Quran and Arabic have no form yet.
 */
function ContinueLink({ row }: { row: ContentRow }): ReactNode {
  const { dict, locale } = useI18n();
  const d = dict.contentAdmin.drafts;
  const label = d.continueLabel.replace("{title}", row.title);
  const target = formOf(row);
  if (target) {
    return (
      <Link
        to={`/${locale}/admin/${target.page}`}
        state={{ id: target.id }}
        aria-label={label}
        className={`${LINK} leading-6`}
      >
        {d.continue}
      </Link>
    );
  }
  return (
    <button type="button" aria-disabled="true" aria-label={label} className={`${LINK} leading-6`}>
      {d.continue}
    </button>
  );
}

/** Where a page opens: the page under /admin, and the id it gets in the link's state. */
type Target = { page: string; id: string };

/** The form a draft or rejected item was made in, filled in: Building a Story or Add content. */
function formOf(row: ContentRow): Target | null {
  const storyId = row.type === "story" ? row.id : row.story?.id;
  const kind = kindOf(row);
  if (storyId) return { page: "building-a-story", id: storyId };
  if (kind === "task" || kind === "faith" || kind === "manners") {
    return { page: "content/new", id: row.id };
  }
  return null;
}

/** The editor of published content: the Content editor, Edit planet content or Edit mission. */
function editorOf(row: ContentRow): Target | null {
  const storyId = row.type === "story" ? row.id : row.story?.id;
  const kind = kindOf(row);
  const planet = row.type === "lesson" && PLANET_KINDS.some((item) => item === kind);
  if (storyId) return { page: "content/edit", id: storyId };
  if (planet) return { page: "planets-content/edit", id: row.id };
  if (row.type === "task") return { page: "missions/edit", id: row.id };
  return null;
}

/**
 * Rejected content to fix: a story in Building a Story; a mission (also a story's, whose story may
 * already be published), Faith or Manners in Add content.
 */
function fixOf(row: ContentRow): Target | null {
  if (row.type === "story") return { page: "building-a-story", id: row.id };
  const kind = kindOf(row);
  if (kind === "task" || kind === "faith" || kind === "manners") {
    return { page: "content/new", id: row.id };
  }
  return null;
}

/**
 * In review's Open (⋯ on computers): rejected content opens in its form to fix, published content
 * in its editor. What waits for a reviewer cannot change, so it has nothing to open.
 */
function openOf(row: ContentRow): Target | null {
  if (row.status === "rejected") return fixOf(row);
  if (row.status === "published") return editorOf(row);
  return null;
}

/** In review's four tabs, each with its count: All · 8, In review · 3, Approved · 3, Rejected · 2. */
function ReviewTabs({
  tab,
  counts,
  onTab,
}: {
  tab: Tab;
  counts: Record<Tab, number> | undefined;
  onTab: (tab: Tab) => void;
}) {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.inReview;
  return (
    <div role="group" aria-label={r.tabsLabel} className="flex flex-wrap gap-2">
      {TABS.map((name) => {
        const on = name === tab;
        const count = counts ? formatNumber(locale, counts[name]) : "–";
        return (
          <button
            key={name}
            type="button"
            aria-pressed={on}
            onClick={() => onTab(name)}
            className={`min-h-[54px] rounded-full border-2 px-[18px] text-[15px] leading-5 font-bold whitespace-nowrap ${FOCUS_RING} ${
              on
                ? "border-primary bg-secondary text-on-secondary"
                : "border-control bg-surface text-ink hover:border-control-hover"
            }`}
          >
            {r.tab.replace("{name}", r.tabs[name]).replace("{count}", count)}
          </button>
        );
      })}
    </div>
  );
}

/** The tabs' counts, kept while the next page loads so they do not blink. */
function useCounts(state: State) {
  const [counts, setCounts] = useState<Record<Tab, number> | undefined>();
  const fresh = state.status === "ready" ? state.list.counts : undefined;
  useEffect(() => {
    if (fresh) setCounts(fresh);
  }, [fresh]);
  return fresh ?? counts;
}

/** In review's status: In review (blue, clock), Approved (green, tick) or Rejected (red, cross). */
function ReviewPill({ status }: { status: string }) {
  const { dict } = useI18n();
  const tabs = dict.contentAdmin.inReview.tabs;
  const [Icon, tone, name] =
    status === "rejected"
      ? [CircleXIcon, "bg-danger-tint text-danger", tabs.rejected]
      : status === "in_review"
        ? [ClockIcon, "bg-info-tint text-info", tabs.in_review]
        : [CircleCheckIcon, "bg-success-tint text-success", tabs.approved];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[13px] leading-5 font-medium whitespace-nowrap ${tone}`}
    >
      <Icon className="size-4 shrink-0" />
      {name}
    </span>
  );
}

/** In review's Open: ⋯ on computers, the word on phones. */
function OpenLink({ row, dots = false }: { row: ContentRow; dots?: boolean }): ReactNode {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.inReview;
  const target = openOf(row);
  const label = r.openLabel.replace("{title}", row.title);
  const look = dots
    ? `grid size-11 place-items-center rounded-full text-ink-muted hover:bg-background ${FOCUS_RING}`
    : `${LINK} leading-6`;
  const inside = dots ? <MoreIcon className="size-5" /> : r.open;
  if (target) {
    return (
      <Link
        to={`/${locale}/admin/${target.page}`}
        state={{ id: target.id }}
        aria-label={label}
        className={look}
      >
        {inside}
      </Link>
    );
  }
  return (
    <button type="button" aria-disabled="true" aria-label={label} className={look}>
      {inside}
    </button>
  );
}

/** "Rejected by Sh. Yusuf · 10 Dec", the reviewer's notes, and Edit and resend. */
function RejectionBox({ row, phone = false }: { row: ContentRow; phone?: boolean }) {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.inReview;
  const rejection = row.rejection;
  if (!rejection) return null;
  const date = dayMonth(locale, new Date(rejection.at));
  const who = rejection.by
    ? r.rejectedBy.replace("{name}", rejection.by.name).replace("{date}", date)
    : r.rejectedOn.replace("{date}", date);
  const target = fixOf(row);
  const label = r.editResendLabel.replace("{title}", row.title);
  const look = phone
    ? `${LINK} self-start text-sm leading-5`
    : `${buttonClasses("secondary")} shrink-0`;
  const resend = target ? (
    <Link
      to={`/${locale}/admin/${target.page}`}
      state={{ id: target.id }}
      aria-label={label}
      className={look}
    >
      {r.editResend}
    </Link>
  ) : (
    <button type="button" aria-disabled="true" aria-label={label} className={look}>
      {r.editResend}
    </button>
  );
  const notes = (
    <>
      <p className="text-sm leading-5 font-bold text-danger">
        <bdi>{who}</bdi>
      </p>
      {rejection.notes.map((note, index) => (
        <p key={index} className="text-sm leading-5 font-medium text-ink">
          <bdi>{note}</bdi>
        </p>
      ))}
    </>
  );
  if (phone) {
    return (
      <div className="flex gap-3 rounded-card border-2 border-s-4 border-danger-fill bg-danger-tint p-4">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-danger-fill text-on-fill">
          <CircleXIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          {notes}
          {resend}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-danger-tint p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">{notes}</div>
      {resend}
    </div>
  );
}

/** What was sent as a row: title and code, type, when it was sent, its status and ⋯. */
function ReviewRow({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  const rejected = row.status === "rejected" && row.rejection;
  return (
    <>
      <tr className="h-[70px] border-t border-line first:border-t-0">
        <td className="px-4 py-3">
          <span className="block truncate text-sm leading-5 font-bold text-ink">
            <bdi>{row.title}</bdi>
          </span>
          <CodeLine
            row={row}
            className="block truncate text-[13px] leading-5 font-medium text-ink-muted"
          />
        </td>
        <td className="px-4">
          <TypeChip name={text.kind} />
        </td>
        <td className={CELL}>{text.submitted}</td>
        <td className="px-4">
          <ReviewPill status={row.status} />
        </td>
        <td className="px-2 text-end">
          <OpenLink row={row} dots />
        </td>
      </tr>
      {rejected && (
        <tr>
          <td colSpan={5} className="px-4 pb-4">
            <RejectionBox row={row} />
          </td>
        </tr>
      )}
    </>
  );
}

/** What was sent as a card on phones (574-219142), with the rejection under its card. */
function ReviewCard({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  return (
    <li className="flex flex-col gap-3">
      <div className={`${CARD} flex flex-col gap-2 p-4`}>
        <span className="leading-6 font-bold text-ink">
          <bdi>{row.title}</bdi>
        </span>
        <CodeLine row={row} className="text-sm leading-5 font-medium text-ink-muted" />
        <span className="text-sm leading-5 font-medium text-ink-muted">
          {[text.kind, text.submitted].join(" · ")}
        </span>
        <span className="mt-1 flex items-center justify-between gap-4">
          <ReviewPill status={row.status} />
          <OpenLink row={row} />
        </span>
      </div>
      {row.status === "rejected" && <RejectionBox row={row} phone />}
    </li>
  );
}

/** Status: Published, with the globe. */
function PublishedPill() {
  const { dict } = useI18n();
  return (
    <span className="inline-flex items-center gap-1 rounded-sm bg-secondary px-2 py-1 text-[13px] leading-5 font-medium text-on-secondary">
      <GlobeIcon className="size-4 shrink-0" />
      {dict.contentAdmin.content.published}
    </span>
  );
}

/** Edit: Ola's Content editor (119-4329) is drawn for a story, so a story and its missions open it; the other kinds wait for theirs. */
function EditLink({ row }: { row: ContentRow }): ReactNode {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const title = row.title;
  // A story and its missions open the Content editor; a planet lesson, Edit planet content; a
  // mission of its own, Edit mission
  const target = editorOf(row);
  if (target) {
    return (
      <Link
        to={`/${locale}/admin/${target.page}`}
        state={{ id: target.id }}
        aria-label={t.editLabel.replace("{title}", title)}
        className={`${LINK} leading-6`}
      >
        {t.edit}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-disabled="true"
      aria-label={t.editLabel.replace("{title}", title)}
      className={`${LINK} leading-6`}
    >
      {t.edit}
    </button>
  );
}

/** "Showing 1–8 of 24" and the round arrows. */
function Pager({
  page,
  pages,
  total,
  shown,
  onPage,
  locale,
}: {
  page: number;
  pages: number;
  total: number;
  shown: number;
  onPage: (page: number) => void;
  locale: "en" | "ar";
}) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.content;
  const from = (page - 1) * PAGE_SIZE + 1;
  const number = (value: number) => formatNumber(locale, value);
  const arrow = `${buttonClasses("secondary")} size-12 min-h-12 rounded-full px-0!`;

  return (
    <div className="flex items-center justify-between gap-4 border-line py-4 md:border-t md:px-4">
      <p className="text-[13px] leading-5 font-medium text-ink-muted" aria-live="polite">
        {t.showing
          .replace("{from}", number(from))
          .replace("{to}", number(from + shown - 1))
          .replace("{total}", number(total))}
      </p>
      <nav aria-label={t.pagesLabel} className="flex items-center gap-2">
        <button
          type="button"
          aria-label={t.previous}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className={arrow}
        >
          <ChevronBackIcon className="size-5" />
        </button>
        <button
          type="button"
          aria-label={t.next}
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          className={arrow}
        >
          <ChevronForwardIcon className="size-5" />
        </button>
      </nav>
    </div>
  );
}

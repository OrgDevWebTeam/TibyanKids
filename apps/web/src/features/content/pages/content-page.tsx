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
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import {
  AGE_BANDS,
  type ContentPage as ContentList,
  type ContentRow,
  EDITED,
  type Filters,
  MENU_KINDS,
  LEVELS,
  PAGE_SIZE,
  STATUSES,
  type Scope,
  TABS,
  type Tab,
  filterCount,
  filtersFrom,
  ageLabel,
  dayMonth,
  listContent,
  paramsOf,
  statusOf,
} from "@/features/content/utils/content-list";
import { fixOf, formOf, openOf } from "@/features/content/utils/content-target";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  GlobeIcon,
  InboxIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { FilterSelect } from "@/shared/components/filter-select";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useMediaQuery } from "@/shared/hooks/use-media-query";
import { getSession } from "@/shared/session/session-store";
import { useRowText } from "@/features/content/hooks/use-row-text";
import { DeleteDraftDialog } from "@/features/content/components/delete-draft-dialog";

// The content admin's Content page (tibyan v2, "content admin" · Content dashboard, /admin/content):
// what the team sent, with its status (Published, Pending, Declined), newest edit first, 8 at a time.
// Search by title or code, six filters, and Edit on each row. Phones get cards and a filter sheet ("17 · Admin filter states"). The
// filters live in the address, so a reload or a shared link keeps them.

/** The competencies Ola's design offers, in its order: the pillars as the editor names them. */
const COMPETENCIES = ["faith", "character", "arabic", "quran"] as const;

/** Content, Drafts or In review: the same list with each page's filters and columns. */
const ScopeContext = createContext<Scope>("all");

/** The page's own words in place of the Content page's. */
function useWords() {
  const { dict } = useI18n();
  const scope = useContext(ScopeContext);
  const t = dict.contentAdmin.content;
  const d = dict.contentAdmin.drafts;
  const r = dict.contentAdmin.inReview;
  const drafts = scope === "drafts";
  const review = scope === "review";
  const own = drafts ? d : review ? r : null;
  return {
    scope,
    drafts,
    review,
    // Drafts and In review have only two filters: Content type, and Last edited or Submitted
    short: drafts || review,
    edited: review ? r.submitted : t.edited,
    title: own?.title ?? t.title,
    subtitle: own?.subtitle ?? t.subtitle,
    add: t.add,
    addPath: "content/new",
    emptyTitle: own?.emptyTitle ?? t.emptyTitle,
    emptyBody: own?.emptyBody ?? t.emptyBody,
    kind: drafts ? d.kind : review ? r.kind : t.type,
    anyKind: t.allTypes,
    kinds: MENU_KINDS,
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

/** The list page of a scope. */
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

      {scope === "all" && <PlanetsNote />}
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

/** Where the Quran and Arabic lessons are: they come with the app, so this list has none of them. */
function PlanetsNote() {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.planets;
  return (
    <p className="text-sm leading-5 font-medium text-ink-muted">
      {t.note}{" "}
      <Link to={`/${locale}/admin/planets-content`} className={LINK}>
        {t.openPlanets}
      </Link>
    </p>
  );
}

/** "+ Add content": opens Add content (16 · Add content). */
function AddContent({ className = "" }: { className?: string }) {
  const { locale } = useI18n();
  const words = useWords();
  return (
    <Link
      to={`/${locale}/admin/${words.addPath}`}
      className={`${buttonClasses("primary")} gap-2 ${className}`}
    >
      <PlusIcon className="size-5 shrink-0" />
      {words.add}
    </Link>
  );
}

/** Search and the filters; on phones, search and a button that opens them in a sheet. */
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
    filters.level && t.levels[filters.level],
    filters.status && t.statuses[filters.status],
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
        className={`hidden gap-3 md:grid ${scope === "all" ? "md:grid-cols-3" : "md:grid-cols-2"}`}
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

/** The filters as lists. */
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
      options={LEVELS.map((value) => ({ value, label: t.levels[value] }))}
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
  const status = (
    <FilterSelect
      label={t.status}
      any={t.allStatuses}
      value={filters.status ?? null}
      options={STATUSES.map((value) => ({ value, label: t.statuses[value] }))}
      onChange={(next) => onChange({ ...filters, status: next ?? undefined })}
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
  return (
    <>
      {kind}
      {status}
      {age}
      {competency}
      {level}
      {edited}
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
          <div className="grid grid-cols-2 gap-3">
            <FilterSelect
              label={t.age}
              any={t.allAges}
              value={draft.age ?? null}
              options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
              onChange={(age) => setDraft({ ...draft, age: age ?? undefined })}
            />
            <FilterSelect
              label={t.level}
              any={t.allLevels}
              value={draft.level ?? null}
              options={LEVELS.map((value) => ({ value, label: t.levels[value] }))}
              onChange={(level) => setDraft({ ...draft, level: level ?? undefined })}
            />
          </div>
        )}
        {!words.short && (
          <FilterSelect
            label={t.competency}
            any={t.allCompetencies}
            value={draft.pillar ?? null}
            options={COMPETENCIES.map((value) => ({ value, label: t.pillars[value] }))}
            onChange={(pillar) => setDraft({ ...draft, pillar: pillar ?? undefined })}
          />
        )}
        {scope === "all" && (
          <FilterSelect
            label={t.status}
            any={t.allStatuses}
            value={draft.status ?? null}
            options={STATUSES.map((value) => ({ value, label: t.statuses[value] }))}
            onChange={(status) => setDraft({ ...draft, status: status ?? undefined })}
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
      : [
          [c.title, ""],
          [c.type, "w-[112px]"],
          [c.age, "w-[124px]"],
          [c.level, "w-[132px] max-xl:hidden"],
          [c.status, "w-[132px]"],
          [c.edited, "w-[124px] max-lg:hidden"],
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
        className={`${words.drafts ? "w-[230px]" : words.review ? "w-16" : "w-[116px]"} px-4`}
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

/** The content: rows on tablets and computers, cards on phones, and the pages. */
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
  const { title, drafts, review } = useWords();
  const tableName = "content-" + (review ? "review" : drafts ? "drafts" : "status");
  const rows = state.status === "ready" ? state.list.items : null;
  // Level or Age, and Last edited, hide on tablets; Drafts and In review show all theirs
  const hiding = (cell: number) =>
    drafts || review ? "" : cell === 3 ? "max-xl:hidden" : cell === 5 ? "max-lg:hidden" : "";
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
                    <td key={cell} className={`px-4 ${hiding(cell)}`}>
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

const CELL = "px-4 text-sm leading-5 font-medium text-ink";

/** The code, and where a task is: "CW-0124 · Faith planet", or "· Story: The dinner table". */
function CodeLine({ row, className }: { row: ContentRow; className: string }) {
  const { story, planet } = useRowText(row);
  const place = story ?? planet;
  if (!row.code && !place) return null;
  return (
    <span className={className}>
      {row.code}
      {row.code && place && " · "}
      {place && <bdi>{place}</bdi>}
    </span>
  );
}

function Row({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  const declined = row.status === "rejected" && row.rejection;
  const line = (
    <tr className="h-[72px] border-t border-line first:border-t-0 hover:bg-background/60">
      <td className="px-4 py-3">
        <RowTitle title={row.title} />
        <CodeLine
          row={row}
          className="block truncate text-[13px] leading-5 font-medium text-ink-muted"
        />
      </td>
      <td className="px-4">
        <TypeChip name={text.kind} />
      </td>
      <td className={`${CELL} tabular-nums`}>{text.age}</td>
      <td className={`${CELL} max-xl:hidden`}>{text.level}</td>
      <td className="px-4">
        <StatusPill row={row} />
      </td>
      <td className={`${CELL} whitespace-nowrap tabular-nums max-lg:hidden`}>{text.edited}</td>
      <td className="px-4 text-end">
        <EditLink row={row} />
      </td>
    </tr>
  );
  if (!declined) return line;
  // Why it was sent back; Edit is on its row
  return (
    <>
      {line}
      <tr>
        <NoteCell row={row} />
      </tr>
    </>
  );
}

function RowCard({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  return (
    <li className="flex flex-col gap-3">
      <div className={`${CARD} flex flex-col gap-2 p-4`}>
        <span className="leading-6 font-bold text-ink">
          <bdi>{row.title}</bdi>
        </span>
        <CodeLine row={row} className="text-sm leading-5 font-medium text-ink-muted" />
        <span className="text-sm leading-5 font-medium text-ink-muted">
          {[text.kind, text.age, text.edited].join(" · ")}
        </span>
        <span className="mt-1 flex items-center justify-between gap-4">
          <StatusPill row={row} />
          <EditLink row={row} />
        </span>
      </div>
      {row.status === "rejected" && <RejectionBox row={row} phone resend={false} />}
    </li>
  );
}

/** Type: a grey chip (Manners, Story, Task). */
function TypeChip({ name }: { name: string }) {
  return (
    <span className="inline-block rounded-sm bg-surface-muted px-2 py-1 text-[13px] leading-5 font-medium whitespace-nowrap text-ink-muted">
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
        <RowTitle title={row.title} />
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
 * Continue editing: the form the draft was made in, filled in. A story and its tasks open
 * Building a Story; a task, Faith or Manners, Add content. Quran and Arabic have no form yet.
 */
function ContinueLink({ row }: { row: ContentRow }): ReactNode {
  const { dict, locale } = useI18n();
  const d = dict.contentAdmin.drafts;
  const label = d.continueLabel.replace("{title}", row.title);
  const target = formOf(row);
  // A button, as Edit is on the Content page
  const look = `inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-control border-2 border-control bg-surface px-4 text-sm leading-5 font-bold whitespace-nowrap text-primary hover:border-control-hover hover:bg-background ${FOCUS_RING}`;
  if (target) {
    return (
      <Link
        to={`/${locale}/admin/${target.page}`}
        state={{ id: target.id }}
        aria-label={label}
        className={look}
      >
        <PencilIcon className="size-4 shrink-0" />
        {d.continue}
      </Link>
    );
  }
  return (
    <button type="button" aria-disabled="true" aria-label={label} className={`${look} opacity-50`}>
      <PencilIcon className="size-4 shrink-0" />
      {d.continue}
    </button>
  );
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

/** Approvals' Open: an arrow on computers, as it opens the item and has no menu; the word on phones. */
function OpenLink({ row, arrow = false }: { row: ContentRow; arrow?: boolean }): ReactNode {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.inReview;
  const target = openOf(row);
  const label = r.openLabel.replace("{title}", row.title);
  const look = arrow
    ? `grid size-11 place-items-center rounded-full text-ink-muted hover:bg-background ${FOCUS_RING}`
    : `${LINK} leading-6`;
  const inside = arrow ? <ChevronForwardIcon className="size-5" /> : r.open;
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

/** A row's title. A long one is cut at its own end, also in the other language's table. */
function RowTitle({ title }: { title: string }) {
  return (
    <span title={title} className="flex text-sm leading-5 font-bold text-ink">
      <bdi className="min-w-0 truncate">{title}</bdi>
    </span>
  );
}

/** The note across the columns that show: a wider cell would add empty columns to the table. */
function NoteCell({ row }: { row: ContentRow }) {
  const level = useMediaQuery("(min-width: 80rem)");
  const edited = useMediaQuery("(min-width: 64rem)");
  return (
    <td colSpan={5 + Number(level) + Number(edited)} className="px-4 pb-4">
      <RejectionBox row={row} resend={false} />
    </td>
  );
}

/** "Rejected by Sh. Yusuf · 10 Dec", the reviewer's notes, and (`resend`) Edit and resend. */
function RejectionBox({
  row,
  phone = false,
  resend: withResend = true,
}: {
  row: ContentRow;
  phone?: boolean;
  resend?: boolean;
}) {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.inReview;
  const rejection = row.rejection;
  if (!rejection) return null;
  // Isolated, so a name in the other language does not reorder the date
  const date = `\u2068${dayMonth(locale, new Date(rejection.at))}\u2069`;
  const who = rejection.by
    ? r.rejectedBy.replace("{name}", `\u2068${rejection.by.name}\u2069`).replace("{date}", date)
    : r.rejectedOn.replace("{date}", date);
  const target = fixOf(row);
  const label = r.editResendLabel.replace("{title}", row.title);
  const look = phone
    ? `${LINK} self-start text-sm leading-5`
    : `${buttonClasses("secondary")} shrink-0`;
  const resend = !withResend ? null : target ? (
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

/** What was sent as a row: title and code, type, when it was sent, its status and the arrow that opens it. */
function ReviewRow({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  const rejected = row.status === "rejected" && row.rejection;
  return (
    <>
      <tr className="h-[70px] border-t border-line first:border-t-0">
        <td className="px-4 py-3">
          <RowTitle title={row.title} />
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
          <OpenLink row={row} arrow />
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

const STATUS_LOOK = {
  published: [GlobeIcon, "bg-secondary text-on-secondary"],
  approved: [CircleCheckIcon, "bg-success-tint text-success"],
  pending: [ClockIcon, "bg-info-tint text-info"],
  declined: [CircleXIcon, "bg-danger-tint text-danger"],
} as const;

/** Status: Published (globe), Approved (tick), Pending (clock) or Declined (cross). */
export function StatusPill({ row }: { row: ContentRow }) {
  const { dict } = useI18n();
  const status = statusOf(row);
  const [Icon, tone] = STATUS_LOOK[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[13px] leading-5 font-medium whitespace-nowrap ${tone}`}
    >
      <Icon className="size-4 shrink-0" />
      {dict.contentAdmin.content.statuses[status]}
    </span>
  );
}

/** The pencil and "Edit" in a frame, on the content lists and on Planets Content. */
export function EditButton({ to, id, label }: { to: string; id: string; label: string }) {
  const { dict } = useI18n();
  return (
    <Link
      to={to}
      state={{ id }}
      // Its row can be dragged, not the link
      draggable={false}
      aria-label={label}
      className={`inline-flex h-10 w-[84px] shrink-0 items-center justify-center gap-1.5 rounded-control border-2 border-control bg-surface text-sm leading-5 font-bold text-primary hover:border-control-hover hover:bg-background ${FOCUS_RING}`}
    >
      <PencilIcon className="size-4 shrink-0" />
      {dict.contentAdmin.content.edit}
    </Link>
  );
}

/**
 * Edit, until the item is published: then a lock. Planets Content edits what is published, which
 * makes a new version for the reviewer.
 */
function EditLink({ row }: { row: ContentRow }): ReactNode {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  if (row.status === "published") {
    const locked = t.locked.replace("{title}", row.title);
    return (
      <span
        title={locked}
        className="inline-grid h-10 w-[84px] place-items-center text-ink-muted max-md:w-10"
      >
        <LockIcon className="size-5" />
        <span className="sr-only">{locked}</span>
      </span>
    );
  }
  const target = openOf(row);
  if (!target) return null;
  return (
    <EditButton
      to={`/${locale}/admin/${target.page}`}
      id={target.id}
      label={t.editLabel.replace("{title}", row.title)}
    />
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

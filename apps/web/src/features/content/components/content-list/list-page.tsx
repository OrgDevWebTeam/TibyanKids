import { AlertBanner, Button, EmptyState, buttonClasses } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import {
  type ContentRow,
  type Filters,
  PAGE_SIZE,
  type Scope,
  filterCount,
  filtersFrom,
  listContent,
  paramsOf,
} from "@/features/content/utils/content-list";
import { InboxIcon } from "@/shared/components/dashboard-icons";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { DeleteDraftDialog } from "@/features/content/components/delete-draft-dialog";
import { ScopeContext, useWords, CARD, LINK, type State } from "./list-basics";
import { PlanetsNote, AddContent } from "./list-notes";
import { FilterCard } from "./list-filters";
import { TableHead, ContentTable } from "./content-table";
import { ReviewTabs, useCounts } from "./review-rows";

/** The list page of a scope. */
export function ContentList({ scope }: { scope: Scope }) {
  return (
    <ScopeContext value={scope}>
      <ListPage scope={scope} />
    </ScopeContext>
  );
}

/** The content list, with its filters. */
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

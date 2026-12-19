import { AlertBanner, Button } from "@tibyan/ui";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { PageTitle } from "@/components/page-title";
import { type OpenedStory, loadStoryDraft } from "@/features/content-admin/continue-draft";
import { PencilIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { zonedNow } from "@/features/sessions/weekly-time";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { StorySteps, StoryStepsLoading, useStoryBuilder } from "./story-builder";

// Building a Story (tibyan v2, "content admin" · 4 · Building a Story, 233-243391,
// /admin/building-a-story): a story in Ola's five steps, the same as Add content · Story without
// the type to choose. "Save draft" keeps it; a story goes to review once steps 2 and 4 are built.
// Drafts' Continue editing opens a saved story here, its id in the link's state, with Ola's
// skeleton (233-247282) while it loads.

/** The breadcrumb sign: it turns round by itself in Arabic. */
const CRUMB_SIGN = "›";

type Opening =
  { stage: "loading" } | { stage: "failed" } | { stage: "ready"; story: OpenedStory | null };

export function Component() {
  const asked = (useLocation().state as { id?: unknown } | null)?.id;
  const id = typeof asked === "string" ? asked : null;
  const [opening, setOpening] = useState<Opening>(
    id ? { stage: "loading" } : { stage: "ready", story: null },
  );
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const session = getSession();
    if (!id || session.status !== "signed-in") return;
    let live = true;
    void loadStoryDraft(session.token, id).then((result) => {
      if (live)
        setOpening(result.ok ? { stage: "ready", story: result.data } : { stage: "failed" });
    });
    return () => {
      live = false;
    };
  }, [id]);

  if (opening.stage === "ready") return <Builder top={top} start={opening.story} />;
  return <Waiting top={top} failed={opening.stage === "failed"} />;
}

/** The page's head: the crumb, the title, and the Draft chip with when it was saved. */
function Head({
  top,
  savedAt,
  actions,
}: {
  top: RefObject<HTMLDivElement | null>;
  savedAt: string | null;
  actions: ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const b = dict.contentAdmin.building;
  return (
    <>
      <PageTitle title={b.title} />
      <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
        <header className="flex min-w-0 flex-1 flex-col gap-1">
          <nav aria-label={dict.contentAdmin.pagesLabel}>
            <ol className="flex items-center gap-1.5 text-[13px] leading-5 font-medium text-ink-muted">
              <li>{b.title}</li>
              <li aria-hidden="true">{CRUMB_SIGN}</li>
              <li aria-current="page">{b.crumb}</li>
            </ol>
          </nav>
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{b.title}</h1>
          <p className="flex items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
            <span className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5">
              <PencilIcon className="size-3.5" />
              {t.draft}
            </span>
            {savedAt
              ? t.story.autosaved.replace(
                  "{time}",
                  formatDate(locale, new Date(savedAt), { hour: "2-digit", minute: "2-digit" }),
                )
              : t.story.newStory}
          </p>
        </header>
        <div className="hidden gap-3 md:flex">{actions}</div>
      </div>
    </>
  );
}

/** A saved story opening: Ola's skeleton, or why it didn't open. */
function Waiting({ top, failed }: { top: RefObject<HTMLDivElement | null>; failed: boolean }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const d = dict.contentAdmin.drafts;
  const actions = (
    <>
      <Button variant="secondary" disabled>
        {t.saveDraft}
      </Button>
      <Button disabled>{t.sendToReview}</Button>
    </>
  );
  return (
    <>
      <Head top={top} savedAt={null} actions={actions} />
      {failed ? (
        <AlertBanner
          tone="danger"
          action={
            <Link
              to={`/${locale}/admin/drafts`}
              className={`rounded-sm font-bold text-link underline decoration-2 underline-offset-[3px] ${FOCUS_RING}`}
            >
              {d.title}
            </Link>
          }
        >
          {d.loadFailed}
        </AlertBanner>
      ) : (
        <StoryStepsLoading />
      )}
    </>
  );
}

function Builder({
  top,
  start,
}: {
  top: RefObject<HTMLDivElement | null>;
  start: OpenedStory | null;
}) {
  const t = useI18n().dict.contentAdmin.add;
  const builder = useStoryBuilder(top, start);
  const { savedAt, saving, failed } = builder;
  const today = zonedNow(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone).today;

  const actions = (
    <>
      <Button
        variant="secondary"
        disabled={saving}
        aria-busy={saving}
        onClick={() => void builder.save()}
      >
        {t.saveDraft}
      </Button>
      {/* A story goes to review once Ola's Challenge and Outcomes steps are built */}
      <Button disabled>{t.sendToReview}</Button>
    </>
  );

  return (
    <>
      <Head top={top} savedAt={savedAt} actions={actions} />
      {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
      <StorySteps builder={builder} today={today} />
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}

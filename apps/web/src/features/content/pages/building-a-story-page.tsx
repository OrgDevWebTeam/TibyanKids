import { AlertBanner, Button } from "@tibyan/ui";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { type OpenedStory, loadStoryDraft } from "@/features/content/utils/continue-draft";
import { LEVELS, type Level } from "@/features/content/utils/content-list";
import { ClockIcon, PencilIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { zonedNow } from "@/shared/utils/weekly-time";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { LanguageNote, OneLanguage } from "@/features/content/components/form-languages";
import {
  StorySteps,
  StoryStepsLoading,
  useStoryBuilder,
} from "@/features/content/components/story-builder";

// Building a Story (tibyan v2, "content admin" · 4 · Building a Story, 233-243391,
// /admin/building-a-story): a story in Ola's five steps, the same as Add content · Story without
// the type to choose. "Save draft" keeps it; "Send to review" sends it from a complete Preview, and
// the head then shows it In review (436-167157).
// Drafts' Continue editing opens a saved story here, its id in the link's state, with Ola's
// skeleton (233-247282) while it loads.

/** The breadcrumb sign: it turns round by itself in Arabic. */
const CRUMB_SIGN = "›";

type Opening =
  { stage: "loading" } | { stage: "failed" } | { stage: "ready"; story: OpenedStory | null };

/** The Story planet, or that its time is over. */
export function Component() {
  const state = useLocation().state as { id?: unknown; level?: unknown } | null;
  const asked = state?.id;
  // Opened from a level of the Story planet
  const level = LEVELS.find((item) => item === state?.level);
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

  if (opening.stage === "ready") return <Builder top={top} start={opening.story} level={level} />;
  return <Waiting top={top} failed={opening.stage === "failed"} />;
}

/** The page's head: the crumb, the title, and the Draft chip with when it was saved (or sent). */
function Head({
  top,
  savedAt,
  sentAt = null,
  actions,
}: {
  top: RefObject<HTMLDivElement | null>;
  savedAt: string | null;
  sentAt?: string | null;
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
          {sentAt ? (
            <p className="flex items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
              <span className="inline-flex items-center gap-1 rounded-sm bg-info-tint px-2 py-0.5 text-info">
                <ClockIcon className="size-3.5" />
                {dict.contentAdmin.inReview.tabs.in_review}
              </span>
              {t.story.sentToday.replace(
                "{time}",
                formatDate(locale, new Date(sentAt), { hour: "2-digit", minute: "2-digit" }),
              )}
            </p>
          ) : (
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
          )}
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

/** The story's steps. */
function Builder({
  top,
  start,
  level,
}: {
  level?: Level;
  top: RefObject<HTMLDivElement | null>;
  start: OpenedStory | null;
}) {
  const t = useI18n().dict.contentAdmin.add;
  const builder = useStoryBuilder(top, start, level);
  const { savedAt, saving, sending, failed, canSend, sentAt, language } = builder;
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
      {/* Only from a Preview with nothing missing (233-244079) */}
      <Button disabled={!canSend || saving} aria-busy={sending} onClick={() => void builder.send()}>
        {t.sendToReview}
      </Button>
    </>
  );

  return (
    <>
      {/* Once sent, the head shows it In review and has nothing to press (436-167157) */}
      <Head top={top} savedAt={savedAt} sentAt={sentAt} actions={sentAt ? null : actions} />
      {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
      {!sentAt && <LanguageNote why={language.why} />}
      <OneLanguage value={language.one}>
        <StorySteps builder={builder} today={today} />
      </OneLanguage>
      {/* On phones the design puts them under the form */}
      {!sentAt && <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>}
    </>
  );
}

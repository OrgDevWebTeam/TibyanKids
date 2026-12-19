import { AlertBanner, Button } from "@tibyan/ui";
import { useRef } from "react";
import { PageTitle } from "@/components/page-title";
import { PencilIcon } from "@/features/dashboard/dashboard-icons";
import { zonedNow } from "@/features/sessions/weekly-time";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { StorySteps, useStoryBuilder } from "./story-builder";

// Building a Story (tibyan v2, "content admin" · 4 · Building a Story, 233-243391,
// /admin/building-a-story): a new story in Ola's five steps, the same as Add content · Story without
// the type to choose. "Save draft" keeps it; a story goes to review once steps 2 and 4 are built.

/** The breadcrumb sign: it turns round by itself in Arabic. */
const CRUMB_SIGN = "›";

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const b = dict.contentAdmin.building;
  const top = useRef<HTMLDivElement>(null);
  const builder = useStoryBuilder(top);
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

      {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}

      <StorySteps builder={builder} today={today} />
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}

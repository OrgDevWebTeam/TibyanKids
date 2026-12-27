import { type ReactNode } from "react";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useRevalidator } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { TEACHER_CARD, TabLink, TeacherPageHeader } from "@/shared/components/teacher-frame";
import { fill, zoneName } from "@/shared/utils/session-format";
import { teacherZone } from "@/features/teacher/utils/teacher-zone";
import { useI18n } from "@/shared/i18n/locale-data";

// Reserved sessions' frame and its states (Figma "tibyan v2", Teacher sections 3 and 5): the
// title, the Upcoming and Past tabs (two pages), then the list, its loading placeholder or its
// error.

/** Which list of Reserved sessions a page shows. */
export type SessionsTab = "upcoming" | "past";

/** The page title and the tabs. Upcoming shows its count once the list is read. */
export function SessionsHeader({
  timeZone = teacherZone(),
  count,
  tab = "upcoming",
  children,
}: {
  timeZone?: string;
  count?: number;
  tab?: SessionsTab;
  /** At the end of the title's line: Create group session. */
  children?: ReactNode;
}) {
  const { dict, locale } = useI18n();
  const base = `/${locale}/teacher/sessions`;
  const t = dict.teacher.sessions;
  const zone = zoneName(locale, dict.teacher.zone, timeZone, new Date());
  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={fill(t.subtitle, { zone })}>
        {children}
      </TeacherPageHeader>
      <nav aria-label={t.tabsLabel} className="border-b border-line">
        <ul className="-mb-px flex gap-2 overflow-x-auto">
          <li>
            <TabLink current={tab === "upcoming"} to={base}>
              {count === undefined ? t.upcomingTab : fill(t.upcoming, { count: String(count) })}
            </TabLink>
          </li>
          <li>
            <TabLink current={tab === "past"} to={`${base}/past`}>
              {t.past}
            </TabLink>
          </li>
        </ul>
      </nav>
    </>
  );
}

/**
 * Reserved sessions · Loading: four day groups of one row each, and the next session's card,
 * as bg/raised bars that shimmer (TD/Session row skeleton, TD/Side panel skeleton).
 */
export function SessionsLoading({ tab = "upcoming" }: { tab?: SessionsTab }) {
  const { dict } = useI18n();
  return (
    <>
      <SessionsHeader tab={tab} />
      <p role="status" className="sr-only">
        {dict.teacher.sessions.loading}
      </p>
      <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_328px] xl:items-start">
        <div className="flex flex-col gap-6">
          {[0, 1, 2, 3].map((group) => (
            <div key={group} className="flex flex-col gap-2">
              <div className="flex min-h-[22px] items-center gap-2">
                <Skeleton className="h-4 w-35 rounded-full" />
                <Skeleton className="h-3 w-15 rounded-full" />
              </div>
              <div className="flex h-[98px] items-center gap-4 rounded-card border border-line bg-surface px-4 py-3 sm:h-[74px]">
                <Skeleton className="size-12 shrink-0 rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-24 rounded-full" />
                  <Skeleton className="h-3 w-50 max-w-full rounded-full" />
                </div>
                <Skeleton className="h-6 w-22 shrink-0 rounded-full" />
                <Skeleton className="size-5 shrink-0 rounded-full" />
              </div>
            </div>
          ))}
        </div>
        {/* Desktop only, like the side panel it stands for. */}
        <div aria-hidden="true" className="hidden xl:block">
          <div className={TEACHER_CARD}>
            <Skeleton className="h-[18px] w-30 rounded-full" />
            <SkeletonLine circle="size-12" widths={["w-35", "w-24"]} />
            <Skeleton className="h-px w-full rounded-full" />
            <SkeletonLine circle="size-10" widths={["w-50", "w-30"]} />
            <SkeletonLine circle="size-10" widths={["w-45", "w-28"]} />
            <Skeleton className="h-14 w-full rounded-button" />
          </div>
        </div>
      </div>
    </>
  );
}

/** A round placeholder with two text bars beside it. */
function SkeletonLine({ circle, widths }: { circle: string; widths: [string, string] }) {
  return (
    <div className="flex items-center gap-3">
      <Skeleton className={`${circle} shrink-0 rounded-full`} />
      <div className="flex min-w-0 flex-col gap-2">
        <Skeleton className={`h-3.5 ${widths[0]} max-w-full rounded-full`} />
        <Skeleton className={`h-3 ${widths[1]} rounded-full`} />
      </div>
    </div>
  );
}

/** Reserved sessions · Error: Alert · Error · Could not load, with Try again as its link. */
export function SessionsLoadFailed() {
  const { dict } = useI18n();
  const t = dict.teacher.sessions;
  const revalidator = useRevalidator();
  return (
    <div className="max-w-[760px]">
      <AlertBanner
        tone="danger"
        title={t.loadFailedTitle}
        action={
          <button
            type="button"
            disabled={revalidator.state === "loading"}
            onClick={() => void revalidator.revalidate()}
            className={`rounded-sm underline decoration-2 underline-offset-2 ${FOCUS_RING}`}
          >
            {t.retry}
          </button>
        }
      >
        <p className="leading-6 font-medium">{t.loadFailedBody}</p>
      </AlertBanner>
    </div>
  );
}

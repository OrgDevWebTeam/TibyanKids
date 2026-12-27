import type { SetURLSearchParams } from "react-router";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { ClockIcon, CircleCheckIcon, TriangleAlertIcon } from "@/shared/components/dashboard-icons";

type ReviewWelcomeProps = {
  name: string | undefined;
  data: Data | null;
  week: boolean;
  w: <
    K extends
      | "answers"
      | "active"
      | "unread"
      | "dismissed"
      | "questions"
      | "sort"
      | "search"
      | "view"
      | "role"
      | "filters"
      | "state"
      | "audit"
      | "deactivated"
      | "open"
      | "deactivate"
      | "invalid"
      | "conflict"
      | "teacher"
      | "content_admin"
      | "reviewer"
      | "platform_admin"
      | "fixed"
      | "time"
      | "type"
      | "total"
      | "parent"
      | "quran"
      | "arabic"
      | "clear"
      | "notice"
      | "correct"
      | "incorrect"
      | "audio"
      | "faith"
      | "lesson"
      | "character"
      | "story"
      | "area"
      | "details"
      | "desc"
      | "review"
      | "placement"
      | "note"
      | "blocked"
      | "lookup"
      | "child"
      | "settings"
      | "download"
      | "results"
      | "to"
      | "approve"
      | "reject"
      | "undo"
      | "comment"
      | "12-14"
      | "beginner"
      | "intermediate"
      | "advanced"
      | "saved"
      | "failed"
      | "read"
      | "task"
      | "domain"
      | "level"
      | "levels"
      | "version"
      | "draft"
      | "rejected"
      | "in_review"
      | "approved"
      | "published"
      | "archived"
      | "submitted"
      | "publish"
      | "waiting"
      | "mission"
      | "ready"
      | "empty"
      | "preview"
      | "inappropriate"
      | "not_for_age"
      | "other"
      | "resolve"
      | "dismiss"
      | "all"
      | "future"
      | "today"
      | "reported"
      | "openReport"
      | "item"
      | "contentLabel"
      | "dateLabel"
      | "reviewAction"
      | "awaiting"
      | "reportsIntro"
      | "decision"
      | "comments"
      | "writeComment"
      | "writeNote"
      | "chooseDay"
      | "dayRequired"
      | "approvalHelp"
      | "reportLabel"
      | "contentTitle"
      | "description"
      | "actions"
      | "sentAdmin"
      | "sentInfo"
      | "dismissInfo"
      | "newReport"
      | "dayToday"
      | "dayYesterday"
      | "retryHelp"
      | "fixFirst"
      | "waitingPublish"
      | "learningGoals"
      | "challengePrompt"
      | "queueSearch"
      | "age"
      | "oldest"
      | "newest"
      | "queueEmpty"
      | "beforePage"
      | "afterPage"
      | "viewAll"
      | "editor"
      | "returnReview"
      | "unassigned"
      | "away"
      | "notes"
      | "reasonRequired"
      | "manual"
      | "loadError"
      | "reportSearch"
      | "reporter"
      | "received"
      | "reportEmpty"
      | "forward"
      | "unpublish"
      | "unpublishHint"
      | "forwardHint"
      | "dismissHint"
      | "linked"
      | "unpublished"
      | "noAuthor"
      | "confirmVersion"
      | "confirmLive"
      | "saveFirst"
      | "save"
      | "confirm"
      | "cancel"
      | "bands"
      | "inactive"
      | "activate"
      | "edit"
      | "mapped"
      | "emptyResults"
      | "unscheduled"
      | "mapping"
      | "approval"
      | "schedule"
      | "publishNow"
      | "publishError"
      | "from"
      | "competency"
      | "independent"
      | "reminder"
      | "not_observed"
      | "itemDetails"
      | "apply"
      | "noAnswers"
      | "asc"
      | "future_skills"
      | "quran_task"
      | "activity"
      | "enName"
      | "arName"
      | "filterError"
      | "direction"
      | "workspace"
      | "welcome"
      | "intro"
      | "inReview"
      | "reviewHint"
      | "publishHint"
      | "reportedHint"
      | "dashboard"
      | "taxonomy"
      | "stats"
      | "inbox"
      | "soon"
      | "reviewCount"
      | "publishCount"
      | "reportedCount"
      | "reviewEmpty"
      | "publishEmpty"
      | "reportedEmpty"
      | "unavailable"
      | "fail"
      | "denied"
      | "recent"
      | "retry"
      | "updated"
      | "more"
      | "refresh"
      | "close"
      | "allLevels"
      | "familyTask"
      | "taxonomyIntro"
      | "nameOrCode"
      | "allTypes"
      | "allStatuses"
      | "activated"
      | "deactivatedNotice"
      | "ageBandsLabel"
      | "levelsLabel"
      | "liveEmpty"
      | "liveHint"
      | "usedBy"
      | "showFor"
      | "editRules"
      | "deactivateTitle"
      | "deactivateBody"
      | "rules"
      | "levelShort"
      | "allowed"
      | "notAllowed"
      | "rulesNote"
      | "mappedIn"
      | "viewMapped"
      | "noRules"
      | "noReason"
      | "declinedBy"
      | "liveSince"
      | "by"
      | "canPublish"
      | "publishesOn"
      | "publishIntro"
      | "publishSearch"
      | "why"
      | "publishEmptyAll"
      | "declined"
      | "detailsOf"
      | "changeDate"
      | "waitingSince"
      | "contentAdmin"
      | "waitingFor"
      | "reviewOf"
      | "deletedAccount"
      | "childOf"
      | "openReportOf"
      | "reporterId"
      | "statsIntro"
      | "taskLabel"
      | "titleOrId"
      | "tasksHeading"
      | "tasksSummary"
      | "mostNotYet"
      | "mostOwn"
      | "mostReminder"
      | "mostAnswers"
      | "needsLook"
      | "viewOf"
      | "allTime"
      | "notYetMost"
      | "notYetBody"
      | "howItWent"
      | "shareOf"
      | "chartType"
      | "donut"
      | "columns"
      | "answersHeading"
      | "answersHint"
      | "mostChosen"
      | "parentsShare"
      | "notesHeading"
      | "notesCount"
      | "noNotes"
      | "noNote"
      | "teamHeading"
      | "teamIntro"
      | "teamEmpty"
      | "team_inReview"
      | "team_ready"
      | "team_declined"
      | "team_published"
      | "sentBy"
      | "rangeLabel"
      | "rangeToday"
      | "rangeWeek"
      | "introWeek"
      | "todayWeek"
      | "reviewCountWeek"
      | "publishCountWeek"
      | "reportedCountWeek"
      | "publishEmptyWeek"
      | "reportedEmptyWeek"
      | "editTags"
      | "tagsTitle"
      | "tagsHint"
      | "tagsSaved"
      | "whenLabel"
      | "onDay"
      | "byHand"
      | "byHandHelp"
      | "noDay"
      | "resolveHint"
      | "noteHint"
      | "noteLabel"
      | "noteSent"
      | "noteInfo"
      | "fixedInfo"
      | "settingsIntro"
      | "settingsLogOut"
      | "noDayShort",
  >(
    key: K,
  ) => string;
  range: "week" | "today";
  setParams: SetURLSearchParams;
};

/** The greeting, and the days shown. */
export function ReviewWelcome({ name, data, week, w, range, setParams }: ReviewWelcomeProps) {
  const { locale, dict } = useI18n();
  const t = dict.reviewAdmin;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-3xl font-bold">
          {name ? (
            <>
              {t.welcome} <bdi>{name}</bdi>
            </>
          ) : (
            t.dashboard
          )}
        </h1>
        {data && (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            {t.role} <span aria-hidden className="size-1 rounded-full bg-ink-muted" />
            {week
              ? new Intl.DateTimeFormat(locale, {
                  dateStyle: "medium",
                  timeZone: "UTC",
                }).formatRange(new Date(data.from), new Date(data.date))
              : new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(
                  new Date(data.date),
                )}
            <span aria-hidden className="size-1 rounded-full bg-ink-muted" />
            {w("intro")}
          </p>
        )}
      </div>
      <div
        role="radiogroup"
        aria-label={t.rangeLabel}
        className="flex items-center gap-1 rounded-full bg-surface-muted p-1.5"
      >
        {RANGES.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={range === value}
            className={
              "min-h-11 rounded-full px-4 text-sm font-bold text-ink-muted aria-checked:bg-surface aria-checked:text-primary aria-checked:shadow-sm " +
              FOCUS_RING
            }
            onClick={() => setParams(value === "week" ? { range: "week" } : {}, { replace: true })}
          >
            {value === "week" ? t.rangeWeek : t.rangeToday}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Today, or the last 7 days with today (Mohammad, 2026-12-26). In the address, so it stays. */
export const RANGES = ["today", "week"] as const;

export type Data = {
  badges: { review: number; reported: number };
  refreshAfterMs: number;
  date: string;
  /** The first day counted: the date itself, or six days before it. */
  from: string;
  timeZone: string;
  /** Each content admin's content: waiting for review, ready to publish, declined and live. */
  team?: TeamRow[];
} & Record<
  (typeof sections)[number][0],
  {
    total: number;
    /** `by`: the content admin who sent it, for what waits for review. */
    items: Array<{
      id: string;
      title: string | null;
      at: string;
      by?: string | null;
      publishDate?: string | null;
    }>;
  }
>;

export const sections = [
  ["review", ClockIcon, "bg-primary/10 text-primary"],
  ["publish", CircleCheckIcon, "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"],
  ["reported", TriangleAlertIcon, "bg-orange-500/15 text-orange-700 dark:text-orange-300"],
] as const;

export type TeamRow = {
  id: string;
  name: string | null;
  inReview: number;
  ready: number;
  declined: number;
  published: number;
};

import { AlertBanner, EmptyState } from "@tibyan/ui";
import { useCallback, useState } from "react";
import {
  Link,
  type LoaderFunctionArgs,
  useLoaderData,
  useLocation,
  useNavigate,
} from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { ChevronForwardIcon, MicIcon } from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/parent-frame";
import { type Ayah, listAyat } from "@/shared/api/quran-api";
import { fill, happenedAt, isolate } from "@/shared/utils/session-format";
import {
  type NoteList,
  type TeacherNote,
  WAITING_SOURCES,
  listNotes,
  waitingCount,
} from "@/features/teacher/api/teacher-api";
import {
  SuccessToast,
  TEACHER_CARD,
  TabLink,
  TeacherPageHeader,
} from "@/shared/components/teacher-frame";
import { teacherZone } from "@/features/teacher/utils/teacher-zone";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { noteLine } from "@/features/teacher/utils/note-line";

// The Arabic words and sentences a child could not read are in the same lists.
// Reviews (Figma "Teacher dashboard", 7 · Quran recording review: Waiting list, Review sent,
// Empty). The recitations our AI was not sure about, oldest first, and the ones already reviewed.
// Only what Ola's frames show: the notes with nothing to listen to stay in the API, not here.

export type ReviewsTab = "waiting" | "reviewed";

/** The tab in the address: ?tab=reviewed, else Waiting. */
function tabOf(url: string): ReviewsTab {
  return new URL(url).searchParams.get("tab") === "reviewed" ? "reviewed" : "waiting";
}
export type ReviewsData = { tab: ReviewsTab; notes: ApiResult<NoteList>; ayat: Ayah[] };

/** "Sent today, 4:12 PM" or "Sent Wed 2 Dec, 6:05 PM". */
const sentLine = (t: { sentToday: string; sentOn: string }, at: ReturnType<typeof happenedAt>) =>
  fill(at.today ? t.sentToday : t.sentOn, { day: at.day, time: at.time });

export async function loader({ request }: LoaderFunctionArgs): Promise<ReviewsData> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const tab = tabOf(request.url);
  const [notes, ayat] = await Promise.all([
    listNotes(session.token, {
      status: tab === "reviewed" ? "closed" : "open",
      source: WAITING_SOURCES,
    }),
    listAyat(session.token),
  ]);
  return { tab, notes, ayat: ayat.ok ? ayat.data : [] };
}

export function Component() {
  const { tab, notes, ayat } = useLoaderData<ReviewsData>();
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;
  const navigate = useNavigate();
  // A review sent from its page ends here: "Review sent" above the title for a few seconds.
  const location = useLocation();
  const sentFor = (location.state as { sentFor?: string } | null)?.sentFor;
  const [toast, setToast] = useState(sentFor !== undefined);
  // Closed, the page is the Waiting list again, planets too: the address forgets the review.
  const showToast = toast && sentFor !== undefined;
  const closeToast = useCallback(() => {
    setToast(false);
    void navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: null,
      preventScrollReset: true,
    });
  }, [navigate, location.pathname, location.search]);

  const waiting = notes.ok ? waitingCount(notes.data.open) : 0;
  const list = notes.ok ? notes.data.notes : [];
  // The newest review first; the oldest recording first while it waits.
  const shown = tab === "reviewed" ? [...list].reverse() : list;

  return (
    // Ola's phone frames are closer (about 18px between the parts) than the layout's 32px.
    <div className="flex flex-col gap-4.5 lg:gap-8">
      <PageTitle title={t.title} />
      {showToast && (
        <SuccessToast
          inline
          title={t.sentTitle}
          body={fill(t.sentBody, { child: isolate(sentFor) })}
          closeLabel={dict.teacher.availability.close}
          onClose={closeToast}
        />
      )}
      {/* Ola's Review sent frames have no subtitle under the title. */}
      <TeacherPageHeader title={t.title} subtitle={showToast ? undefined : t.subtitle} />

      {/* Alert · Warning, above the tabs while recordings wait (not in the Empty frames). */}
      {tab === "waiting" && shown.length > 0 && (
        <AlertBanner tone="warning" title={t.bannerTitle}>
          <p className="leading-6 font-medium">{t.bannerBody}</p>
        </AlertBanner>
      )}

      <nav aria-label={t.tabsLabel}>
        <ul className="flex overflow-x-auto">
          <li>
            <TabLink
              tall
              current={tab === "waiting"}
              onSelect={() => void navigate(`/${locale}/teacher/reviews`)}
            >
              {waiting > 0 ? fill(t.waiting, { count: String(waiting) }) : t.waitingNone}
            </TabLink>
          </li>
          <li>
            <TabLink
              tall
              current={tab === "reviewed"}
              onSelect={() => void navigate(`/${locale}/teacher/reviews?tab=reviewed`)}
            >
              {t.reviewed}
            </TabLink>
          </li>
        </ul>
      </nav>

      {!notes.ok && <LoadFailed />}
      {notes.ok && shown.length === 0 && (
        <section
          className={`${TEACHER_CARD} items-center justify-center py-3 sm:py-4 xl:min-h-[336px]`}
        >
          <EmptyState
            icon={<MicIcon className="size-8" />}
            title={t.emptyTitle}
            description={tab === "reviewed" ? t.emptyReviewed : t.emptyBody}
          />
        </section>
      )}
      {shown.length > 0 && (
        <ul className="flex flex-col gap-4">
          {shown.map((note) => (
            <li key={note.id}>
              <ReviewRow note={note} ayat={ayat} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const CHIP = "rounded-full px-2.5 py-1 text-sm leading-5 font-bold whitespace-nowrap";
const WARNING_CHIP = "bg-warning-tint text-warning";

/**
 * A recording: the child, the surah and ayah, when it came, and the chip ("AI not sure" while it
 * waits, the teacher's review once sent). The chip sits under the time on phones, at the end from
 * sm up.
 */
function ReviewRow({ note, ayat }: { note: TeacherNote; ayat: Ayah[] }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;
  const name = note.child?.name ?? t.someStudent;
  const chip =
    note.status === "open"
      ? { text: t.aiNotSure, style: WARNING_CHIP }
      : note.decision === "correct"
        ? { text: t.decisions.correct, style: "bg-success-tint text-success" }
        : { text: t.decisions[note.decision ?? "noted"], style: WARNING_CHIP };

  return (
    <Link
      to={`/${locale}/teacher/reviews/recording`}
      state={{ noteId: note.id }}
      className={`flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] hover:bg-surface-muted ${FOCUS_RING}`}
    >
      <Avatar name={name} size="sidebar" />
      <div className="flex min-w-0 flex-1 flex-col items-start">
        <span className="max-w-full truncate leading-6 font-bold text-ink">
          <bdi>{name}</bdi>
        </span>
        {!note.child && (
          <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.shared}</span>
        )}
        <span className="text-sm leading-[22px] font-medium text-ink">
          {noteLine(t, locale, ayat, note)}
        </span>
        <span className="text-sm leading-[22px] font-medium text-ink-muted">
          {sentLine(t, happenedAt(locale, note.createdAt, teacherZone(), new Date()))}
        </span>
        <span className={`${CHIP} ${chip.style} mt-1 sm:hidden`}>{chip.text}</span>
      </div>
      <span className={`${CHIP} ${chip.style} hidden sm:inline`}>{chip.text}</span>
      <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
    </Link>
  );
}

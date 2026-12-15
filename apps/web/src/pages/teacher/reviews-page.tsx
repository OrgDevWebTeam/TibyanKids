import { EmptyState } from "@tibyan/ui";
import { useCallback, useState } from "react";
import {
  Link,
  type LoaderFunctionArgs,
  useLoaderData,
  useLocation,
  useNavigate,
} from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { ChevronForwardIcon, MicIcon } from "@/features/dashboard/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/features/dashboard/parent-frame";
import { type Ayah, listAyat } from "@/features/quran/quran-api";
import { fill, happenedAt, isolate } from "@/features/sessions/session-format";
import { surahName } from "@/features/teacher/review-format";
import {
  type NoteList,
  type TeacherNote,
  WAITING_SOURCES,
  listNotes,
  waitingCount,
} from "@/features/teacher/teacher-api";
import {
  SuccessToast,
  TEACHER_CARD,
  TabLink,
  TeacherPageHeader,
} from "@/features/dashboard/teacher-frame";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// Quran reviews (Figma "Teacher Dashboard", section 7: Waiting list, Review sent, Empty). The
// recitations the checker was not sure about, or the child moved on from after three wrong tries,
// oldest first, and the ones already reviewed. The
// design shows these only; a session cut short and the review sample are left for the designer.

type Tab = "waiting" | "reviewed";
type Data = { tab: Tab; notes: ApiResult<NoteList>; ayat: Ayah[] };

/** The family time zone, where the child sent the recording. */
const FAMILY_TIME_ZONE = "Asia/Amman";

/** "Sent today, 4:12 PM" or "Sent Wed 2 Dec, 6:05 PM". */
const sentLine = (t: { sentToday: string; sentOn: string }, at: ReturnType<typeof happenedAt>) =>
  fill(at.today ? t.sentToday : t.sentOn, { day: at.day, time: at.time });

export async function loader({ request }: LoaderFunctionArgs): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const tab: Tab =
    new URL(request.url).searchParams.get("tab") === "reviewed" ? "reviewed" : "waiting";
  const [notes, ayat] = await Promise.all([
    listNotes(session.token, {
      status: tab === "waiting" ? "open" : "closed",
      source: WAITING_SOURCES,
    }),
    listAyat(session.token),
  ]);
  return { tab, notes, ayat: ayat.ok ? ayat.data : [] };
}

export function Component() {
  const { tab, notes, ayat } = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;
  const navigate = useNavigate();
  // A review sent from its page ends here: "Review sent" for a few seconds.
  const sentFor = (useLocation().state as { sentFor?: string } | null)?.sentFor;
  const [toast, setToast] = useState(sentFor !== undefined);
  const closeToast = useCallback(() => setToast(false), []);

  const waiting = notes.ok ? waitingCount(notes.data.open) : 0;
  const list = notes.ok ? notes.data.notes : [];
  // The newest review first; the oldest recording first while it waits.
  const shown = tab === "reviewed" ? [...list].reverse() : list;

  return (
    <>
      <PageTitle title={t.title} />
      {toast && sentFor !== undefined && (
        <SuccessToast
          title={t.sentTitle}
          body={fill(t.sentBody, { child: isolate(sentFor) })}
          closeLabel={dict.teacher.availability.close}
          onClose={closeToast}
        />
      )}
      <TeacherPageHeader title={t.title} subtitle={t.subtitle} />

      <nav aria-label={t.tabsLabel} className="border-b border-line">
        <ul className="-mb-px flex gap-2 overflow-x-auto">
          <li>
            <TabLink
              current={tab === "waiting"}
              onSelect={() => void navigate(`/${locale}/teacher/reviews`)}
            >
              {fill(t.waiting, { count: String(waiting) })}
            </TabLink>
          </li>
          <li>
            <TabLink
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
        <section className={`${TEACHER_CARD} min-h-[400px] items-center justify-center`}>
          <EmptyState
            icon={<MicIcon className="size-8" />}
            title={t.emptyTitle}
            description={tab === "waiting" ? t.emptyBody : t.emptyReviewed}
          />
        </section>
      )}
      {shown.length > 0 && (
        <ul className="flex flex-col gap-3">
          {shown.map((note) => (
            <li key={note.id}>
              <ReviewRow note={note} ayat={ayat} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A recording: the child, the surah and ayah, when it came, and why it is here. */
function ReviewRow({ note, ayat }: { note: TeacherNote; ayat: Ayah[] }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;
  const name = note.child?.name ?? "";
  const chip =
    note.status === "open"
      ? {
          text: note.source === "retry_limit" ? t.threeTries : t.aiNotSure,
          style: "bg-warning-tint text-warning",
        }
      : note.decision === "correct"
        ? { text: t.decisions.correct, style: "bg-success-tint text-success" }
        : { text: t.decisions[note.decision ?? "noted"], style: "bg-warning-tint text-warning" };

  return (
    <Link
      to={`/${locale}/teacher/reviews/recording`}
      state={{ noteId: note.id }}
      className={`flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] hover:bg-surface-muted ${FOCUS_RING}`}
    >
      <Avatar name={name} size="sidebar" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate leading-6 font-bold text-ink">
          <bdi>{name}</bdi>
        </span>
        <span className="text-sm leading-[22px] font-medium text-ink">
          {fill(t.ayah, { surah: surahName(locale, ayat, note.surah), ayah: String(note.ayah) })}
        </span>
        <span className="text-sm leading-[22px] font-medium text-ink-muted">
          {sentLine(t, happenedAt(locale, note.createdAt, FAMILY_TIME_ZONE, new Date()))}
        </span>
      </div>
      <span
        className={`rounded-full px-2.5 py-1 text-sm leading-5 font-bold whitespace-nowrap ${chip.style}`}
      >
        {chip.text}
      </span>
      <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
    </Link>
  );
}

import { Button, EmptyState } from "@tibyan/ui";
import { type ReactNode, useCallback, useState } from "react";
import {
  Link,
  type LoaderFunctionArgs,
  useLoaderData,
  useLocation,
  useNavigate,
  useRevalidator,
} from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { ChevronForwardIcon, MicIcon } from "@/features/dashboard/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/features/dashboard/parent-frame";
import { type Ayah, listAyat } from "@/features/quran/quran-api";
import { fill, happenedAt, isolate } from "@/features/sessions/session-format";
import { surahName } from "@/features/teacher/review-format";
import {
  NOTED_ONLY_SOURCES,
  type NoteList,
  type TeacherNote,
  WAITING_SOURCES,
  decideNote,
  listNotes,
  toNoteCount,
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
// oldest first, and the ones already reviewed. "To note" (not in the design yet): the notes with
// nothing to listen to, where every recording of an ayah was unclear or a session ran out of time;
// the teacher marks each one noted on its row, and it moves to Reviewed. The review sample is left
// for the designer.

type Tab = "waiting" | "to-note" | "reviewed";

/** The note kinds each tab lists. */
const TAB_SOURCES = {
  waiting: WAITING_SOURCES,
  "to-note": NOTED_ONLY_SOURCES,
  reviewed: [...WAITING_SOURCES, ...NOTED_ONLY_SOURCES],
};

/** The tab in the address: ?tab=to-note or ?tab=reviewed, else Waiting. */
function tabOf(url: string): Tab {
  const tab = new URL(url).searchParams.get("tab");
  return tab === "to-note" || tab === "reviewed" ? tab : "waiting";
}
type Data = { tab: Tab; notes: ApiResult<NoteList>; ayat: Ayah[] };

/** The family time zone, where the child sent the recording. */
const FAMILY_TIME_ZONE = "Asia/Amman";

/** "Sent today, 4:12 PM" or "Sent Wed 2 Dec, 6:05 PM". */
const sentLine = (t: { sentToday: string; sentOn: string }, at: ReturnType<typeof happenedAt>) =>
  fill(at.today ? t.sentToday : t.sentOn, { day: at.day, time: at.time });

export async function loader({ request }: LoaderFunctionArgs): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const tab = tabOf(request.url);
  const [notes, ayat] = await Promise.all([
    listNotes(session.token, {
      status: tab === "reviewed" ? "closed" : "open",
      source: TAB_SOURCES[tab],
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
  const toNote = notes.ok ? toNoteCount(notes.data.open) : 0;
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
              current={tab === "to-note"}
              onSelect={() => void navigate(`/${locale}/teacher/reviews?tab=to-note`)}
            >
              {fill(t.toNote, { count: String(toNote) })}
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
            title={tab === "to-note" ? t.emptyToNoteTitle : t.emptyTitle}
            description={
              { waiting: t.emptyBody, "to-note": t.emptyToNoteBody, reviewed: t.emptyReviewed }[tab]
            }
          />
        </section>
      )}
      {tab === "to-note" && shown.length > 0 && (
        <p className="leading-6 font-medium text-ink-muted">{t.toNoteIntro}</p>
      )}
      {shown.length > 0 && (
        <ul className="flex flex-col gap-3">
          {shown.map((note) => (
            <li key={note.id}>
              {NOTED_ONLY_SOURCES.includes(note.source) ? (
                <NoteRow note={note} ayat={ayat} />
              ) : (
                <ReviewRow note={note} ayat={ayat} />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const ROW =
  "flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
const CHIP = "rounded-full px-2.5 py-1 text-sm leading-5 font-bold whitespace-nowrap";
const WARNING_CHIP = "bg-warning-tint text-warning";

/** The child, the surah and ayah, and when it came: the start of every row. */
function RowText({ note, ayat }: { note: TeacherNote; ayat: Ayah[] }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;
  const name = note.child?.name ?? "";
  return (
    <>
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
    </>
  );
}

function Chip({ style, children }: { style: string; children: ReactNode }) {
  return <span className={`${CHIP} ${style}`}>{children}</span>;
}

/** A recording: the child, the surah and ayah, when it came, and why it is here. */
function ReviewRow({ note, ayat }: { note: TeacherNote; ayat: Ayah[] }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;
  const chip =
    note.status === "open"
      ? { text: note.source === "retry_limit" ? t.threeTries : t.aiNotSure, style: WARNING_CHIP }
      : note.decision === "correct"
        ? { text: t.decisions.correct, style: "bg-success-tint text-success" }
        : { text: t.decisions[note.decision ?? "noted"], style: WARNING_CHIP };

  return (
    <Link
      to={`/${locale}/teacher/reviews/recording`}
      state={{ noteId: note.id }}
      className={`${ROW} hover:bg-surface-muted ${FOCUS_RING}`}
    >
      <RowText note={note} ayat={ayat} />
      <Chip style={chip.style}>{chip.text}</Chip>
      <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
    </Link>
  );
}

/**
 * A note with nothing to listen to: every recording of the ayah was unclear, or the session ran out
 * of time. Open, it has "Mark as noted"; once noted, it shows so in Reviewed and opens nothing.
 */
function NoteRow({ note, ayat }: { note: TeacherNote; ayat: Ayah[] }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;
  const revalidator = useRevalidator();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function markNoted() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setBusy(true);
    setFailed(false);
    const result = await decideNote(session.token, note.id, "noted");
    // Noted here, or by another teacher or tab first: either way it leaves the list
    if (result === "failed") {
      setFailed(true);
      setBusy(false);
    } else {
      await revalidator.revalidate();
    }
  }

  const why = note.source === "unclear_audio" ? t.unclearTries : t.timeRanOut;
  return (
    <div className={`${ROW} flex-wrap`}>
      <RowText note={note} ayat={ayat} />
      {note.status === "open" ? (
        <>
          <Chip style={WARNING_CHIP}>{why}</Chip>
          <Button
            variant="secondary"
            disabled={busy}
            aria-label={fill(t.markNotedLabel, {
              child: note.child?.name ?? "",
              surah: surahName(locale, ayat, note.surah),
              ayah: String(note.ayah),
            })}
            onClick={() => void markNoted()}
          >
            {t.markNoted}
          </Button>
          {failed && (
            <p role="alert" className="w-full text-sm font-medium text-danger">
              {t.markFailed}
            </p>
          )}
        </>
      ) : (
        <Chip style={WARNING_CHIP}>{t.decisions.noted}</Chip>
      )}
    </div>
  );
}

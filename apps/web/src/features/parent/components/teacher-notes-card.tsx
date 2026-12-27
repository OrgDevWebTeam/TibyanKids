import { buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { Avatar } from "@/shared/components/parent-frame";
import { fill, isolate } from "@/shared/utils/session-format";
import { type NotedSession } from "@/features/parent/hooks/use-new-notes";
import { useI18n } from "@/shared/i18n/locale-data";
import { SESSIONS_CARD } from "./sessions-header";

/** Where Read and Reply lead: the note on Past sessions, and whether to open on its reply box. */
export type NoteLink = { noteId: string; reply: boolean };

/**
 * Teacher notes (Figma "Parent Dashboard", 14 · Sessions: Seat booked, 732:114793): how many notes
 * are new, the newest one, and Read and Reply, which open it on Past sessions. Only while there is
 * a new note. A long note stops after four lines here.
 */
export function TeacherNotesCard({
  notes,
  nameOf,
}: {
  notes: NotedSession[];
  nameOf: (childId: string) => string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const newest = notes[0];
  if (!newest) return null;
  const teacher = newest.teacherName ?? t.teacherFallback;
  const past = `/${locale}/dashboard/sessions/past`;
  const to = (reply: boolean): NoteLink => ({ noteId: newest.note.id, reply });
  return (
    <section aria-labelledby="teacher-notes" className={`${SESSIONS_CARD} max-xl:order-first`}>
      <div className="flex items-center gap-2">
        <h2 id="teacher-notes" className="leading-[22px] font-bold text-ink">
          {t.notes.title}
        </h2>
        <span className="rounded-lg bg-secondary px-2 py-1 text-sm leading-5 font-medium text-on-secondary">
          {fill(t.notes.count, { count: String(notes.length) })}
        </span>
      </div>
      <div className="flex items-start gap-3">
        <Avatar name={teacher} size="row" letters={2} />
        <div id="teacher-notes-newest" className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-sm leading-5 font-bold text-ink">
            {fill(t.notes.from, {
              teacher: isolate(teacher),
              child: isolate(nameOf(newest.childId)),
            })}
          </p>
          <p className="line-clamp-4 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            <bdi>{fill(t.notes.quote, { text: newest.note.text })}</bdi>
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Link
          to={past}
          state={to(false)}
          aria-describedby="teacher-notes-newest"
          className={buttonClasses("secondary", "md", true)}
        >
          {t.notes.read}
        </Link>
        <Link
          to={past}
          state={to(true)}
          aria-describedby="teacher-notes-newest"
          className={buttonClasses("ghost", "md", true)}
        >
          {t.notes.reply}
        </Link>
      </div>
    </section>
  );
}

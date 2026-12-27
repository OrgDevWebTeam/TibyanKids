import { useState } from "react";
import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { BookOpenIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { fill, isolate } from "@/shared/utils/session-format";
import { saveLessonTitle } from "@/features/teacher/api/lesson-api";
import type { Subject } from "@/features/teacher/api/bookings-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { CHIP, Detail } from "./session-parts";

/** Who set the session's title: the parent when booking, the teacher, or nobody yet. */
export type TitleSource = "parent" | "you" | "none";

function SourceChip({ source }: { source: TitleSource }) {
  const t = useI18n().dict.teacher.sessions;
  if (source === "parent") {
    return <span className={`${CHIP} bg-info-tint text-info`}>{t.setByParent}</span>;
  }
  if (source === "you") {
    return <span className={`${CHIP} bg-secondary text-on-secondary`}>{t.setByYou}</span>;
  }
  return <span className={`${CHIP} bg-warning-tint text-warning`}>{t.needsTitle}</span>;
}

/** The session's subject: Quran in purple, Arabic in yellow, as in the design. */
function SubjectChip({ subject }: { subject: Subject }) {
  const names = useI18n().dict.sessions.subjects;
  const tone = subject === "quran" ? "bg-secondary text-on-secondary" : "bg-warning-tint text-ink";
  return <span className={`${CHIP} ${tone}`}>{names[subject]}</span>;
}

/**
 * Session title: who set it, the title, and Edit title. With no title yet the form is open, with
 * the hint that the parent left it to the teacher. `lesson` is given only where it can change.
 */
export function TitleDetail({
  title,
  subject = null,
  source,
  hint,
  childName,
  lesson,
  onSaved,
}: {
  title: string | null;
  subject?: Subject | null;
  source: TitleSource | null;
  /** What to set the title from: the child's level and biggest gap, when known. */
  hint?: string;
  childName: string;
  lesson?: { bookingId: string; date: string };
  onSaved?: (title: string) => void;
}) {
  const t = useI18n().dict.teacher.sessions;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = lesson && (editing || !title);

  const save = async () => {
    const session = getSession();
    const value = draft.trim();
    if (session.status !== "signed-in" || !lesson || !value) return;
    setBusy(true);
    setFailed(false);
    const result = await saveLessonTitle(session.token, lesson.bookingId, lesson.date, value);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setEditing(false);
    onSaved?.(result.data);
  };

  return (
    <Detail icon={<BookOpenIcon className="size-5" />} label={t.sessionTitle}>
      <div className="flex flex-col gap-2 pt-1">
        {(subject || source) && (
          <div className="flex flex-wrap gap-2">
            {subject && <SubjectChip subject={subject} />}
            {source && <SourceChip source={source} />}
          </div>
        )}
        {title && !open && <p dir="auto">{title}</p>}
        {!title && lesson && (
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {[t.titleHint, hint].filter(Boolean).join(" ")}
          </p>
        )}
        {lesson && !open && (
          <button
            type="button"
            onClick={() => {
              setDraft(title ?? "");
              setEditing(true);
            }}
            className={`self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
          >
            {t.editTitle}
          </button>
        )}
        {open && (
          <form
            className="flex flex-col gap-3 font-medium"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <TextField
              id="session-title"
              label={t.titleLabel}
              placeholder={t.titlePlaceholder}
              hint={fill(t.titleHelp, { name: isolate(childName) })}
              maxLength={100}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            {failed && <AlertBanner tone="danger">{t.titleFailed}</AlertBanner>}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" variant="primary" disabled={busy || !draft.trim()}>
                {t.saveTitle}
              </Button>
              {title && (
                <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                  {t.cancel}
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </Detail>
  );
}

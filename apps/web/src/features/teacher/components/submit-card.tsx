import { AlertBanner, Button } from "@tibyan/ui";
import { useState } from "react";
import { type RecordedSession } from "@/shared/api/recording-api";
import { fill, isolate } from "@/shared/utils/session-format";
import { type Submitted, submitSession } from "@/features/teacher/api/lesson-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

/**
 * "Submit to the parent": sends the note and the video of a session that is over. Until then both are
 * the teacher's drafts, and after it neither can be changed.
 */
export function SubmitCard({
  lesson,
  childName,
  busy,
  card,
  onSubmitted,
}: {
  lesson: RecordedSession;
  /** The child of a one-to-one session; left out for a group. */
  childName?: string;
  /** The note is being written, or a video uploaded: that comes first. */
  busy: boolean;
  card: string;
  onSubmitted: (sent: Submitted) => void;
}) {
  const t = useI18n().dict.teacher.sessions.submit;
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSending(true);
    setFailed(false);
    const result = await submitSession(session.token, lesson);
    setSending(false);
    if (result.ok) onSubmitted(result.data);
    else setFailed(true);
  };

  return (
    <section aria-labelledby="session-submit" className={card}>
      <h2 id="session-submit" className="leading-6 font-bold text-ink">
        {t.title}
      </h2>
      <p className="leading-6 font-medium text-ink-muted">
        {childName === undefined ? t.groupBody : fill(t.body, { name: isolate(childName) })}
      </p>
      {busy && <p className="text-sm leading-[22px] font-bold text-ink">{t.finishFirst}</p>}
      {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
      <Button
        type="button"
        variant="primary"
        fullWidth
        loading={sending}
        disabled={busy}
        onClick={() => void submit()}
      >
        {childName === undefined ? t.groupAction : t.action}
      </Button>
    </section>
  );
}

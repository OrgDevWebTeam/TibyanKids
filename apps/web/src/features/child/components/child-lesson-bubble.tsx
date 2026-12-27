import { Button } from "@tibyan/ui";
import { useId } from "react";
import { CloseIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { childLessonText } from "@/features/child/utils/child-lesson-text";
import { type Pet, PET_SHIP_ART } from "@/features/child/utils/pet-choice";
import { type ChildLessonReminder, useChildLesson } from "@/features/child/hooks/use-child-lesson";
import "./child-lesson.css";

/**
 * "Live session reminder" (Figma "Child World · 6–8", section 9c, CW/Session reminder): the pet says
 * it from its ship, in a white bubble 400 / 380 / 214px wide: the title, who teaches, the session's
 * title and Join your class (the design says "Join on Google Meet"; Osama, 24/12). The frame shows it
 * in the first 5 minutes of the class; here it comes 15 minutes before (Osama, 15/12), so until the
 * start the title counts the minutes. While the teacher has saved no link, Join is locked and the
 * pet says so. ✕ leaves it in the bell.
 */
export function ChildLessonBubble({
  reminder,
  className = "",
}: {
  reminder: ChildLessonReminder;
  className?: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.childLesson;
  const titleId = useId();
  const { title, message, topic } = childLessonText(locale, t, reminder);
  return (
    <section aria-labelledby={titleId} className={`cw-lesson ${className}`}>
      <div className="cw-lesson-body">
        <div className="flex items-start gap-2">
          <h2 id={titleId} className="cw-lesson-title">
            {title}
          </h2>
          <button
            type="button"
            aria-label={dict.childMode.close}
            onClick={reminder.close}
            className="cw-lesson-close"
          >
            <CloseIcon className="size-5 desktop:size-6" />
          </button>
        </div>
        <p className="cw-lesson-message">{message}</p>
        {topic && <p className="cw-lesson-topic">{topic}</p>}
        <Button
          fullWidth
          className="cw-lesson-join"
          disabled={!reminder.lesson.booking.hasMeetingLink}
          loading={reminder.joining}
          onClick={() => void reminder.join()}
        >
          {t.join}
        </Button>
        {reminder.failed && (
          <p role="alert" className="cw-lesson-failed">
            {t.failed}
          </p>
        )}
      </div>
      <span aria-hidden="true" className="cw-lesson-tail" />
    </section>
  );
}

/**
 * The same reminder on the pages without the bell (Osama, 15/12: the child sees it inside a planet
 * too). The design has no frame for it. With `pet`, the page has no pet of its own, so the pet comes
 * with its bubble and leaves with it.
 */
export function ChildLessonDock({ pet }: { pet: Pet }) {
  const reminder = useChildLesson();
  return (
    <>
      <ChildLessonStatus reminder={reminder} />
      {reminder?.speaking && (
        <div className="cw-lesson-dock">
          <img src={PET_SHIP_ART[pet].waving} alt="" width={256} height={256} />
          <ChildLessonBubble reminder={reminder} />
        </div>
      )}
    </>
  );
}

/** Screen readers hear it once 15 minutes before and once at the start, not at every minute. */
export function ChildLessonStatus({ reminder }: { reminder: ChildLessonReminder | undefined }) {
  const { dict } = useI18n();
  const t = dict.childLesson;
  return (
    <p role="status" className="sr-only">
      {reminder && (reminder.lesson.minutesLeft > 0 ? t.soon : t.now)}
    </p>
  );
}

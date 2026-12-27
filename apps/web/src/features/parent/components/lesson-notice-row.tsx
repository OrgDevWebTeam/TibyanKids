import { Button } from "@tibyan/ui";
import { useState } from "react";
import { type ParentNotification, markRead } from "@/shared/api/notifications-api";
import { openMeet } from "@/shared/utils/open-meet";
import { openLessonRoom } from "@/shared/utils/room-lesson";
import { fill, happenedAt, isolate } from "@/shared/utils/session-format";
import { VideoIcon } from "@/shared/components/session-icons";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { type LiveLesson, minutesLeft } from "@/features/parent/utils/live-lesson";

type Props = {
  item: ParentNotification;
  lesson: LiveLesson;
  childName: string;
  now: Date;
  /** The button fills the row in the bell's pop-up, and not on the Notifications page. */
  wide?: boolean;
  onRead?: () => void;
};

/**
 * "Session starting" (Figma "Parent Dashboard", 14 · Sessions, "Session link notification"): the
 * brand at 12%, 16px radius, 12px padding and gaps, the title (Label Small) over its details, and
 * Join this session. Join asks the API for the teacher's Google Meet link and opens it in a new
 * tab; while the teacher has saved none, it is locked and the details say so.
 */
export function LessonNoticeRow({ item, lesson, childName, now, wide = false, onRead }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.notifications.lesson;
  const [joining, setJoining] = useState(false);
  const [failed, setFailed] = useState(false);
  const { booking, familyTimeZone, teacherName } = lesson;
  const next = booking.nextLesson;
  if (!next) return null;

  const left = minutesLeft(lesson, now);
  const title = fill(left > 0 ? plural(locale, left, t.startsIn) : t.started, { name: childName });
  const about = fill(next.topic ? t.topicWith : t.lessonWith, {
    topic: isolate(next.topic ?? ""),
    teacher: isolate(teacherName ?? dict.sessions.teacherFallback),
  });
  const time = happenedAt(locale, next.startsAt, familyTimeZone, now).time;
  const details = `${about} · ${time}. ${booking.hasMeetingLink ? t.linkReady : t.noLink}`;

  async function join() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setFailed(false);
    setJoining(true);
    const opened = await openMeet(() => openLessonRoom(session.token, booking));
    setJoining(false);
    if (!opened) return setFailed(true);
    if (item.read) return;
    const result = await markRead(session.token, item.id);
    if (result.ok) onRead?.();
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-[rgb(91_46_255/0.12)] p-3">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary"
        >
          <VideoIcon />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-baseline gap-2">
            <bdi
              dir={locale === "ar" ? "rtl" : "ltr"}
              className="min-w-0 flex-1 text-sm leading-5 font-bold text-ink rtl:leading-[22px]"
            >
              {title}
            </bdi>
            <span className="shrink-0 text-sm leading-5 font-medium text-ink-muted">{t.now}</span>
          </div>
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {details}
          </p>
        </div>
      </div>
      <Button
        disabled={!booking.hasMeetingLink}
        loading={joining}
        onClick={() => void join()}
        className={wide ? "w-full" : "w-full sm:w-auto sm:self-start"}
      >
        {!joining && <VideoIcon />}
        {dict.sessions.join}
      </Button>
      {failed && (
        <p role="alert" className="text-sm leading-[22px] font-medium text-danger">
          {dict.sessions.joinFailed}
        </p>
      )}
    </div>
  );
}

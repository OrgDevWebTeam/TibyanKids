import { Button } from "@tibyan/ui";
import { useEffect, useId, useRef, useState } from "react";
import { BellIcon } from "@/shared/components/dashboard-icons";
import { VideoIcon } from "@/shared/components/session-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { FOCUS_RING, GLASS } from "./child-menu";
import { ChildLessonStatus } from "./child-lesson-bubble";
import { childLessonText } from "@/features/child/utils/child-lesson-text";
import { type ChildLessonReminder } from "@/features/child/hooks/use-child-lesson";

/**
 * The bell of the Child World bar ("Home nav bar": XP, notifications and language): a glass circle
 * the size of the child's chip that opens a small dropdown in the menu's glass. There is no child
 * inbox in the API yet (a child's login may not read /notifications, and the parent's would not
 * be the child's), so it has one notice, from the child's own lessons: the booked lesson about to
 * start, with Join, under a dot on the bell. Otherwise it says nothing is new.
 */
export function ChildBell({ reminder }: { reminder?: ChildLessonReminder | undefined }) {
  const { dict, locale } = useI18n();
  const t = dict.notifications;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Escape or a tap outside closes it; Escape puts focus back on the bell.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const lesson = reminder && childLessonText(locale, dict.childLesson, reminder);
  const label = dict.dashboard.parentPages.notifications;

  return (
    <div ref={wrapper} className="relative">
      <ChildLessonStatus reminder={reminder} />
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={
          lesson ? `${label}, ${dict.dashboard.unreadNotifications.replace("{count}", "1")}` : label
        }
        onClick={() => setOpen((value) => !value)}
        className={`grid size-11 place-items-center rounded-full tablet:size-12 desktop:size-14 ${FOCUS_RING}`}
      >
        <span
          className={`relative grid size-10 place-items-center rounded-full backdrop-blur-[17.5px] hover:bg-[rgb(255_255_255/0.1)] tablet:size-12 desktop:size-14 ${GLASS}`}
        >
          <BellIcon className="size-5 desktop:size-6" />
          {lesson && (
            <span
              aria-hidden="true"
              className="absolute end-0 top-0 size-2.5 rounded-full bg-[#ff7a59] desktop:size-3"
            />
          )}
        </span>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className={`absolute end-0 top-full z-20 mt-2 flex w-[260px] flex-col items-center gap-2 rounded-[20px] px-4 py-5 text-center backdrop-blur-md motion-safe:animate-fade-in ${GLASS}`}
      >
        <span
          aria-hidden="true"
          className="grid size-12 place-items-center rounded-full bg-[rgb(255_255_255/0.08)]"
        >
          {lesson ? <VideoIcon className="size-6" /> : <BellIcon className="size-6" />}
        </span>
        <p className="leading-6 font-bold">{lesson?.title ?? t.emptyTitle}</p>
        <p className="text-sm leading-[22px] text-[#cfc8f2]">{lesson?.message ?? t.childEmpty}</p>
        {lesson?.topic && <p className="text-sm leading-[22px] font-bold">{lesson.topic}</p>}
        {reminder && (
          <Button
            fullWidth
            disabled={!reminder.lesson.booking.hasMeetingLink}
            loading={reminder.joining}
            onClick={() => void reminder.join()}
          >
            {dict.childLesson.join}
          </Button>
        )}
        {reminder?.failed && !reminder.speaking && (
          <p role="alert" className="text-sm leading-[22px] text-danger">
            {dict.childLesson.failed}
          </p>
        )}
      </div>
    </div>
  );
}

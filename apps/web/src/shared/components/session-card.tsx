import { Button } from "@tibyan/ui";
import { type ReactNode, useId } from "react";
import { type Locale } from "@/shared/i18n/config";
import { type Dictionary } from "@/shared/i18n/locale-data";
import { topicOf } from "@/shared/utils/family-sessions";
import { type Booking } from "@/shared/api/sessions-api";
import {
  dateTile,
  fill,
  formatTimeRange,
  initials,
  isolate,
  nameList,
  shortDay,
} from "@/shared/utils/session-format";
import { CircleXIcon, ClockIcon, UserIcon, VideoIcon } from "./session-icons";
import { SubjectTag } from "./subject-tag";
import { type CalendarDay } from "@/shared/utils/weekly-time";

/**
 * The date tile of a session card (PD/Session card: Date): 64px, radius/lg, 8px padding, the
 * bubble tint (primary at 12%); the weekday in brand Label Small, the day in H4, the month in Body
 * Small.
 */
export function DateTile({ locale, day }: { locale: Locale; day: CalendarDay }) {
  const tile = dateTile(locale, day);
  return (
    <span
      aria-hidden="true"
      className="flex w-16 shrink-0 flex-col items-center rounded-2xl bg-primary/12 p-2 text-center"
    >
      <span className="text-sm leading-5 font-bold text-link uppercase">{tile.weekday}</span>
      <span className="text-xl leading-7 font-bold text-ink">{tile.day}</span>
      <span className="text-sm leading-[22px] font-medium text-ink-muted">{tile.month}</span>
    </span>
  );
}

// Avatar, Type Initials, on the secondary action colour: 28px with Caption (session card), 64px
// with H4 (teacher card) and 96px with H2 (teacher profile).
const INITIALS_SIZES = {
  small: "size-7 text-caption font-medium",
  large: "size-16 text-xl leading-7 font-bold",
  profile: "size-24 text-[2rem] leading-10 font-bold",
};

/** A teacher's initials. Decorative: the name is always written next to them. */
export function TeacherInitials({
  name,
  size,
}: {
  name: string;
  size: keyof typeof INITIALS_SIZES;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-secondary text-on-secondary ${INITIALS_SIZES[size]}`}
    >
      {initials(name)}
    </span>
  );
}

type SessionCardProps = {
  t: Dictionary["sessions"];
  locale: Locale;
  booking: Booking;
  /** The day and the hours ("HH:MM") the family reads, not the teacher's of `booking`. */
  day: CalendarDay;
  start: string;
  end: string;
  teacherName: string;
  childName: string;
  /** Cancel session works until 15 minutes before the lesson (then: disabled). */
  canCancel: boolean;
  onCancel: (booking: Booking) => void;
  /** Join opens the lesson's Google Meet link (`canJoin`); otherwise it stays locked. */
  canJoin: boolean;
  /** The link is on its way: Join shows it is busy. */
  joining: boolean;
  onJoin: (booking: Booking) => void;
  /** Cancelled on this visit: the card says so and offers Book again instead. */
  bookAgain?: ReactNode;
};

// Danger ghost: 40px tall, 12px at each side, the error text, its tint on hover; grey when off.
export const DANGER_GHOST =
  "inline-flex h-10 min-w-11 items-center justify-center rounded-button px-3 leading-5 font-bold text-danger hover:bg-danger-tint active:bg-danger-tint disabled:cursor-not-allowed disabled:text-action-disabled-text disabled:hover:bg-transparent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * A one-to-one session (PD/Session card, One-to-one): the date tile, then the session, its
 * teacher, its hour and its child, then Join and Cancel session with the 15-minute rule under it
 * (Join locked). Once cancelled, a Cancelled tag and Book again (Cancelled). 16px
 * padding, radius/xl, border/subtle; on phones the buttons go under the rest, full width.
 *
 * Join opens the lesson's Google Meet link in a new tab, from 15 minutes before the lesson until it
 * ends, once the teacher has saved the link; before that it is locked (Join locked). The title is
 * the lesson's topic ("Surah Al-Fil · recitation"), or "Teacher will choose" while it is left to the
 * teacher (Confirm booking's Title). The design also writes the Meet link on the card; the API gives
 * it only to Join, around the lesson, so it is left out.
 *
 * Cancel is a real disabled button from 15 minutes before the lesson, with its rule right under it
 * (Dev note · Cancel session availability).
 */
export function SessionCard({
  t,
  locale,
  booking,
  day,
  start,
  end,
  teacherName,
  childName,
  canCancel,
  onCancel,
  canJoin,
  joining,
  onJoin,
  bookAgain,
}: SessionCardProps) {
  const ruleId = useId();
  const dayName = (date: string) => {
    const [year = 0, month = 0, dayOfMonth = 0] = date.split("-").map(Number);
    return shortDay(locale, { year, month, day: dayOfMonth });
  };
  const title = topicOf(booking) ?? t.teacherChooses;
  // A request the teacher has not accepted yet: no Join, it waits for the teacher
  const waiting = booking.approval === "pending";
  return (
    <li className="flex flex-col gap-3 rounded-button border border-line bg-surface p-4 lg:flex-row lg:items-center lg:gap-4">
      <div className="flex min-w-0 flex-1 items-start gap-4 lg:items-center">
        <DateTile locale={locale} day={day} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {booking.subject && (
            <div className="flex">
              <SubjectTag subject={booking.subject} />
            </div>
          )}
          <h3 className="leading-[22px] font-bold text-ink">
            <bdi>{title}</bdi>
          </h3>
          <div className="flex flex-col">
            <div className="flex items-center gap-2 py-1">
              <TeacherInitials name={teacherName} size="small" />
              <bdi className="truncate text-sm leading-5 font-bold text-ink">{teacherName}</bdi>
            </div>
            <p className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
              <ClockIcon className="size-4 shrink-0" />
              {formatTimeRange(locale, start, end)}
            </p>
          </div>
          <p className="flex items-center gap-2 text-sm leading-[22px] font-medium text-ink-muted">
            <UserIcon className="size-4 shrink-0" />
            {fill(t.forChild, { child: isolate(childName) })}
          </p>
          {booking.parentNote && (
            <p className="text-sm leading-[22px] font-medium text-ink-muted">
              {fill(t.yourNote, { note: isolate(booking.parentNote) })}
            </p>
          )}
          {booking.acceptNote && (
            <p className="text-sm leading-[22px] font-medium text-ink">
              {fill(t.teacherNote, { note: isolate(booking.acceptNote) })}
            </p>
          )}
          {!bookAgain && booking.notInPlan && (
            <p className="text-sm leading-[22px] font-medium text-ink-muted">
              {fill(t.notInPlan, { days: nameList(locale, booking.notInPlan.map(dayName)) })}
            </p>
          )}
        </div>
      </div>
      <div
        className={`flex shrink-0 flex-col gap-2 ${bookAgain ? "items-center" : "lg:w-[194px]"}`}
      >
        {bookAgain ? (
          <>
            {/* Tag · Cancelled: the error tone, 4px by 8px, the circle-x glyph. */}
            <span className="inline-flex items-center gap-1 rounded-lg bg-danger-tint px-2 py-1 text-sm leading-5 font-medium text-danger">
              <CircleXIcon />
              {t.cancelledTag}
            </span>
            {bookAgain}
          </>
        ) : (
          <>
            {waiting ? (
              <div className="flex flex-col items-center gap-1 text-center">
                <span className="inline-flex items-center rounded-lg bg-surface-muted px-2 py-1 text-sm leading-5 font-bold text-ink-muted">
                  {t.waiting}
                </span>
                <p className="text-xs leading-4 font-medium text-ink-muted">{t.waitingHint}</p>
              </div>
            ) : (
              <Button
                disabled={!canJoin}
                loading={joining}
                onClick={() => onJoin(booking)}
                className="w-full"
              >
                {!joining && <VideoIcon />}
                {t.join}
              </Button>
            )}
            <div className="flex flex-col items-center text-center">
              <button
                type="button"
                disabled={!canCancel}
                aria-describedby={ruleId}
                onClick={() => onCancel(booking)}
                className={DANGER_GHOST}
              >
                {t.cancel}
              </button>
              <p id={ruleId} className="text-xs leading-4 font-medium text-ink-muted">
                {canCancel ? t.cancelOpen : t.cancelClosed}
              </p>
            </div>
          </>
        )}
      </div>
    </li>
  );
}

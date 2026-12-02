import { Button } from "@tibyan/ui";
import { type Locale } from "@/i18n/config";
import { type Dictionary } from "@/i18n/locale-data";
import { type Booking } from "./sessions-api";
import { dateTile, fill, formatTimeRange, initials, isolate, weekdayName } from "./session-format";
import { ClockIcon, UserIcon, VideoIcon } from "./session-icons";
import { type CalendarDay } from "./weekly-time";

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
  day: CalendarDay;
  teacherName: string;
  childName: string;
  onCancel: (booking: Booking) => void;
};

/**
 * A one-to-one session (PD/Session card, One-to-one, Join locked): the date tile, then the
 * session, its teacher, its hour and its child, then Join. 16px padding, radius/xl, border/subtle;
 * on phones Join goes under the rest, full width, 12px below.
 *
 * The API keeps no subject or title for a lesson, so the subject tag is left out and the title
 * says when the lesson repeats. Join stays locked: the video room (BE-09) is not part of this page
 * yet. Cancelling is not in the design; it is a ghost button under Join until the designer draws
 * it.
 */
export function SessionCard({
  t,
  locale,
  booking,
  day,
  teacherName,
  childName,
  onCancel,
}: SessionCardProps) {
  const title = fill(t.every, { weekday: weekdayName(locale, day) });
  return (
    <li className="flex flex-col gap-3 rounded-button border border-line bg-surface p-4 lg:flex-row lg:items-center lg:gap-4">
      <div className="flex min-w-0 flex-1 gap-4">
        <DateTile locale={locale} day={day} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="leading-[22px] font-bold text-ink">{title}</h3>
          <div className="flex flex-col">
            <div className="flex items-center gap-2 py-1">
              <TeacherInitials name={teacherName} size="small" />
              <bdi className="truncate text-sm leading-5 font-bold text-ink">{teacherName}</bdi>
            </div>
            <p className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
              <ClockIcon className="size-4 shrink-0" />
              {formatTimeRange(locale, booking.start, booking.end)}
            </p>
          </div>
          <p className="flex items-center gap-2 text-sm leading-[22px] font-medium text-ink-muted">
            <UserIcon className="size-4 shrink-0" />
            {fill(t.forChild, { child: isolate(childName) })}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-col gap-2 lg:w-[194px]">
        <Button aria-disabled="true" disabled className="w-full">
          <VideoIcon />
          {t.join}
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => onCancel(booking)}>
          {t.cancel}
        </Button>
      </div>
    </li>
  );
}

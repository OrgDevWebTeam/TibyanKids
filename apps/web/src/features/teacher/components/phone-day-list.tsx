import { useState } from "react";
import {
  CheckIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { fill, formatTime, shortDay } from "@/shared/utils/session-format";
import type { Weekday } from "@/shared/api/sessions-api";
import {
  type Cell,
  GRID_HOURS,
  GRID_WEEKDAYS,
  cellOf,
} from "@/features/teacher/utils/teacher-week";
import { type CalendarDay, dayAsDate } from "@/shared/utils/weekly-time";
import type { TeacherGroupSession } from "@/features/teacher/api/group-api";
import type { TeacherBooking } from "@/features/teacher/api/bookings-api";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type OpenLesson, BookedLabel } from "./availability-parts";

/**
 * Phone (under the tablet size): a day picker, then that day's hours as a list. Tapping an hour
 * turns it on or off; a booked hour opens its sheet, and so does a group session's.
 */
export function PhoneDayList({
  days,
  edited,
  booked,
  groups,
  links,
  startIndex,
  onToggle,
  onOpen,
  onOpenGroup,
}: {
  days: CalendarDay[];
  /** The day shown first: today. */
  startIndex: number;
  edited: ReadonlySet<Cell>;
  booked: ReadonlyMap<Cell, TeacherBooking>;
  /** The hours of the week shown with a group session. */
  groups: ReadonlyMap<Cell, TeacherGroupSession>;
  /** Saved Meet links by lesson id, including links saved on this page. */
  links: ReadonlyMap<string, string | null>;
  onToggle: (cell: Cell) => void;
  onOpen: (lesson: OpenLesson) => void;
  onOpenGroup: (session: TeacherGroupSession) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  const [index, setIndex] = useState(startIndex);
  const day = days[index];
  const weekday = GRID_WEEKDAYS[index] ?? 1;
  const date = (item: CalendarDay, options: Intl.DateTimeFormatOptions) =>
    formatDate(locale, dayAsDate(item), { timeZone: "UTC", ...options });
  // "Monday 7 Dec" ("الاثنين 7 ديسمبر"), as the design titles the day's list.
  const dayTitle = day
    ? [
        date(day, { weekday: "long" }),
        date(day, { day: "numeric" }),
        date(day, { month: "short" }),
      ].join(" ")
    : "";
  const hasHours = (dayWeekday: Weekday) =>
    GRID_HOURS.some((hour) => edited.has(cellOf(dayWeekday, hour)));

  return (
    <div className="flex flex-col gap-4 md:hidden">
      <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.phoneHelp}</p>
      <ul aria-label={t.daysLabel} className="flex justify-between gap-1">
        {days.map((item, position) => {
          const on = position === index;
          const itemWeekday = GRID_WEEKDAYS[position] ?? 1;
          return (
            <li key={itemWeekday}>
              <button
                type="button"
                aria-pressed={on}
                aria-label={shortDay(locale, item)}
                onClick={() => setIndex(position)}
                className={`flex h-16 w-11 flex-col items-center justify-center gap-0.5 rounded-2xl text-xs font-bold ${FOCUS_RING} ${
                  on ? "bg-primary text-on-primary" : "border border-line bg-surface text-ink"
                }`}
              >
                <span aria-hidden="true">{date(item, { weekday: "narrow" })}</span>
                <span aria-hidden="true" className="text-sm">
                  {date(item, { day: "numeric" })}
                </span>
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${
                    hasHours(itemWeekday) ? (on ? "bg-on-primary" : "bg-primary") : "bg-transparent"
                  }`}
                />
              </button>
            </li>
          );
        })}
      </ul>
      {day && (
        <>
          <h3 className="leading-6 font-bold text-ink">{dayTitle}</h3>
          <ul className="flex flex-col gap-2">
            {GRID_HOURS.map((hour) => {
              const cell = cellOf(weekday, hour);
              const group = groups.get(cell);
              const lesson = group ? undefined : booked.get(cell);
              const locked = Boolean(group ?? lesson);
              const link = lesson ? (links.get(lesson.id) ?? lesson.meetingUrl) : null;
              const state = group
                ? "group"
                : lesson
                  ? "booked"
                  : edited.has(cell)
                    ? "available"
                    : "off";
              const time = formatTime(locale, hour * 60);
              const words = {
                off: t.off,
                available: t.available,
                booked: t.booked,
                group: t.group.name,
              }[state];
              return (
                <li key={hour}>
                  <button
                    type="button"
                    aria-pressed={locked ? undefined : state === "available"}
                    aria-haspopup={locked ? "dialog" : undefined}
                    aria-label={fill(t.phoneHourName, { time, state: words })}
                    onClick={() => {
                      if (group) onOpenGroup(group);
                      else if (lesson) onOpen({ booking: lesson, day });
                      else onToggle(cell);
                    }}
                    className={`flex min-h-13 w-full items-center justify-between gap-3 rounded-control px-4 text-start ${FOCUS_RING} ${
                      state === "available"
                        ? "border-2 border-primary bg-secondary"
                        : state === "booked"
                          ? link
                            ? "border-2 border-primary bg-surface-muted"
                            : "bg-surface-muted"
                          : state === "group"
                            ? "bg-info-tint"
                            : "border border-line bg-surface"
                    }`}
                  >
                    <span className="leading-6 font-bold text-ink">{time}</span>
                    <span
                      className={`flex min-w-0 items-center gap-3 text-sm leading-[22px] ${
                        state === "available"
                          ? "font-bold text-on-secondary"
                          : state === "group"
                            ? "font-medium text-info"
                            : "font-medium text-ink-muted"
                      }`}
                    >
                      {locked ? (
                        <BookedLabel title={(group ?? lesson)?.title} />
                      ) : (
                        <span aria-hidden="true">{words}</span>
                      )}
                      {group && <UsersIcon className="size-5 shrink-0" />}
                      {state === "off" && <PlusIcon className="size-5 text-on-secondary" />}
                      {state === "available" && <CheckIcon className="size-5" />}
                      {state === "booked" &&
                        (link ? (
                          <PencilIcon className="size-5" />
                        ) : (
                          <LockIcon className="size-5" />
                        ))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

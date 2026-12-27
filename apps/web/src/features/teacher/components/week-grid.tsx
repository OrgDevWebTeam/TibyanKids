import type { Dispatch, SetStateAction, RefObject } from "react";
import {
  CheckIcon,
  ChevronForwardIcon,
  LockIcon,
  PencilIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { ChevronBackIcon, VideoIcon } from "@/shared/components/session-icons";
import { fill, formatTime, shortDay } from "@/shared/utils/session-format";
import { type CalendarDay, dayAsDate } from "@/shared/utils/weekly-time";
import type { TeacherBooking } from "@/features/teacher/api/bookings-api";
import { GROUP_LIMITS } from "@/features/teacher/api/group-api";
import {
  type Cell,
  GRID_HOURS,
  GRID_WEEKDAYS,
  cellOf,
} from "@/features/teacher/utils/teacher-week";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { BookedLabel, type OpenLesson } from "@/features/teacher/components/availability-parts";
import { type GridGroup, needsRecording } from "@/features/teacher/components/group-session-sheet";
import { lessonState } from "@/features/teacher/components/session-parts";

// The arrows go as far as a group session can be planned
const LAST_WEEK = Math.ceil(GROUP_LIMITS.daysAhead / 7);

// Availability grid cell: 44px, radius/md. Off: surface with a 1px border/default. Available:
// action/secondary with a 2px border/selected and a check. Booked: bg/sunken with a lock.
const CELL = `flex h-11 w-full items-center justify-center gap-1.5 rounded-control px-2 text-sm leading-[22px] select-none ${FOCUS_RING}`;

// The days stay in view over the 24 rows, under the top bar (72px)
const STICKY = "bg-surface lg:sticky lg:top-18 lg:z-10";

const ARROW = `grid size-10 place-items-center rounded-full ${FOCUS_RING}`;

const CELL_STYLE = {
  off: "border border-[var(--tibyan-border)] bg-surface hover:bg-surface-muted",
  available: "border-2 border-primary bg-secondary font-bold text-on-secondary",
  booked: "bg-surface-muted font-medium text-ink-muted",
  group: "bg-info-tint font-medium text-info",
};

type WeekHeaderProps = {
  week: number;
  setWeek: Dispatch<SetStateAction<number>>;
  weekLabel: string;
};

/** The week shown, and what the colours mean. */
export function WeekHeader({ week, setWeek, weekLabel }: WeekHeaderProps) {
  const { dict } = useI18n();
  const t = dict.teacher.availability;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-disabled={week === 0}
          aria-label={t.previousWeek}
          onClick={() => setWeek((current) => Math.max(0, current - 1))}
          className={`${ARROW} ${week === 0 ? "text-ink-muted" : "text-ink hover:bg-surface-muted"}`}
        >
          <ChevronBackIcon />
        </button>
        <p aria-live="polite" className="leading-6 font-bold text-ink">
          {weekLabel}
        </p>
        <button
          type="button"
          aria-disabled={week === LAST_WEEK}
          aria-label={t.nextWeek}
          onClick={() => setWeek((current) => Math.min(LAST_WEEK, current + 1))}
          className={`${ARROW} ${week === LAST_WEEK ? "text-ink-muted" : "text-ink hover:bg-surface-muted"}`}
        >
          <ChevronForwardIcon />
        </button>
      </div>
      <span className="flex-1" />
      <ul
        aria-label={t.legendLabel}
        className="flex flex-wrap items-center gap-4 text-sm leading-[22px] font-medium text-ink-muted"
      >
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-5 rounded-md border border-[var(--tibyan-border)] bg-surface"
          />
          {t.off}
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-5 rounded-md border-2 border-primary bg-secondary"
          />
          {t.available}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-5 rounded-md bg-surface-muted" />
          {t.booked}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-5 rounded-md bg-info-tint" />
          {t.group.name}
        </li>
      </ul>
    </div>
  );
}

type WeekGridProps = {
  days: CalendarDay[];
  dayMonth: (day: CalendarDay) => string;
  groupCells: Map<
    | `0:${number}`
    | `2:${number}`
    | `1:${number}`
    | `4:${number}`
    | `3:${number}`
    | `5:${number}`
    | `6:${number}`,
    GridGroup
  >;
  booked: Map<
    | `0:${number}`
    | `2:${number}`
    | `1:${number}`
    | `4:${number}`
    | `3:${number}`
    | `5:${number}`
    | `6:${number}`,
    TeacherBooking
  >;
  linkOf: (lesson: TeacherBooking) => string | null;
  edited: Set<
    | `0:${number}`
    | `2:${number}`
    | `1:${number}`
    | `4:${number}`
    | `3:${number}`
    | `5:${number}`
    | `6:${number}`
  >;
  opened: OpenLesson | undefined;
  toggle: (cell: Cell, day: CalendarDay) => void;
  painting: RefObject<"add" | "remove" | null>;
  paint: (cell: Cell, mode: "add" | "remove") => void;
};

/** The hours of the week, one button each. */
export function WeekGrid({
  days,
  dayMonth,
  groupCells,
  booked,
  linkOf,
  edited,
  opened,
  toggle,
  painting,
  paint,
}: WeekGridProps) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  return (
    <div className="hidden overflow-x-auto md:block lg:overflow-visible">
      {/* Tablet (Size Small): the week fits without scrolling and the cells show only their icon. */}
      <table className="w-full min-w-[760px] table-fixed border-separate border-spacing-2 lg:min-w-0">
        <thead>
          <tr>
            <th scope="col" className={`w-22 ${STICKY}`}>
              <span className="sr-only">{t.hour}</span>
            </th>
            {days.map((day, index) => {
              const weekday = GRID_WEEKDAYS[index] ?? 0;
              return (
                <th key={weekday} scope="col" className={`font-normal ${STICKY}`}>
                  <span className="block leading-6 font-bold text-ink">
                    {formatDate(locale, dayAsDate(day), { timeZone: "UTC", weekday: "short" })}
                  </span>
                  <span className="block text-sm leading-[22px] font-medium text-ink-muted">
                    {dayMonth(day)}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {GRID_HOURS.map((hour) => (
            <tr key={hour}>
              <th
                scope="row"
                className="text-start text-sm leading-[22px] font-medium whitespace-nowrap text-ink-muted"
              >
                {formatTime(locale, hour * 60)}
              </th>
              {days.map((day, index) => {
                const weekday = GRID_WEEKDAYS[index] ?? 0;
                const cell = cellOf(weekday, hour);
                const group = groupCells.get(cell);
                const groupOver = group && lessonState(group.startsAt, group.endsAt) === "ended";
                const lesson = group ? undefined : booked.get(cell);
                const locked = Boolean(group ?? lesson);
                const link = lesson ? linkOf(lesson) : null;
                const state = group
                  ? "group"
                  : lesson
                    ? "booked"
                    : edited.has(cell)
                      ? "available"
                      : "off";
                const name = fill(t.hourName, {
                  day: shortDay(locale, day),
                  time: formatTime(locale, hour * 60),
                });
                let label = name;
                if (group) {
                  label = fill(t.group.hourName, { hour: name, title: group.title });
                  if (groupOver && needsRecording(group)) {
                    label += `. ${dict.teacher.sessions.group.needsChip}`;
                  }
                } else if (lesson && link) {
                  label = fill(t.sheet.linkHourName, {
                    hour: name,
                    code: link.split("/").at(-1) ?? "",
                  });
                } else if (lesson) {
                  label = fill(t.bookedHourName, { hour: name });
                }
                const isOpen = Boolean(lesson && opened?.booking.id === lesson.id);
                return (
                  <td key={weekday}>
                    <button
                      type="button"
                      aria-pressed={locked ? undefined : state === "available"}
                      aria-haspopup={locked ? "dialog" : undefined}
                      aria-label={label}
                      onClick={() => toggle(cell, day)}
                      onPointerDown={(event) => {
                        if (locked || event.button !== 0) return;
                        painting.current = edited.has(cell) ? "remove" : "add";
                      }}
                      onPointerEnter={() => {
                        if (painting.current && !locked) paint(cell, painting.current);
                      }}
                      className={`${CELL} ${CELL_STYLE[state]} ${
                        link || group ? "justify-between" : ""
                      } ${isOpen ? "outline-2 -outline-offset-2 outline-primary" : ""}`}
                    >
                      {state === "available" && (
                        <>
                          <CheckIcon className="size-4 shrink-0" />
                          <span aria-hidden="true" className="lg:max-xl:hidden">
                            {t.available}
                          </span>
                        </>
                      )}
                      {group && (
                        <>
                          <span className="flex min-w-0 items-center gap-1.5">
                            <UsersIcon className="size-4 shrink-0" />
                            <span className="min-w-0 lg:max-xl:hidden">
                              <BookedLabel title={group.title} compact />
                            </span>
                          </span>
                          {groupOver ? (
                            <VideoIcon className="size-4 shrink-0" />
                          ) : (
                            <PencilIcon className="size-4 shrink-0" />
                          )}
                        </>
                      )}
                      {state === "booked" && !link && (
                        <>
                          <LockIcon className="size-4 shrink-0" />
                          <span className="min-w-0 lg:max-xl:hidden">
                            <BookedLabel title={lesson?.title} compact />
                          </span>
                        </>
                      )}
                      {state === "booked" && link && (
                        <>
                          <span className="flex min-w-0 items-center gap-1.5">
                            <VideoIcon className="size-4 shrink-0" />
                            <span className="min-w-0 lg:max-xl:hidden">
                              <BookedLabel title={lesson?.title} compact />
                            </span>
                          </span>
                          <PencilIcon className="size-4 shrink-0 text-on-secondary" />
                        </>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

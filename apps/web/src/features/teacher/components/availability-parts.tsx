import { Button, Dialog, TextField } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import {
  fill,
  formatTime,
  isolate,
  lessonHours,
  longDay,
  shortDay,
} from "@/shared/utils/session-format";
import { type Weekday } from "@/shared/api/sessions-api";
import {
  type Cell,
  GRID_HOURS,
  GRID_WEEKDAYS,
  cellOf,
} from "@/features/teacher/utils/teacher-week";
import { type CalendarDay, dayAsDate, toMinute } from "@/shared/utils/weekly-time";
import {
  FROM_HOURS,
  type UsualHours,
  keepOrder,
  meetText,
  toChoices,
  toMeetUrl,
} from "@/features/teacher/utils/usual-hours";
import { type TeacherGroupSession } from "@/features/teacher/api/group-api";
import { type TeacherBooking, saveMeetingLink } from "@/features/teacher/api/teacher-api";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { CancelButton } from "./cancel-button";

// Parts of Availability (Figma "Teacher Dashboard", sections 2 and 2b): the "Your usual hours"
// card, the booked session sheet with its Google Meet link, the cancel question, and the phone's
// day list that takes the grid's place under the tablet size.

const DASH = "–";
const DOT = "·";

const SELECT = `h-15 w-full rounded-control border-2 border-control bg-surface px-4 leading-6 font-medium text-ink hover:border-control-hover focus:border-primary ${FOCUS_RING}`;

/** A weekday's name, as the design's chips write it: "Mon" in English, "الاثنين" in Arabic. */
function chipName(locale: "en" | "ar", day: CalendarDay) {
  const weekday = locale === "ar" ? "long" : "short";
  return formatDate(locale, dayAsDate(day), { timeZone: "UTC", weekday });
}

/**
 * Card · Your usual hours. Open: From, To, the days and Apply to selected days, which sets those
 * days' hours in the grid. Folded (after saving): the hours and days, with Edit hours.
 */
export function UsualHoursCard({
  open,
  usual,
  start,
  days,
  zone,
  onEdit,
  onApply,
}: {
  open: boolean;
  /** What the saved hours show; null before any are saved. */
  usual: UsualHours | null;
  /** The open card's first choice. */
  start: UsualHours;
  /** This week's days, Monday first, for the chips' names. */
  days: CalendarDay[];
  /** "Amman time (GMT+3)" ("عمّان (GMT+3)"). */
  zone: string;
  onEdit: () => void;
  onApply: (usual: UsualHours) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability.usual;
  const id = useId();
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  const [chosen, setChosen] = useState<Weekday[]>(start.days);
  // What the days were before "Same hours every day", to give them back when it is unticked.
  const [before, setBefore] = useState<Weekday[]>(start.days);
  const everyDay = chosen.length === GRID_WEEKDAYS.length;
  const nameOf = (weekday: Weekday) => {
    const day = days[GRID_WEEKDAYS.indexOf(weekday)];
    return day ? chipName(locale, day) : "";
  };
  const hoursText = (range: UsualHours) =>
    `${formatTime(locale, range.from)} – ${formatTime(locale, range.to)}`;

  if (!open && usual) {
    return (
      <section
        aria-labelledby={`${id}-title`}
        className="flex flex-wrap items-start gap-4 rounded-card bg-background p-4 md:p-6"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={`${id}-title`} className="leading-6 font-bold text-ink">
            {t.title}
          </h2>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(t.note, { zone })}
          </p>
          <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
            <div className="flex flex-col gap-1">
              <dt className="text-sm leading-[22px] font-bold text-ink">{t.hours}</dt>
              <dd className="leading-6 font-bold text-ink">{hoursText(usual)}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm leading-[22px] font-bold text-ink">{t.days}</dt>
              <dd className="leading-6 font-bold text-ink">
                {usual.days.map(nameOf).join(locale === "ar" ? "، " : ", ")}
              </dd>
            </div>
          </dl>
        </div>
        <Button variant="secondary" onClick={onEdit}>
          {t.edit}
        </Button>
      </section>
    );
  }

  function toggleDay(weekday: Weekday) {
    setChosen((current) =>
      current.includes(weekday)
        ? current.filter((day) => day !== weekday)
        : GRID_WEEKDAYS.filter((day) => day === weekday || current.includes(day)),
    );
  }

  function toggleEveryDay(checked: boolean) {
    if (checked) {
      setBefore(chosen);
      setChosen([...GRID_WEEKDAYS]);
    } else {
      setChosen(before.length < GRID_WEEKDAYS.length ? before : start.days);
    }
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-card bg-background p-4 md:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="leading-6 font-bold text-ink">
          {t.title}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted">
          {fill(t.help, { zone })}
        </p>
      </div>
      <div className="flex items-end gap-3">
        <div className="flex w-full max-w-[218px] flex-col gap-2">
          <label htmlFor={`${id}-from`} className="leading-6 font-bold text-ink">
            {t.from}
          </label>
          <select
            id={`${id}-from`}
            value={from}
            onChange={(event) => {
              const next = Number(event.target.value);
              setFrom(next);
              setTo((current) => keepOrder(next, current));
            }}
            className={SELECT}
          >
            {FROM_HOURS.map((minute) => (
              <option key={minute} value={minute}>
                {formatTime(locale, minute)}
              </option>
            ))}
          </select>
        </div>
        <span aria-hidden="true" className="pb-3 text-ink-muted">
          {DASH}
        </span>
        <div className="flex w-full max-w-[218px] flex-col gap-2">
          <label htmlFor={`${id}-to`} className="leading-6 font-bold text-ink">
            {t.to}
          </label>
          <select
            id={`${id}-to`}
            value={to}
            onChange={(event) => setTo(Number(event.target.value))}
            className={SELECT}
          >
            {toChoices(from).map((minute) => (
              <option key={minute} value={minute}>
                {formatTime(locale, minute)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm leading-[22px] font-bold text-ink">{t.applyTo}</legend>
        <div className="flex flex-wrap gap-2">
          {GRID_WEEKDAYS.map((weekday) => {
            const on = chosen.includes(weekday);
            return (
              <button
                key={weekday}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDay(weekday)}
                className={`grid h-14 min-w-14 place-items-center rounded-full px-4 leading-6 font-bold ${FOCUS_RING} ${
                  on
                    ? "border-2 border-primary bg-secondary text-on-secondary"
                    : "border border-control bg-surface text-ink"
                }`}
              >
                {nameOf(weekday)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <label className="flex flex-1 cursor-pointer items-center gap-3 leading-6 font-bold text-ink">
          <input
            type="checkbox"
            checked={everyDay}
            onChange={(event) => toggleEveryDay(event.target.checked)}
            className="size-6 shrink-0 accent-[var(--tibyan-primary)]"
          />
          {t.sameEveryDay}
        </label>
        <Button
          variant="secondary"
          disabled={chosen.length === 0}
          onClick={() => onApply({ from, to, days: chosen })}
        >
          {t.apply}
        </Button>
      </div>
    </section>
  );
}

/** What a booked hour opens: its lesson and the day it falls on in the week shown. */
export type OpenLesson = { booking: TeacherBooking; day: CalendarDay };

/**
 * Sheet · Booked session: a side sheet from the tablet size, a bottom sheet on phones. Built on the
 * native <dialog>, as the design system's Dialog, so focus, Escape and the inert page come free.
 */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className={[
        "fixed start-0 end-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto",
        "rounded-t-[28px] border-0 bg-surface p-0 text-ink",
        "md:start-auto md:top-0 md:h-dvh md:max-h-none md:w-[440px] md:rounded-none",
        "shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent)]",
        "backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]",
      ].join(" ")}
    >
      <div className="flex flex-col gap-6 p-6">
        <span
          aria-hidden="true"
          className="-mt-3 h-1 w-12 self-center rounded-full bg-[var(--tibyan-border)] md:hidden"
        />
        <div className="flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-2xl leading-8 font-bold">
            {title}
          </h2>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={() => ref.current?.close()}
            className={`-me-2 grid size-11 shrink-0 place-items-center rounded-control text-on-secondary hover:bg-background ${FOCUS_RING}`}
          >
            <CloseIcon className="size-6" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function SheetFact({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-sm leading-[22px] font-medium text-ink-muted">{label}</span>
        <span className="leading-6 font-bold text-ink">{value}</span>
      </div>
    </div>
  );
}

/**
 * The booked session sheet: who booked, when, the Google Meet link (Save link, or Save changes once
 * there is one) and Cancel session. A link must be a Google Meet one; the API also refuses a link
 * another lesson uses.
 */
export function BookedSessionSheet({
  lesson,
  zone,
  onClose,
  onSaved,
  onCancel,
}: {
  lesson?: OpenLesson;
  /** "Amman (GMT+3)", after the hour on the side sheet. */
  zone: string;
  onClose: () => void;
  onSaved: (booking: TeacherBooking, meetingUrl: string) => void;
  onCancel: (lesson: OpenLesson) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  const id = useId();
  const saved = lesson?.booking.meetingUrl ?? null;
  const [text, setText] = useState(saved ? meetText(saved) : "");
  const [problem, setProblem] = useState<"notMeet" | "taken" | "failed">();
  const [busy, setBusy] = useState(false);
  const child = isolate(lesson?.booking.child?.name ?? "");
  const initial = (lesson?.booking.child?.name ?? "").trim().charAt(0).toUpperCase();

  async function save() {
    const session = getSession();
    if (!lesson || session.status !== "signed-in" || busy) return;
    const url = toMeetUrl(text);
    if (!url) {
      setProblem("notMeet");
      document.getElementById(`${id}-link`)?.focus();
      return;
    }
    setBusy(true);
    setProblem(undefined);
    const result = await saveMeetingLink(session.token, lesson.booking.id, url);
    setBusy(false);
    if (result.status === "saved") onSaved(lesson.booking, result.meetingUrl ?? url);
    else setProblem(result.status);
  }

  const zoneAfter = [" ", DOT, " ", zone].join("");
  let day = "";
  let shortDate = "";
  let hours = "";
  if (lesson) {
    day = longDay(locale, lesson.day);
    // The phone's sheet writes the day short: "Mon 7 Dec 2026".
    const year = formatDate(locale, dayAsDate(lesson.day), { timeZone: "UTC", year: "numeric" });
    shortDate = [shortDay(locale, lesson.day), year].join(" ");
    hours = lessonHours(locale, lesson.booking.start, lesson.booking.end);
  }

  return (
    <Sheet open={Boolean(lesson)} onClose={onClose} title={t.sheet.title} closeLabel={t.close}>
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-xl font-bold text-on-secondary"
        >
          {initial}
        </span>
        <div className="flex min-w-0 flex-col">
          <p className="text-2xl leading-8 font-bold text-ink">
            <bdi>{lesson?.booking.child?.name}</bdi>
          </p>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(t.sheet.bookedBy, { child })}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-1">
        <SheetFact
          icon={<CalendarIcon className="size-5" />}
          label={t.sheet.date}
          value={
            <>
              <span className="md:hidden">{shortDate}</span>
              <span className="hidden md:inline">{day}</span>
            </>
          }
        />
        <SheetFact
          icon={<ClockIcon className="size-5" />}
          label={t.sheet.hour}
          value={
            <>
              {hours}
              <span className="hidden md:inline">{zoneAfter}</span>
            </>
          }
        />
      </div>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        className="flex flex-col gap-4"
      >
        <TextField
          id={`${id}-link`}
          label={t.sheet.link}
          dir="ltr"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={t.sheet.placeholder}
          hint={t.sheet.example}
          error={problem ? t.sheet[problem] : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(undefined);
          }}
        />
        <Button type="submit" fullWidth loading={busy}>
          {saved ? t.sheet.saveChanges : t.sheet.saveLink}
        </Button>
      </form>
      <div className="border-t border-line pt-4">
        <CancelButton
          startsAt={lesson?.booking.nextLesson?.startsAt}
          label={t.sheet.cancel}
          onClick={() => lesson && onCancel(lesson)}
        />
      </div>
    </Sheet>
  );
}

/** Why a lesson was not cancelled: in its last 15 minutes, or anything else. */
export type CancelFailure = "too-late" | "failed";

/** Modal · Cancel session: the teacher cancels from the sheet; the API tells the parent. */
export function CancelSessionDialog({
  lesson,
  busy,
  failed,
  onKeep,
  onCancel,
}: {
  lesson?: OpenLesson;
  busy: boolean;
  failed?: CancelFailure;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  let body = "";
  if (lesson) {
    body = fill(t.sheet.confirmBody, {
      child: isolate(lesson.booking.child?.name ?? ""),
      day: shortDay(locale, lesson.day),
      time: formatTime(locale, toMinute(lesson.booking.start)),
    });
  }
  return (
    <Dialog
      open={Boolean(lesson)}
      onClose={busy ? () => undefined : onKeep}
      title={t.sheet.confirmTitle}
      closeLabel={t.close}
      actions={
        <>
          <Button
            variant="ghost"
            onClick={onCancel}
            disabled={busy}
            aria-busy={busy || undefined}
            // The design's Cancel session is red, not the ghost button's purple.
            className="text-danger!"
          >
            {t.sheet.cancel}
          </Button>
          <Button onClick={onKeep} disabled={busy}>
            {t.sheet.keep}
          </Button>
        </>
      }
    >
      <p>{body}</p>
      {failed && (
        <p role="alert" className="mt-4 font-medium text-danger">
          {failed === "too-late" ? dict.sessions.cancelClosed : t.cancelFailed}
        </p>
      )}
    </Dialog>
  );
}

/** A booked hour's words: only the session's title, or "Booked" until the teacher gives one. */
export function BookedLabel({ title, compact }: { title?: string | null; compact?: boolean }) {
  const { dict } = useI18n();
  const t = dict.teacher.availability;
  return (
    <bdi
      aria-hidden="true"
      className={`block min-w-0 truncate ${compact ? "text-xs font-bold" : "text-sm font-bold"}`}
    >
      {title?.trim() || t.booked}
    </bdi>
  );
}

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

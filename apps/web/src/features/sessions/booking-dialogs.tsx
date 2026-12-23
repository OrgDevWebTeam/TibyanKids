import { PlanLimit, isPlanLimit } from "@/components/plan-limit";
import { AlertBanner, Button, CloseIcon } from "@tibyan/ui";
import { type ReactNode, useId, useState } from "react";
import { type Locale } from "@/i18n/config";
import { useI18n, type Dictionary } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { type Subject } from "@/lib/api/teacher-profile";
import { ChoiceChip } from "./choice-chip";
import { type FamilyTeacher, forChild } from "./family-sessions";
import { DayButton } from "./month-days";
import { SessionDialog } from "./session-dialog";
import {
  fill,
  formatTime,
  isolate,
  monthTitle,
  pickedDay,
  shortDay,
  zoneLabel,
} from "./session-format";
import { ChevronBackIcon } from "./session-icons";
import { type Booking, type NewBooking, PARENT_NOTE_MAX_LENGTH } from "./sessions-api";
import {
  addDays,
  BOOK_AHEAD_DAYS,
  type CalendarDay,
  daysBetween,
  firstOfMonth,
  type FreeTime,
  freeTimesOn,
  isoDay,
  monthWeeks,
  nextMonth,
  sameDay,
  soonestFree,
  timeOn,
  toClock,
  toMinute,
  zonedNow,
} from "./weekly-time";

/** A child the session can be for. */
export type BookableChild = { id: string; name: string };

export type BookFn = (childId: string, slot: NewBooking) => Promise<ApiResult<Booking>>;

type T = Dictionary["sessions"];

/** What a failed booking tells the parent: a taken time (409) or anything else. */
function bookingError(t: T, result: ApiResult<Booking>): ReactNode {
  if (result.ok) return undefined;
  if (isPlanLimit(result.error)) return <PlanLimit of="oneToOne" />;
  return result.error.kind === "conflict" ? t.confirm.taken : t.confirm.failed;
}

const slotFor = (
  teacher: FamilyTeacher,
  { slot, at }: FreeTime,
  subject: Subject | null,
  parentNote: string,
): NewBooking => ({
  teacherId: teacher.id,
  weekday: slot.weekday,
  start: slot.start,
  timeZone: teacher.timeZone,
  // The date picked: the weekly lessons start then, in the teacher's time zone as the API counts
  startsOn: isoDay(zonedNow(new Date(at), teacher.timeZone).today),
  subject,
  // The teacher sets the title when accepting
  topic: null,
  parentNote,
});

/** A row of the booking summary: a 96px Body Small label, then the value in Label Small. */
export function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-18 shrink-0 text-sm leading-[22px] font-medium text-ink-muted sm:w-24">
        {label}
      </dt>
      <dd className="min-w-0 flex-1 py-px text-sm leading-5 font-bold text-ink">{children}</dd>
    </div>
  );
}

type PickProps = {
  teacher?: FamilyTeacher;
  /**
   * "free" (Book): only the teacher's free times, as chips. "any" (Pick another time): the parent
   * types the time they want, any day; the teacher accepts or declines it.
   */
  mode: "free" | "any";
  /** The time chosen first (Book: the soonest, or the filter's); else the teacher's soonest. */
  initial?: FreeTime;
  kids: BookableChild[];
  /** The child chosen first: the one chosen in the sidebar, when the teacher teaches them. */
  firstChildId?: string;
  /** The subject chosen first: the filter's. With a teacher of both, the parent has to choose. */
  subject: Subject | null;
  minutes: number;
  onBook: BookFn;
  onClose: (booked: boolean) => void;
};

/**
 * The booking pop-up (760px): the calendar beside the time and the child. From Book, the teacher's
 * free times; from Pick another time, a time the parent types.
 */
export function PickTimeDialog(props: PickProps) {
  const titleId = useId();
  const { teacher } = props;
  return (
    <SessionDialog
      open={Boolean(teacher)}
      onClose={() => props.onClose(false)}
      labelledBy={titleId}
      width="lg:w-[760px] sm:w-[560px]"
    >
      {teacher && <PickTime key={teacher.id} {...props} teacher={teacher} titleId={titleId} />}
    </SessionDialog>
  );
}

function PickTime({
  teacher: anyChild,
  mode,
  initial,
  kids,
  firstChildId,
  subject,
  minutes,
  onBook,
  onClose,
  titleId,
}: PickProps & { teacher: FamilyTeacher; titleId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const tp = t.pick;
  const radioName = useId();
  const [childId, setChildId] = useState(
    kids.find((kid) => kid.id === firstChildId)?.id ?? kids[0]?.id,
  );
  // The free times are the chosen child's: another child's lessons may take some of them.
  const teacher = forChild(anyChild, childId);
  const [now] = useState(() => new Date());
  const { today } = zonedNow(now, teacher.familyTimeZone);
  const [soonest] = useState(() => initial ?? soonestFree(teacher, now));
  const [day, setDay] = useState<CalendarDay>(soonest?.day ?? today);
  const [month, setMonth] = useState<CalendarDay>(firstOfMonth(soonest?.day ?? today));
  const [start, setStart] = useState<number | undefined>(soonest?.start);
  // Pick another time: what the parent typed, "HH:MM" in the family's time zone
  const [typed, setTyped] = useState(soonest ? toClock(soonest.start) : "");
  const [chosenSubject, setChosenSubject] = useState(subject);
  const [subjectMissing, setSubjectMissing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>();
  const givesBoth = anyChild.subjects.length > 1;

  // The teacher's free times that day, and the ones already taken (a lesson or a group session)
  const times = freeTimesOn(teacher, day, now);
  const busyTimes = freeTimesOn({ ...teacher, freeSlots: teacher.busySlots }, day, now);
  const dayTimes = [
    ...times.map((time) => ({ time, busy: false })),
    ...busyTimes.map((time) => ({ time, busy: true })),
  ].sort((a, b) => a.time.at - b.time.at);

  // Pick another time: the typed time, on 5 minutes, still to come, and not in an hour the teacher
  // is busy (a lesson takes the whole hour from its start)
  const typedMinute = /^\d{2}:\d{2}$/.test(typed) ? toMinute(typed) : undefined;
  const offStep = typedMinute !== undefined && typedMinute % 5 !== 0;
  const asked =
    typedMinute === undefined || offStep ? undefined : timeOn(teacher, day, typedMinute, now);
  const passed = typedMinute !== undefined && !offStep && !asked;
  const HOUR_MS = 60 * 60_000;
  const clash = asked && busyTimes.some((time) => Math.abs(time.at - asked.at) < HOUR_MS);
  const inHours = asked && times.some((time) => time.at === asked.at);

  const chosen =
    mode === "free" ? times.find((time) => time.start === start) : clash ? undefined : asked;
  const child = kids.find((kid) => kid.id === childId);
  const teacherName = teacher.name ?? t.teacherFallback;

  function chooseDay(next: CalendarDay) {
    setDay(next);
    setStart(freeTimesOn(teacher, next, now)[0]?.start);
    setError(undefined);
  }

  // Book: a day with a free time. Pick another time: any day still to come, up to 90 days ahead.
  const canPick = (cell: CalendarDay) =>
    mode === "free"
      ? freeTimesOn(teacher, cell, now).length > 0
      : daysBetween(today, cell) >= 0 && daysBetween(today, cell) <= BOOK_AHEAD_DAYS;

  async function book() {
    if (!chosen || !child) return;
    if (givesBoth && !chosenSubject) {
      setSubjectMissing(true);
      return;
    }
    setBusy(true);
    setError(undefined);
    const result = await onBook(child.id, slotFor(teacher, chosen, chosenSubject, note));
    setBusy(false);
    if (result.ok) onClose(true);
    else setError(bookingError(t, result));
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={titleId} className="text-lg leading-6 font-bold text-ink">
            {tp.title}
          </h2>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(tp.subtitle, { teacher: isolate(teacherName), minutes: String(minutes) })}
          </p>
        </div>
        <button
          type="button"
          aria-label={tp.close}
          onClick={() => onClose(false)}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-muted text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <CloseIcon className="size-5" />
        </button>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        <Calendar
          t={t}
          locale={locale}
          today={today}
          month={month}
          day={day}
          start={chosen?.start}
          minutes={minutes}
          canPick={canPick}
          onMonth={setMonth}
          onDay={chooseDay}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {mode === "free" ? (
            <fieldset className="flex flex-col gap-4">
              <legend className="mb-4 leading-6 font-bold text-ink">
                {fill(tp.freeTimes, { day: shortDay(locale, day) })}
              </legend>
              {dayTimes.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {dayTimes.map(({ time, busy }) => (
                    <ChoiceChip
                      key={time.at}
                      name={`${radioName}-time`}
                      label={
                        busy
                          ? fill(tp.busyTime, { time: formatTime(locale, time.start) })
                          : formatTime(locale, time.start)
                      }
                      checked={!busy && time === chosen}
                      disabled={busy}
                      tick={false}
                      onChange={() => setStart(time.start)}
                    />
                  ))}
                </div>
              )}
              {times.length === 0 && (
                <p className="text-sm leading-[22px] font-medium text-ink-muted">{tp.noTimes}</p>
              )}
            </fieldset>
          ) : (
            <div className="flex flex-col gap-2">
              <label htmlFor={`${radioName}-typed`} className="leading-6 font-bold text-ink">
                {fill(tp.timeLabel, { day: shortDay(locale, day) })}
              </label>
              <input
                id={`${radioName}-typed`}
                type="time"
                step={300}
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                  setError(undefined);
                }}
                className="w-40 rounded-control border-2 border-control bg-surface px-4 py-2 leading-6 font-bold text-ink hover:border-control-hover focus:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
              />
              <p className="text-sm leading-[22px] font-medium text-ink-muted">
                {fill(tp.timeHint, { teacher: isolate(teacherName) })}
              </p>
              {times.length > 0 && (
                <p className="text-sm leading-[22px] font-medium text-ink-muted">
                  {fill(tp.usualHours, {
                    teacher: isolate(teacherName),
                    times: times.map((time) => formatTime(locale, time.start)).join(", "),
                  })}
                </p>
              )}
              {busyTimes.length > 0 && (
                <p className="text-sm leading-[22px] font-medium text-ink-muted">
                  {fill(tp.busyHours, {
                    teacher: isolate(teacherName),
                    times: busyTimes.map((time) => formatTime(locale, time.start)).join(", "),
                  })}
                </p>
              )}
              {offStep && <AlertBanner tone="danger">{tp.timeStep}</AlertBanner>}
              {passed && <AlertBanner tone="danger">{tp.timePassed}</AlertBanner>}
              {clash && (
                <AlertBanner tone="danger">
                  {fill(tp.timeBusy, { teacher: isolate(teacherName) })}
                </AlertBanner>
              )}
              {chosen && !inHours && (
                <AlertBanner tone="info">
                  {fill(tp.outsideHours, { teacher: isolate(teacherName) })}
                </AlertBanner>
              )}
            </div>
          )}
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(tp.timeZone, { zone: zoneLabel(locale, teacher.familyTimeZone, now) })}
          </p>
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-4 leading-6 font-bold text-ink">{tp.sessionFor}</legend>
            <div className="flex flex-wrap gap-2">
              {kids.map((kid) => (
                <ChoiceChip
                  key={kid.id}
                  name={`${radioName}-child`}
                  label={kid.name}
                  checked={kid.id === childId}
                  tick={false}
                  onChange={() => setChildId(kid.id)}
                />
              ))}
            </div>
          </fieldset>
          {givesBoth && (
            <fieldset
              className="flex flex-col gap-2"
              aria-describedby={subjectMissing ? `${radioName}-subject-error` : undefined}
            >
              <legend className="mb-4 leading-6 font-bold text-ink">{tp.subject}</legend>
              <div className="flex flex-wrap gap-2">
                {anyChild.subjects.map((item) => (
                  <ChoiceChip
                    key={item}
                    name={`${radioName}-subject`}
                    label={t.subjects[item]}
                    checked={item === chosenSubject}
                    tick={false}
                    onChange={() => {
                      setChosenSubject(item);
                      setSubjectMissing(false);
                    }}
                  />
                ))}
              </div>
              {subjectMissing && (
                <p
                  id={`${radioName}-subject-error`}
                  role="alert"
                  className="text-sm leading-[22px] font-medium text-danger"
                >
                  {tp.subjectMissing}
                </p>
              )}
            </fieldset>
          )}
          <div className="flex flex-col gap-2">
            <label htmlFor={`${radioName}-note`} className="leading-6 font-bold text-ink">
              {tp.note}{" "}
              <span className="text-sm font-medium text-ink-muted">{t.confirm.optional}</span>
            </label>
            <textarea
              id={`${radioName}-note`}
              rows={3}
              dir="auto"
              maxLength={PARENT_NOTE_MAX_LENGTH}
              placeholder={tp.notePlaceholder}
              aria-describedby={`${radioName}-note-hint`}
              disabled={busy}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="field-sizing-content min-h-24 resize-none rounded-control border-2 border-control bg-surface p-4 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover focus:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
            <p
              id={`${radioName}-note-hint`}
              className="text-sm leading-[22px] font-medium text-ink-muted"
            >
              {fill(tp.noteHint, { teacher: isolate(teacherName) })}
            </p>
          </div>
        </div>
      </div>

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {/* Cancel, then Book at the end; on phones Book on top, both the full width. */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={() => onClose(false)} disabled={busy}>
          {tp.cancel}
        </Button>
        <Button loading={busy} disabled={!chosen || !child} onClick={() => void book()}>
          {busy ? t.confirm.booking : t.confirm.book}
        </Button>
      </div>
    </div>
  );
}

type CalendarProps = {
  t: T;
  locale: Locale;
  today: CalendarDay;
  month: CalendarDay;
  day: CalendarDay;
  start?: number;
  minutes: number;
  /** Whether the day can be chosen. */
  canPick: (day: CalendarDay) => boolean;
  onMonth: (month: CalendarDay) => void;
  onDay: (day: CalendarDay) => void;
};

/**
 * PD/Date range picker (Range: Day): 336px, radius 24px, 20px padding, 16px gap. The month with
 * its arrows (36px, the bubble tint), the chosen date and time, the month's days (40px circles:
 * today ringed, the chosen day filled) and the chosen session. Book: only days with a free time.
 * Pick another time: any day still to come, up to 90 days ahead.
 */
function Calendar({
  t,
  locale,
  today,
  month,
  day,
  start,
  minutes,
  canPick,
  onMonth,
  onDay,
}: CalendarProps) {
  const tp = t.pick;
  const atFirstMonth = daysBetween(firstOfMonth(today), month) <= 0;
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    addDays({ year: 2026, month: 11, day: 2 }, index),
  );
  const narrow = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "narrow" });
  const long = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });
  const arrow =
    "grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

  return (
    <div className="flex w-full shrink-0 flex-col gap-4 rounded-3xl border border-line bg-surface p-5 lg:w-[336px]">
      <div className="flex items-center">
        <button
          type="button"
          aria-label={tp.previousMonth}
          disabled={atFirstMonth}
          onClick={() => onMonth(nextMonth(month, -1))}
          className={arrow}
        >
          <ChevronBackIcon className="size-5" />
        </button>
        <p aria-live="polite" className="flex-1 text-center leading-[22px] font-bold text-ink">
          {monthTitle(locale, month)}
        </p>
        <button
          type="button"
          aria-label={tp.nextMonth}
          onClick={() => onMonth(nextMonth(month, 1))}
          className={arrow}
        >
          <ChevronBackIcon className="size-5 -scale-x-100 rtl:scale-x-100" />
        </button>
      </div>

      <div className="flex gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-control border border-primary bg-primary/12 px-3 py-2">
          <span className="text-caption font-medium text-ink-muted">{tp.date}</span>
          <span className="leading-6 font-bold text-ink">{pickedDay(locale, day)}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-control border border-primary bg-primary/12 px-3 py-2">
          <span className="text-caption font-medium text-ink-muted">{tp.time}</span>
          <span className="leading-6 font-bold text-ink">
            {start === undefined ? "—" : formatTime(locale, start)}
          </span>
        </div>
      </div>

      <table className="w-full border-separate border-spacing-y-1">
        <thead>
          <tr>
            {weekdays.map((weekday) => (
              <th key={weekday.day} scope="col" className="p-0">
                <abbr
                  title={long.format(
                    new Date(Date.UTC(weekday.year, weekday.month - 1, weekday.day, 12)),
                  )}
                  className="text-caption font-medium text-ink-muted no-underline"
                >
                  {narrow.format(
                    new Date(Date.UTC(weekday.year, weekday.month - 1, weekday.day, 12)),
                  )}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month).map((week, index) => (
            <tr key={index}>
              {week.map((cell, place) => (
                <td key={place} className="p-0 text-center">
                  {cell && (
                    <DayButton
                      locale={locale}
                      cell={cell}
                      today={sameDay(cell, today)}
                      chosen={sameDay(cell, day)}
                      free={canPick(cell)}
                      onDay={onDay}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="text-sm leading-[22px] font-medium text-ink">
        {start === undefined
          ? tp.noTimes
          : fill(tp.chosen, {
              minutes: String(minutes),
              day: shortDay(locale, day),
              time: formatTime(locale, start),
            })}
      </p>
    </div>
  );
}

import { AlertBanner, Button, CloseIcon, TextField } from "@tibyan/ui";
import { type ReactNode, useId, useState } from "react";
import { type Locale } from "@/i18n/config";
import { useI18n, type Dictionary } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { type FamilyTeacher } from "./family-sessions";
import { SessionDialog } from "./session-dialog";
import {
  fill,
  formatTime,
  formatTimeRange,
  isolate,
  monthTitle,
  pickedDay,
  shortDay,
  weekdayName,
  zoneLabel,
} from "./session-format";
import { CheckSmallIcon, ChevronBackIcon, InfoIcon } from "./session-icons";
import { type Booking, type NewBooking, TOPIC_MAX_LENGTH } from "./sessions-api";
import {
  addDays,
  type CalendarDay,
  type DaySlot,
  daysBetween,
  freeTimesOn,
  sameDay,
  soonestFree,
  toClock,
  weekdayOf,
  type ZonedNow,
  zonedNow,
} from "./weekly-time";

/** A child the session can be for. */
export type BookableChild = { id: string; name: string };

export type BookFn = (childId: string, slot: NewBooking) => Promise<ApiResult<Booking>>;

type T = Dictionary["sessions"];

/** What a failed booking tells the parent: a taken time (409) or anything else. */
function bookingError(t: T, result: ApiResult<Booking>): string | undefined {
  if (result.ok) return undefined;
  return result.error.kind === "conflict" ? t.confirm.taken : t.confirm.failed;
}

const slotFor = (teacherId: string, slot: DaySlot, topic: string | null): NewBooking => ({
  teacherId,
  weekday: slot.weekday,
  start: toClock(slot.start),
  topic,
});

/** "Thu 3 Dec · 5:00–5:30 PM, then every Thursday" */
function whenText(t: T, locale: Locale, slot: DaySlot, minutes: number): string {
  return fill(t.confirm.whenWeekly, {
    day: shortDay(locale, slot.day),
    time: formatTimeRange(locale, toClock(slot.start), toClock(slot.start + minutes)),
    weekday: weekdayName(locale, slot.day),
  });
}

/** A row of the booking summary: a 96px Body Small label, then the value in Label Small. */
function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-sm leading-[22px] font-medium text-ink-muted">{label}</dt>
      <dd className="min-w-0 flex-1 py-px text-sm leading-5 font-bold text-ink">{children}</dd>
    </div>
  );
}

type ConfirmProps = {
  teacher?: FamilyTeacher;
  slot?: DaySlot;
  child?: BookableChild;
  minutes: number;
  onBook: BookFn;
  /** `booked` is true once the API has booked it. */
  onClose: (booked: boolean) => void;
};

/**
 * Confirm your booking (560px pop-up, Figma "Parent Dashboard", 14 · Sessions: Confirm booking ·
 * Teacher chooses title, and Title written): the summary on bg/sunken (radius/lg, 16px padding, 12px
 * between rows), the Session title field (Optional) with "Let the teacher choose the title" under
 * it, the joining note, then Book and Back. While the box is ticked the field is off and Title says
 * "Teacher will choose"; untick it to write the title, which Title shows as it is typed. An empty
 * title leaves it to the teacher too. The API keeps no subject for a lesson, so the Subject row
 * ("Quran · one-to-one") is left out; and it books the same time every week, so When says so.
 */
export function ConfirmBookingDialog({
  teacher,
  slot,
  child,
  minutes,
  onBook,
  onClose,
}: ConfirmProps) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const titleId = useId();
  const topicId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // The teacher chooses until the parent unticks the box and writes a title.
  const [teacherChooses, setTeacherChooses] = useState(true);
  const [topic, setTopic] = useState("");
  const written = teacherChooses ? "" : topic.trim();
  const open = Boolean(teacher && slot && child);

  async function book() {
    if (!teacher || !slot || !child) return;
    setBusy(true);
    setError(undefined);
    const result = await onBook(child.id, slotFor(teacher.id, slot, written || null));
    setBusy(false);
    if (result.ok) onClose(true);
    else setError(bookingError(t, result));
  }

  function close() {
    setError(undefined);
    setTeacherChooses(true);
    setTopic("");
    onClose(false);
  }

  return (
    <SessionDialog open={open} onClose={close} labelledBy={titleId} width="sm:w-[560px]">
      {teacher && slot && child && (
        <div className="flex flex-col gap-5 p-6">
          <h2 id={titleId} className="text-lg leading-6 font-bold text-ink">
            {t.confirm.title}
          </h2>
          <dl className="flex flex-col gap-3 rounded-2xl bg-surface-muted p-4">
            <SummaryRow label={t.confirm.teacher}>
              <bdi>{teacher.name ?? t.teacherFallback}</bdi>
            </SummaryRow>
            <SummaryRow label={t.confirm.titleRow}>
              {written ? <bdi>{written}</bdi> : t.teacherChooses}
            </SummaryRow>
            <SummaryRow label={t.confirm.for}>
              <bdi>{child.name}</bdi>
            </SummaryRow>
            <SummaryRow label={t.confirm.when}>{whenText(t, locale, slot, minutes)}</SummaryRow>
            <SummaryRow label={t.confirm.where}>
              {fill(t.confirm.whereValue, { child: isolate(child.name) })}
            </SummaryRow>
          </dl>
          <div className="flex flex-col gap-3">
            <TextField
              id={topicId}
              label={t.confirm.topicLabel}
              note={t.confirm.optional}
              hint={
                teacherChooses
                  ? fill(t.confirm.topicHintTeacher, { child: isolate(child.name) })
                  : t.confirm.topicHint
              }
              placeholder={t.confirm.topicPlaceholder}
              value={topic}
              maxLength={TOPIC_MAX_LENGTH}
              disabled={teacherChooses || busy}
              onChange={(event) => setTopic(event.target.value)}
            />
            <label className="flex min-h-11 cursor-pointer items-center gap-3 leading-6 font-bold text-ink">
              <span className="relative grid size-6 shrink-0">
                <input
                  type="checkbox"
                  checked={teacherChooses}
                  disabled={busy}
                  onChange={(event) => setTeacherChooses(event.target.checked)}
                  className="peer size-6 cursor-pointer appearance-none rounded-lg border-2 border-control bg-surface checked:border-primary checked:bg-primary hover:border-control-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <CheckSmallIcon className="pointer-events-none absolute inset-0 m-auto size-4 text-on-primary opacity-0 peer-checked:opacity-100" />
              </span>
              {t.confirm.letTeacherChoose}
            </label>
          </div>
          <p className="flex gap-2 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            <InfoIcon className="mt-0.5 size-5 shrink-0 text-primary" />
            {fill(t.confirm.note, { child: isolate(child.name) })}
          </p>
          {error && <AlertBanner tone="danger">{error}</AlertBanner>}
          {/* Book, then Back; on phones one under the other, the full width. */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button loading={busy} onClick={() => void book()}>
              {busy ? t.confirm.booking : t.confirm.book}
            </Button>
            <Button variant="ghost" onClick={close} disabled={busy}>
              {t.confirm.back}
            </Button>
          </div>
        </div>
      )}
    </SessionDialog>
  );
}

/** A choice as a pill (Chip): 56px, radius/full; chosen, secondary with a 2px border and a check. */
function ChoiceChip({
  name,
  label,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="relative inline-flex">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        className={[
          "inline-flex min-h-14 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 leading-6 font-bold",
          "peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
          checked
            ? "border-2 border-primary bg-secondary px-[15px] text-on-secondary"
            : "border border-control bg-surface text-ink hover:border-control-hover",
        ].join(" ")}
      >
        {checked && <CheckSmallIcon className="size-4 shrink-0 text-primary" />}
        <bdi>{label}</bdi>
      </span>
    </label>
  );
}

/** The month's days as weeks from Monday, with empty places before the 1st and after the last. */
function monthWeeks(month: CalendarDay): (CalendarDay | undefined)[][] {
  const first = { ...month, day: 1 };
  const length = daysBetween(first, { year: month.year, month: month.month + 1, day: 1 });
  const cells: (CalendarDay | undefined)[] = [
    ...Array.from({ length: (weekdayOf(first) + 6) % 7 }, () => undefined),
    ...Array.from({ length }, (_, index) => addDays(first, index)),
  ];
  while (cells.length % 7 !== 0) cells.push(undefined);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

const firstOfMonth = (day: CalendarDay): CalendarDay => ({ ...day, day: 1 });
const nextMonth = (month: CalendarDay, step: 1 | -1): CalendarDay => {
  const index = month.year * 12 + month.month - 1 + step;
  return { year: Math.floor(index / 12), month: (index % 12) + 1, day: 1 };
};

type PickProps = {
  teacher?: FamilyTeacher;
  kids: BookableChild[];
  /** The child chosen first: the one chosen in the sidebar, when the teacher teaches them. */
  firstChildId?: string;
  minutes: number;
  onBook: BookFn;
  onClose: (booked: boolean) => void;
};

/** Pick another time (760px pop-up): the calendar beside the day's free times and the child. */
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
  teacher,
  kids,
  firstChildId,
  minutes,
  onBook,
  onClose,
  titleId,
}: PickProps & { teacher: FamilyTeacher; titleId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const tp = t.pick;
  const radioName = useId();
  const [now] = useState(() => zonedNow(new Date(), teacher.timeZone));
  const soonest = soonestFree(teacher, minutes, now);
  const [day, setDay] = useState<CalendarDay>(soonest?.day ?? now.today);
  const [month, setMonth] = useState<CalendarDay>(firstOfMonth(soonest?.day ?? now.today));
  const [start, setStart] = useState<number | undefined>(soonest?.start);
  const [childId, setChildId] = useState(
    kids.find((kid) => kid.id === firstChildId)?.id ?? kids[0]?.id,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const times = freeTimesOn(teacher, minutes, day, now);
  const chosen = start !== undefined && times.includes(start) ? start : undefined;
  const child = kids.find((kid) => kid.id === childId);
  const teacherName = teacher.name ?? t.teacherFallback;

  function chooseDay(next: CalendarDay) {
    setDay(next);
    setStart(freeTimesOn(teacher, minutes, next, now)[0]);
    setError(undefined);
  }

  async function book() {
    if (chosen === undefined || !child) return;
    setBusy(true);
    setError(undefined);
    // Pick another time has no Session title in the design: the teacher chooses.
    const result = await onBook(
      child.id,
      slotFor(teacher.id, { day, weekday: weekdayOf(day), start: chosen }, null),
    );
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
          now={now}
          month={month}
          day={day}
          start={chosen}
          minutes={minutes}
          teacher={teacher}
          onMonth={setMonth}
          onDay={chooseDay}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-4 leading-6 font-bold text-ink">
              {fill(tp.freeTimes, { day: shortDay(locale, day) })}
            </legend>
            {times.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {times.map((time) => (
                  <ChoiceChip
                    key={time}
                    name={`${radioName}-time`}
                    label={formatTime(locale, time)}
                    checked={time === chosen}
                    onChange={() => setStart(time)}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm leading-[22px] font-medium text-ink-muted">{tp.noTimes}</p>
            )}
          </fieldset>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(tp.timeZone, { zone: zoneLabel(locale, teacher.timeZone, new Date()) })}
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
                  onChange={() => setChildId(kid.id)}
                />
              ))}
            </div>
          </fieldset>
        </div>
      </div>

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {/* Cancel, then Book at the end; on phones Book on top, both the full width. */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={() => onClose(false)} disabled={busy}>
          {tp.cancel}
        </Button>
        <Button
          loading={busy}
          disabled={chosen === undefined || !child}
          onClick={() => void book()}
        >
          {busy ? t.confirm.booking : t.confirm.book}
        </Button>
      </div>
    </div>
  );
}

type CalendarProps = {
  t: T;
  locale: Locale;
  now: ZonedNow;
  month: CalendarDay;
  day: CalendarDay;
  start?: number;
  minutes: number;
  teacher: FamilyTeacher;
  onMonth: (month: CalendarDay) => void;
  onDay: (day: CalendarDay) => void;
};

/**
 * PD/Date range picker (Range: Day): 336px, radius 24px, 20px padding, 16px gap. The month with
 * its arrows (36px, the bubble tint), the chosen date and time, the month's days (40px circles:
 * today ringed, the chosen day filled) and the chosen session. Days without a free time are
 * unavailable.
 */
function Calendar({
  t,
  locale,
  now,
  month,
  day,
  start,
  minutes,
  teacher,
  onMonth,
  onDay,
}: CalendarProps) {
  const tp = t.pick;
  const atFirstMonth = daysBetween(firstOfMonth(now.today), month) <= 0;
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
                      today={sameDay(cell, now.today)}
                      chosen={sameDay(cell, day)}
                      free={freeTimesOn(teacher, minutes, cell, now).length > 0}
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

function DayButton({
  locale,
  cell,
  today,
  chosen,
  free,
  onDay,
}: {
  locale: Locale;
  cell: CalendarDay;
  today: boolean;
  chosen: boolean;
  free: boolean;
  onDay: (day: CalendarDay) => void;
}) {
  return (
    <button
      type="button"
      disabled={!free}
      aria-pressed={chosen}
      aria-current={today ? "date" : undefined}
      aria-label={shortDay(locale, cell)}
      onClick={() => onDay(cell)}
      className={[
        "mx-auto grid size-10 place-items-center rounded-full",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
        // Chosen: filled primary. Today: a 2px primary ring, Label. Others: Body Small.
        chosen
          ? "bg-primary leading-6 font-bold"
          : today
            ? "border-2 border-primary leading-6 font-bold"
            : "text-sm leading-[22px] font-medium",
        chosen ? "text-on-primary" : free ? "text-ink" : "text-ink-disabled",
        free ? (chosen ? "" : "hover:bg-surface-muted") : "cursor-not-allowed",
      ].join(" ")}
    >
      {new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : locale).format(cell.day)}
    </button>
  );
}

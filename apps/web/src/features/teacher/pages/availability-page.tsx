import { AlertBanner, Button, Dialog } from "@tibyan/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLoaderData, useRevalidator } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import {
  CheckIcon,
  ChevronForwardIcon,
  GlobeIcon,
  LockIcon,
  PencilIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { ChevronBackIcon, VideoIcon } from "@/shared/components/session-icons";
import {
  dateTile,
  fill,
  formatTime,
  isolate,
  shortDay,
  zoneName,
} from "@/shared/utils/session-format";
import { type TeachingWindow } from "@/shared/api/sessions-api";
import {
  type CalendarDay,
  addDays,
  dayAsDate,
  nextLessonDay,
  toMinute,
  zonedNow,
} from "@/shared/utils/weekly-time";
import {
  type Availability,
  type TeacherBooking,
  cancelLesson,
  getAvailability,
  listBookings,
  saveAvailability,
} from "@/features/teacher/api/teacher-api";
import {
  GROUP_LIMITS,
  type PastGroupSession,
  type TeacherGroupSession,
  listGroupSessions,
  listPastGroupSessions,
} from "@/features/teacher/api/group-api";
import { SuccessToast, TEACHER_CARD, TeacherPageHeader } from "@/shared/components/teacher-frame";
import {
  type Cell,
  GRID_HOURS,
  GRID_WEEKDAYS,
  bookedCells,
  cellOf,
  cellsOf,
  changesBetween,
  oneOffCells,
  weekDays,
  windowsFrom,
} from "@/features/teacher/utils/teacher-week";
import {
  DEFAULT_USUAL,
  type UsualHours,
  applyUsualHours,
  usualHoursOf,
} from "@/features/teacher/utils/usual-hours";
import { formatDate, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  BookedLabel,
  BookedSessionSheet,
  type CancelFailure,
  CancelSessionDialog,
  type OpenLesson,
  PhoneDayList,
  UsualHoursCard,
} from "@/features/teacher/components/availability-parts";
import { CancelGroupDialog } from "@/features/teacher/components/group-session-dialogs";
import {
  type GridGroup,
  GroupSessionSheet,
  needsRecording,
} from "@/features/teacher/components/group-session-sheet";
import { lessonState } from "@/features/teacher/components/session-parts";

// Availability (Figma "Teacher Dashboard", section 2: Empty, Selected, Saved, Booked hour
// warning; section 2b: the booked session sheet). The teacher sets their usual hours, taps or drags
// across the week's hours, then saves them as their weekly hours (PUT /teacher/availability). The
// API keeps the same hours every week, so the grid shows this week's dates and the week arrows
// only change the dates. A group session happens once: its hours are locked in its own week, as the
// teacher is busy then; tapping one opens its sheet, with its Google Meet link until it ends and its
// recording after that. An hour with a weekly lesson is locked; tapping it opens the lesson's sheet, with its
// Google Meet link (PUT /teacher/bookings/:id/meeting-link) and Cancel session
// (PATCH /teacher/bookings/:id/cancel). When usual hours would leave out a lesson's hour, the
// page asks first (Remove a booked hour?); removing it cancels the lesson and the hour goes off
// until the teacher saves.

type Data = {
  availability: ApiResult<Availability>;
  bookings: ApiResult<TeacherBooking[]>;
  groups: ApiResult<TeacherGroupSession[]>;
  past: ApiResult<PastGroupSession[]>;
};

// The arrows go as far as a group session can be planned
const LAST_WEEK = Math.ceil(GROUP_LIMITS.daysAhead / 7);

export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [availability, bookings, groups, past] = await Promise.all([
    getAvailability(session.token),
    listBookings(session.token),
    listGroupSessions(session.token),
    listPastGroupSessions(session.token),
  ]);
  return { availability, bookings, groups, past };
}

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

export function Component() {
  const data = useLoaderData<Data>();
  if (!data.availability.ok || !data.bookings.ok || !data.groups.ok) return <LoadFailed />;
  return (
    <AvailabilityEditor
      // Another zone: the same hours are other cells
      key={data.availability.data.timeZone}
      availability={data.availability.data}
      bookings={data.bookings.data}
      groups={data.groups.data}
      // Only for their recordings: without them the teacher can still set the hours
      past={data.past.ok ? data.past.data : []}
    />
  );
}

function AvailabilityEditor({
  availability,
  bookings,
  groups,
  past,
}: {
  availability: Availability;
  bookings: TeacherBooking[];
  groups: TeacherGroupSession[];
  past: PastGroupSession[];
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  const revalidator = useRevalidator();

  const [windows, setWindows] = useState<TeachingWindow[]>(availability.windows);
  const saved = useMemo(() => cellsOf(windows), [windows]);
  const [edited, setEdited] = useState<Set<Cell>>(() => cellsOf(availability.windows));
  // Lessons cancelled here stay out until the list is read again.
  const [cancelledIds, setCancelledIds] = useState<ReadonlySet<string>>(new Set());
  const booked = useMemo(
    () => bookedCells(bookings.filter((lesson) => !cancelledIds.has(lesson.id))),
    [bookings, cancelledIds],
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"failed" | "lessons-outside">();
  const [savedAt, setSavedAt] = useState<Date>();
  const [notice, setNotice] = useState<{ title: string; body: string }>();
  const [warning, setWarning] = useState<TeacherBooking>();
  // Your usual hours: open while nothing is saved, folded after saving, open again on Edit hours.
  const [usualOpen, setUsualOpen] = useState(availability.windows.length === 0);
  const [usualKey, setUsualKey] = useState(0);
  const usual = useMemo(() => usualHoursOf(windows), [windows]);
  // Meet links saved on this page, by lesson id, until the list is read again.
  const [links, setLinks] = useState<ReadonlyMap<string, string | null>>(new Map());
  const [opened, setOpened] = useState<OpenLesson>();
  const [asking, setAsking] = useState<OpenLesson>();
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelFailed, setCancelFailed] = useState<CancelFailure>();
  // The week shown, counted from this one
  const [week, setWeek] = useState(0);
  const [openedGroup, setOpenedGroup] = useState<GridGroup>();
  const [cancellingGroup, setCancellingGroup] = useState<GridGroup>();

  // A booked hour always stays available, whatever the teacher had saved before. Not a session the
  // parent asked for outside the teacher's hours (Pick another time): it does not add to them.
  useEffect(() => {
    setEdited((current) => {
      const next = new Set(current);
      for (const [cell, lesson] of booked) if (!lesson.outsideHours) next.add(cell);
      return next;
    });
  }, [booked]);

  const now = new Date();
  const zoned = zonedNow(now, availability.timeZone);
  const days = weekDays(addDays(zoned.today, week * 7), zoned.weekday);
  // A session that is over gives way to a lesson booked on its hour since
  const groupCells = new Map<Cell, GridGroup>([
    ...[...oneOffCells(past, days, availability.timeZone)].filter(([cell]) => !booked.has(cell)),
    ...oneOffCells(groups, days, availability.timeZone),
  ]);
  const changes = changesBetween(saved, edited);
  const zone = zoneName(locale, dict.teacher.zone, availability.timeZone, now);
  const usualZone = zoneName(locale, t.usual.zone, availability.timeZone, now);
  const todayIndex = (zoned.weekday + 6) % 7;

  // Dragging: the first cell decides whether the drag adds or removes hours.
  const painting = useRef<"add" | "remove" | null>(null);
  useEffect(() => {
    const stop = () => (painting.current = null);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  function paint(cell: Cell, mode: "add" | "remove") {
    setEdited((current) => {
      if (mode === "add" ? current.has(cell) : !current.has(cell)) return current;
      const next = new Set(current);
      if (mode === "add") next.add(cell);
      else next.delete(cell);
      return next;
    });
    setSavedAt(undefined);
    setProblem(undefined);
  }

  function toggle(cell: Cell, day: CalendarDay) {
    const group = groupCells.get(cell);
    if (group) {
      setOpenedGroup(group);
      return;
    }
    const lesson = booked.get(cell);
    if (lesson) {
      setOpened({ booking: lesson, day });
      return;
    }
    paint(cell, edited.has(cell) ? "remove" : "add");
  }

  /** Apply to selected days: those days get the hours; a lesson left out is asked about. */
  function applyUsual(hours: UsualHours) {
    const { cells, outside } = applyUsualHours(edited, booked, hours);
    setEdited(cells);
    setSavedAt(undefined);
    setProblem(undefined);
    const first = outside[0];
    if (first) setWarning(first);
  }

  const linkOf = (lesson: TeacherBooking) => links.get(lesson.id) ?? lesson.meetingUrl;

  function linkSaved(lesson: TeacherBooking, meetingUrl: string) {
    setLinks((current) => new Map([...current, [lesson.id, meetingUrl]]));
    setOpened(undefined);
    const child = isolate(lesson.child?.name ?? "");
    setNotice({ title: t.sheet.savedTitle, body: fill(t.sheet.savedBody, { child }) });
  }

  /** Cancel session, from the sheet: the hour stays available; the lesson is gone. */
  async function cancelAsked() {
    const session = getSession();
    if (!asking || session.status !== "signed-in" || cancelBusy) return;
    setCancelBusy(true);
    setCancelFailed(undefined);
    const result = await cancelLesson(session.token, asking.booking.id);
    setCancelBusy(false);
    if (!result.ok && result.error.kind !== "not-found") {
      setCancelFailed(failureOf(result));
      return;
    }
    const lesson = asking.booking;
    setAsking(undefined);
    setCancelledIds((current) => new Set([...current, lesson.id]));
    const child = isolate(lesson.child?.name ?? "");
    setNotice({ title: t.cancelledTitle, body: fill(t.sheet.cancelledBody, { child }) });
    void revalidator.revalidate();
  }

  async function save() {
    const session = getSession();
    if (session.status !== "signed-in" || busy) return;
    setBusy(true);
    setProblem(undefined);
    const result = await saveAvailability(
      session.token,
      windowsFrom(edited),
      availability.timeZone,
    );
    setBusy(false);
    if (result.status === "saved") {
      setWindows(result.availability.windows);
      setEdited(cellsOf(result.availability.windows));
      setSavedAt(new Date());
      setNotice({ title: t.savedTitle, body: t.savedBody });
      setUsualOpen(false);
      return;
    }
    setProblem(result.status);
    // A lesson booked meanwhile: read the lessons again, so its hour comes back locked.
    if (result.status === "lessons-outside") void revalidator.revalidate();
  }

  /** The lesson is cancelled: its hours go off (until saved) and the list is read again. */
  function lessonCancelled(lesson: TeacherBooking) {
    const cells = [...booked].filter(([, item]) => item.id === lesson.id).map(([cell]) => cell);
    setWarning(undefined);
    setCancelledIds((current) => new Set([...current, lesson.id]));
    setEdited((current) => {
      const next = new Set(current);
      for (const cell of cells) next.delete(cell);
      return next;
    });
    setSavedAt(undefined);
    setProblem(undefined);
    const child = isolate(lesson.child?.name ?? "");
    setNotice({ title: t.cancelledTitle, body: fill(t.cancelledBody, { child }) });
    void revalidator.revalidate();
  }

  function discard() {
    const held = [...booked].filter(([, lesson]) => !lesson.outsideHours).map(([cell]) => cell);
    setEdited(new Set([...saved, ...held]));
    setProblem(undefined);
  }

  const closeNotice = useCallback(() => setNotice(undefined), []);
  /** "7 Dec" ("7 ديسمبر"), as the design's column headers write a day. */
  const dayMonth = (day: CalendarDay) => {
    const tile = dateTile(locale, day);
    return `${tile.day} ${tile.month}`;
  };

  // "7 Dec, 4:12 PM" ("7 ديسمبر، 4:12 م"), in the family time zone.
  let savedTime = "";
  if (savedAt) {
    const at = zonedNow(savedAt, availability.timeZone);
    savedTime = `${dayMonth(at.today)}${locale === "ar" ? "، " : ", "}${formatTime(locale, at.minute)}`;
  }
  // "7 – 13 Dec 2026", or "30 Nov – 6 Dec 2026" across two months.
  const first = days[0];
  const last = days[6];
  let weekLabel = "";
  if (first && last) {
    const year = formatDate(locale, dayAsDate(last), { timeZone: "UTC", year: "numeric" });
    const start = first.month === last.month ? dateTile(locale, first).day : dayMonth(first);
    weekLabel = `${start} – ${dayMonth(last)} ${year}`;
  }

  let status = <span className="text-ink-muted">{t.noneSelected}</span>;
  if (changes > 0) {
    status = <span className="text-ink-muted">{plural(locale, changes, t.unsaved)}</span>;
  } else if (savedAt) {
    status = <span className="text-success">{fill(t.allSaved, { time: savedTime })}</span>;
  } else if (edited.size > 0) {
    status = <span />;
  }

  return (
    <>
      <PageTitle title={t.title} />
      {/* Saved, Link saved and Session cancelled share the toast. */}
      {notice && (
        <SuccessToast
          key={notice.title + notice.body}
          title={notice.title}
          body={notice.body}
          closeLabel={t.close}
          onClose={closeNotice}
        />
      )}
      <TeacherPageHeader title={t.title} subtitle={t.subtitle}>
        <p className="inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm leading-[22px] font-bold text-ink">
          <GlobeIcon className="size-4 shrink-0 text-ink-muted" />
          {fill(t.timeZone, { zone })}
        </p>
      </TeacherPageHeader>

      {windows.length === 0 && (
        <AlertBanner tone="info" title={t.emptyTitle}>
          {t.emptyBody}
        </AlertBanner>
      )}
      {problem && (
        <AlertBanner tone="danger">
          {problem === "lessons-outside" ? t.lessonsOutside : t.saveFailed}
        </AlertBanner>
      )}

      <section aria-label={t.gridLabel} className={TEACHER_CARD}>
        {/* Toolbar: the week with its arrows, and the key. */}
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
        <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.group.everyWeek}</p>
        <UsualHoursCard
          key={usualKey}
          open={usualOpen || !usual}
          usual={usual}
          start={usual ?? DEFAULT_USUAL}
          days={days}
          zone={usualZone}
          onEdit={() => {
            setUsualKey((key) => key + 1);
            setUsualOpen(true);
          }}
          onApply={applyUsual}
        />

        <p className="hidden text-sm leading-[22px] font-medium text-ink-muted md:block">
          {t.help}
        </p>
        <PhoneDayList
          days={days}
          edited={edited}
          booked={booked}
          groups={groupCells}
          links={links}
          startIndex={todayIndex}
          onToggle={(cell) => paint(cell, edited.has(cell) ? "remove" : "add")}
          onOpen={setOpened}
          onOpenGroup={setOpenedGroup}
        />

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
                    const groupOver =
                      group && lessonState(group.startsAt, group.endsAt) === "ended";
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

        {/* Footer: what is saved, then Discard and Save. */}
        <div className="flex flex-col gap-4 border-t border-line pt-4 md:flex-row md:items-center">
          <p role="status" className="leading-6 font-medium md:flex-1">
            {status}
          </p>
          {changes > 0 && (
            <Button
              variant="ghost"
              onClick={discard}
              disabled={busy}
              className="order-last md:order-none"
            >
              {t.discard}
            </Button>
          )}
          {changes === 0 && savedAt ? (
            // Button · Save availability, Saved: a success fill with a check until the next change.
            <p className="inline-flex min-h-control items-center gap-2 rounded-button bg-success-fill px-6 leading-button font-bold text-on-fill">
              <CheckIcon className="size-5" />
              {t.saved}
            </p>
          ) : (
            <Button
              onClick={() => void save()}
              disabled={changes === 0}
              loading={busy}
              className="w-full md:w-auto"
            >
              {t.save}
            </Button>
          )}
        </div>
      </section>

      <GroupSessionSheet
        session={openedGroup}
        timeZone={availability.timeZone}
        zone={zone}
        onClose={() => setOpenedGroup(undefined)}
        onSaved={() => {
          setOpenedGroup(undefined);
          setNotice({ title: t.sheet.savedTitle, body: t.group.savedBody });
        }}
        onCancel={(session) => {
          setOpenedGroup(undefined);
          setCancellingGroup(session);
        }}
      />
      <CancelGroupDialog session={cancellingGroup} onClose={() => setCancellingGroup(undefined)} />
      <BookedSessionSheet
        key={opened?.booking.id}
        lesson={
          opened && {
            ...opened,
            booking: { ...opened.booking, meetingUrl: linkOf(opened.booking) },
          }
        }
        zone={zone}
        onClose={() => setOpened(undefined)}
        onSaved={linkSaved}
        onCancel={(lesson) => {
          setOpened(undefined);
          setCancelFailed(undefined);
          setAsking(lesson);
        }}
      />
      <CancelSessionDialog
        lesson={asking}
        busy={cancelBusy}
        failed={cancelFailed}
        onKeep={() => setAsking(undefined)}
        onCancel={() => void cancelAsked()}
      />

      <BookedHourDialog
        key={warning?.id}
        booking={warning}
        onClose={() => setWarning(undefined)}
        onCancelled={lessonCancelled}
      />
    </>
  );
}

const failureOf = (result: ApiResult<void>): CancelFailure =>
  !result.ok && result.error.code === "too_late" ? "too-late" : "failed";

/**
 * Modal · Booked hour: removing an hour with a weekly lesson cancels the lesson, and the API tells
 * the parent. Keep this hour closes it. If cancelling fails, the lesson stays and the dialog says
 * so (the design has no frame for it); a lesson that is no longer on counts as cancelled.
 */
function BookedHourDialog({
  booking,
  onClose,
  onCancelled,
}: {
  booking?: TeacherBooking;
  onClose: () => void;
  onCancelled: (booking: TeacherBooking) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<CancelFailure>();
  let body = "";
  if (booking) {
    const day = nextLessonDay(booking, zonedNow(new Date(), booking.timeZone));
    body = fill(t.bookedBody, {
      child: isolate(booking.child?.name ?? ""),
      day: shortDay(locale, day),
      time: formatTime(locale, toMinute(booking.start)),
    });
  }

  async function remove() {
    const session = getSession();
    if (!booking || session.status !== "signed-in" || busy) return;
    setBusy(true);
    setFailed(undefined);
    const result = await cancelLesson(session.token, booking.id);
    setBusy(false);
    if (result.ok || result.error.kind === "not-found") onCancelled(booking);
    else setFailed(failureOf(result));
  }

  return (
    <Dialog
      open={Boolean(booking)}
      onClose={busy ? () => undefined : onClose}
      title={t.bookedTitle}
      closeLabel={t.close}
      actions={
        <>
          <Button
            variant="ghost"
            onClick={() => void remove()}
            disabled={busy}
            aria-busy={busy || undefined}
          >
            {t.removeAndCancel}
          </Button>
          <Button onClick={onClose} disabled={busy}>
            {t.keepHour}
          </Button>
        </>
      }
    >
      <p>{body}</p>
      {failed && (
        <div className="mt-4">
          <AlertBanner tone="danger">
            {failed === "too-late" ? dict.sessions.cancelClosed : t.cancelFailed}
          </AlertBanner>
        </div>
      )}
    </Dialog>
  );
}

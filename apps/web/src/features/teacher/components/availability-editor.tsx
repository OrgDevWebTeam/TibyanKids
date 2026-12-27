import { AlertBanner } from "@tibyan/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRevalidator } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { GlobeIcon } from "@/shared/components/dashboard-icons";
import { dateTile, fill, formatTime, isolate, zoneName } from "@/shared/utils/session-format";
import type { TeachingWindow } from "@/shared/api/sessions-api";
import { type CalendarDay, addDays, dayAsDate, zonedNow } from "@/shared/utils/weekly-time";
import { type Availability, saveAvailability } from "@/features/teacher/api/availability-api";
import { type TeacherBooking, cancelLesson } from "@/features/teacher/api/bookings-api";
import type { PastGroupSession, TeacherGroupSession } from "@/features/teacher/api/group-api";
import { SuccessToast, TEACHER_CARD, TeacherPageHeader } from "@/shared/components/teacher-frame";
import {
  type Cell,
  bookedCells,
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
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import type { OpenLesson } from "@/features/teacher/components/availability-parts";
import {
  BookedSessionSheet,
  type CancelFailure,
  CancelSessionDialog,
} from "./booked-session-sheet";
import { PhoneDayList } from "./phone-day-list";
import { UsualHoursCard } from "./usual-hours-card";
import { CancelGroupDialog } from "@/features/teacher/components/group-session-dialogs";
import {
  type GridGroup,
  GroupSessionSheet,
} from "@/features/teacher/components/group-session-sheet";
import { failureOf, BookedHourDialog } from "./booked-hour-dialog";
import { WeekHeader, WeekGrid } from "./week-grid";
import { SaveHours } from "./save-hours";

export type Data = {
  availability: ApiResult<Availability>;
  bookings: ApiResult<TeacherBooking[]>;
  groups: ApiResult<TeacherGroupSession[]>;
  past: ApiResult<PastGroupSession[]>;
};

/** The teacher's week, hour by hour. */
export function AvailabilityEditor({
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
        <WeekHeader week={week} setWeek={setWeek} weekLabel={weekLabel} />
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

        <WeekGrid
          days={days}
          dayMonth={dayMonth}
          groupCells={groupCells}
          booked={booked}
          linkOf={linkOf}
          edited={edited}
          opened={opened}
          toggle={toggle}
          painting={painting}
          paint={paint}
        />

        {/* Footer: what is saved, then Discard and Save. */}
        <SaveHours
          status={status}
          changes={changes}
          discard={discard}
          busy={busy}
          savedAt={savedAt}
          save={save}
        />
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

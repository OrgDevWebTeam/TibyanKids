import { PlanLimit, isPlanLimit } from "@/shared/components/plan-limit";
import { AlertBanner, Button } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { type Locale } from "@/shared/i18n/config";
import { plural } from "@/shared/i18n/format";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { ChoiceChip } from "./choice-chip";
import {
  type FamilyGroupSession,
  canLeave,
  firstChosen,
  joinOpens,
  withPlace,
} from "@/features/parent/utils/group-sessions";
import { DANGER_GHOST, DateTile, TeacherInitials } from "@/shared/components/session-card";
import { fill, formatTimeRange, nameList } from "@/shared/utils/session-format";
import { ClockIcon, UserIcon, VideoIcon } from "@/shared/components/session-icons";
import { toClock, zonedNow } from "@/shared/utils/weekly-time";

type Props = {
  t: Dictionary["sessions"];
  locale: Locale;
  session: FamilyGroupSession;
  subjectTag: ReactNode;
  timeZone: string;
  now: Date;
  nameOf: (childId: string) => string;
  onBook: (childIds: string[]) => Promise<ApiResult<unknown>>;
  /** Book was pressed, and the family has no child to book for. */
  onNeedChild: () => void;
  onCancel: () => void;
  joining: boolean;
  onJoin: () => void;
  /** In place of Book when the plan has no seat left for any of the children. */
  bookInstead?: ReactNode;
};

/**
 * PD/Session card, Group (Figma "Parent Dashboard", 14 · Sessions: Overview, Choosing children, Seat
 * booked): the date tile, the subject and the ages, the title, the teacher and the hours, then Book
 * your seat. It opens the seat picker inside the card, where the parent chooses one child, several
 * or all. With a seat: who it is for, Booked with how many, and Cancel session with its 15-minute
 * rule. From 15 minutes before the start, Join takes Booked's place, as on a one-to-one.
 */
export function GroupSessionCard({
  t,
  locale,
  session,
  subjectTag,
  timeZone,
  now,
  nameOf,
  onBook,
  onNeedChild,
  onCancel,
  joining,
  onJoin,
  bookInstead,
}: Props) {
  const g = t.group;
  const ruleId = useId();
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState<"limit" | "other">();
  const start = zonedNow(new Date(session.startsAt), timeZone);
  const end = zonedNow(new Date(session.endsAt), timeZone);
  const teacher = session.teacherName ?? t.teacherFallback;
  const seated = session.seatedIds;
  const leaving = canLeave(session, now);

  async function book(childIds: string[]) {
    setFailed(undefined);
    const result = await onBook(childIds);
    if (!result.ok) setFailed(isPlanLimit(result.error) ? "limit" : "other");
    setPicking(false);
    // The picker leaves with its buttons: focus goes to the card's title.
    heading.current?.focus();
  }

  let actions: ReactNode;
  if (seated.length > 0) {
    actions = (
      <>
        {joinOpens(session, now) ? (
          <Button
            disabled={!session.hasMeetingLink}
            loading={joining}
            onClick={onJoin}
            className="w-full"
          >
            {!joining && <VideoIcon />}
            {t.join}
          </Button>
        ) : (
          <Button disabled className="w-full">
            {plural(locale, seated.length, g.booked)}
          </Button>
        )}
        <div className="flex flex-col items-center text-center">
          <button
            type="button"
            disabled={!leaving}
            aria-describedby={`${titleId} ${ruleId}`}
            onClick={onCancel}
            className={DANGER_GHOST}
          >
            {t.cancel}
          </button>
          <p id={ruleId} className="text-xs leading-4 font-medium text-ink-muted">
            {leaving ? t.cancelOpen : t.cancelClosed}
          </p>
        </div>
      </>
    );
  } else if (!picking) {
    const full = session.seatsLeft === 0;
    actions = (!full && bookInstead) || (
      <Button
        disabled={full}
        aria-describedby={titleId}
        onClick={() => {
          if (session.childIds.length === 0) return onNeedChild();
          setFailed(undefined);
          setPicking(true);
        }}
        className="w-full"
      >
        {full ? g.full : g.book}
      </Button>
    );
  }

  return (
    <li className="flex flex-col gap-4 rounded-button border border-line bg-surface p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-4 lg:items-center">
          <DateTile locale={locale} day={start.today} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap gap-2">
              {subjectTag}
              {/* Age band: the info tone, radius/sm, 4px by 8px, Caption. */}
              <span className="inline-flex rounded-lg bg-info-tint px-2 py-1 text-sm leading-5 font-medium text-info">
                {session.ageBand ? g.ages[session.ageBand] : g.allAges}
              </span>
            </div>
            <h3
              ref={heading}
              id={titleId}
              tabIndex={-1}
              className="leading-[22px] font-bold text-ink focus:outline-none"
            >
              <bdi>{session.title}</bdi>
            </h3>
            <div className="flex flex-col">
              <div className="flex items-center gap-2 py-1">
                <TeacherInitials name={teacher} size="small" />
                <bdi className="truncate text-sm leading-5 font-bold text-ink">{teacher}</bdi>
              </div>
              <p className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
                <ClockIcon className="size-4 shrink-0" />
                {formatTimeRange(locale, toClock(start.minute), toClock(end.minute))}
              </p>
            </div>
            {seated.length > 0 && (
              <p className="flex items-center gap-2 text-sm leading-[22px] font-medium text-ink-muted">
                <UserIcon className="size-4 shrink-0" />
                {fill(t.forChild, { child: nameList(locale, seated.map(nameOf)) })}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-col gap-2 lg:w-[194px]">{actions}</div>}
      </div>
      {picking && seated.length === 0 && (
        <SeatPicker
          t={t}
          locale={locale}
          session={session}
          nameOf={nameOf}
          onBook={book}
          onCancel={() => {
            setPicking(false);
            heading.current?.focus();
          }}
        />
      )}
      {/* Not in the design: the text is ours. */}
      {failed && (
        <AlertBanner tone="danger">
          {failed === "limit" ? <PlanLimit of="groupSessions" /> : g.failed}
        </AlertBanner>
      )}
    </li>
  );
}

type PickerProps = Pick<Props, "t" | "locale" | "session" | "nameOf"> & {
  onBook: (childIds: string[]) => Promise<void>;
  onCancel: () => void;
};

/**
 * The seat picker (bg/sunken, radius/lg, 16px padding, 12px gaps): the question and how many seats,
 * a chip for all the children and one for each, and the rule; Cancel and Confirm under it.
 */
function SeatPicker({ t, locale, session, nameOf, onBook, onCancel }: PickerProps) {
  const { seatsUsed } = useI18n().dict.planLimit;
  const g = t.group;
  const labelId = useId();
  const hintId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState(() => firstChosen(session));
  const { seatsLeft, overPlanIds } = session;
  const childIds = withPlace(session);
  const all = chosen.length === childIds.length;
  const tooMany = chosen.length > seatsLeft;

  useEffect(() => {
    box.current?.querySelector("input")?.focus();
  }, []);

  const toggle = (childId: string) =>
    setChosen((current) => childIds.filter((id) => (id === childId) !== current.includes(id)));

  return (
    <>
      <div
        ref={box}
        role="group"
        aria-labelledby={labelId}
        aria-describedby={hintId}
        className="flex flex-col gap-3 rounded-2xl bg-surface-muted p-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p id={labelId} className="text-sm leading-5 font-bold text-ink">
            {g.who}
          </p>
          <p role="status" className="text-sm leading-[22px] font-medium text-ink-muted">
            {plural(locale, chosen.length, g.seats)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {childIds.length > 1 && seatsLeft >= childIds.length && (
            <ChoiceChip
              type="checkbox"
              name={labelId}
              label={g.allChildren}
              checked={all}
              onChange={() => setChosen(all ? [] : childIds)}
            />
          )}
          {childIds.map((childId) => (
            <ChoiceChip
              key={childId}
              type="checkbox"
              name={labelId}
              label={nameOf(childId)}
              checked={chosen.includes(childId)}
              onChange={() => toggle(childId)}
            />
          ))}
        </div>
        <p
          id={hintId}
          className={`text-sm leading-[22px] font-medium ${tooMany ? "text-danger" : "text-ink-muted"}`}
        >
          {tooMany ? plural(locale, seatsLeft, g.left) : g.hint}
        </p>
        {overPlanIds.length > 0 && (
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(seatsUsed, { names: nameList(locale, overPlanIds.map(nameOf)) })}
          </p>
        )}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>
          {g.back}
        </Button>
        <Button
          loading={busy}
          disabled={chosen.length === 0 || tooMany}
          onClick={() => {
            setBusy(true);
            void onBook(chosen);
          }}
        >
          {plural(locale, chosen.length, g.confirm)}
        </Button>
      </div>
    </>
  );
}

import { type Teacher, type FreeSlot, PARENT_NOTE_MAX_LENGTH } from "@/shared/api/sessions-api";
import type { Dispatch, SetStateAction } from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import { ChoiceChip } from "./choice-chip";
import { fill, formatTime, isolate, shortDay } from "@/shared/utils/session-format";
import type { CalendarDay, FreeTime } from "@/shared/utils/weekly-time";

type ChildChoiceProps = {
  day: CalendarDay;
  dayTimes: { time: FreeTime; busy: boolean }[];
  radioName: string;
  chosen: FreeTime | undefined;
  setStart: Dispatch<SetStateAction<number | undefined>>;
  times: FreeTime[];
};

/** Which child the session is for. */
export function ChildChoice({
  day,
  dayTimes,
  radioName,
  chosen,
  setStart,
  times,
}: ChildChoiceProps) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const tp = t.pick;
  return (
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
  );
}

type HourChoiceProps = {
  kids: BookableChild[];
  radioName: string;
  childId: string | undefined;
  setChildId: Dispatch<SetStateAction<string | undefined>>;
};

/** The free hours of the day. */
export function HourChoice({ kids, radioName, childId, setChildId }: HourChoiceProps) {
  const { dict } = useI18n();
  const t = dict.sessions;
  const tp = t.pick;
  return (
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
  );
}

type SubjectChoiceProps = {
  subjectMissing: boolean;
  radioName: string;
  anyChild: Teacher & {
    childIds: string[];
    familyTimeZone: string;
    childSlots: Record<string, FreeSlot[]>;
    childBusy: Record<string, FreeSlot[]>;
  };
  chosenSubject: "quran" | "arabic" | null;
  setChosenSubject: Dispatch<SetStateAction<"quran" | "arabic" | null>>;
  setSubjectMissing: Dispatch<SetStateAction<boolean>>;
};

/** What the session is about. */
export function SubjectChoice({
  subjectMissing,
  radioName,
  anyChild,
  chosenSubject,
  setChosenSubject,
  setSubjectMissing,
}: SubjectChoiceProps) {
  const { dict } = useI18n();
  const t = dict.sessions;
  const tp = t.pick;
  return (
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
  );
}

type NoteFieldProps = {
  radioName: string;
  busy: boolean;
  note: string;
  setNote: Dispatch<SetStateAction<string>>;
  teacherName: string;
};

/** A note for the teacher. */
export function NoteField({ radioName, busy, note, setNote, teacherName }: NoteFieldProps) {
  const { dict } = useI18n();
  const t = dict.sessions;
  const tp = t.pick;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${radioName}-note`} className="leading-6 font-bold text-ink">
        {tp.note} <span className="text-sm font-medium text-ink-muted">{t.confirm.optional}</span>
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
  );
}

/** A child the session can be for. */
export type BookableChild = { id: string; name: string };

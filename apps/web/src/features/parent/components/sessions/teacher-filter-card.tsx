import { Button } from "@tibyan/ui";
import { useId, useRef, useState } from "react";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { nationalityName } from "@/shared/i18n/nationality";
import { type Subject } from "@/shared/api/teacher-profile";
import { DateTimePicker, useWhenText } from "./date-time-picker";
import { type FamilyTeacher } from "@/shared/utils/family-sessions";
import { filterFieldClasses, FilterSelect } from "@/shared/components/filter-select";
import { ChevronDownIcon, SlidersIcon } from "@/shared/components/session-icons";
import {
  filterTeachers,
  nationalitiesOf,
  NO_FILTER,
  type TeacherFilter,
} from "@/features/parent/utils/teacher-filter";
import { type CalendarDay } from "@/shared/utils/weekly-time";

const SUBJECTS: Subject[] = ["quran", "arabic"];

type Props = {
  teachers: FamilyTeacher[];
  minutes: number;
  now: Date;
  today: CalendarDay;
  /** The filter the list shows. */
  applied: TeacherFilter;
  onApply: (filter: TeacherFilter) => void;
};

/**
 * PD/Filter (Figma "Parent Dashboard", section 14): radius/xl, 16px by 24px, 20px gap, Elevation/1.
 * The header opens and closes it. Open, it has the subject, nationality, teacher, and date and time
 * side by side (one under the other on phones), then how many teachers match, Clear all and Show.
 * The list changes with Show, which also closes the filter so the teachers come into view.
 */
export function TeacherFilterCard({ teachers, minutes, now, today, applied, onApply }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.sessions.book;
  const tf = t.filterBy;
  const id = useId();
  const header = useRef<HTMLButtonElement>(null);
  const whenButton = useRef<HTMLButtonElement>(null);
  const whenText = useWhenText();
  const [open, setOpen] = useState(false);
  const [pickingWhen, setPickingWhen] = useState(false);
  const [draft, setDraft] = useState(applied);
  const count = filterTeachers(teachers, draft, now).length;
  const change = (part: Partial<TeacherFilter>) => setDraft({ ...draft, ...part });

  function toggle() {
    // Closed without Show, it opens again on what the list shows.
    if (!open) setDraft(applied);
    setPickingWhen(false);
    setOpen(!open);
  }

  function show() {
    onApply(draft);
    setPickingWhen(false);
    setOpen(false);
    header.current?.focus();
  }

  function clearAll() {
    setDraft(NO_FILTER);
    setPickingWhen(false);
    onApply(NO_FILTER);
  }

  return (
    <div className="flex flex-col gap-5 rounded-button border border-line bg-surface px-6 py-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] max-sm:px-4">
      <button
        ref={header}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        onClick={toggle}
        className="flex items-center gap-2 rounded-control text-start focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <SlidersIcon className="size-5 shrink-0 text-primary" />
        <span className="flex-1 leading-6 font-bold text-ink">{t.filter}</span>
        <ChevronDownIcon
          className={`size-5 shrink-0 text-ink-muted motion-safe:transition-transform motion-safe:duration-300 ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div
        id={`${id}-options`}
        hidden={!open}
        className={
          open ? "flex flex-col gap-5 motion-safe:animate-[tibyan-fade-in_300ms_ease-out]" : ""
        }
      >
        {open && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <FilterSelect
                label={tf.subject}
                any={tf.anySubject}
                options={SUBJECTS.map((value) => ({ value, label: dict.sessions.subjects[value] }))}
                value={draft.subject}
                onChange={(subject) => change({ subject })}
              />
              <FilterSelect
                label={tf.nationality}
                any={tf.anyNationality}
                options={nationalitiesOf(teachers).map((value) => ({
                  value,
                  label: nationalityName(locale, value),
                }))}
                value={draft.nationality}
                onChange={(nationality) => change({ nationality })}
              />
              <FilterSelect
                label={tf.teacher}
                any={tf.anyTeacher}
                options={teachers.map((teacher) => ({
                  value: teacher.id,
                  label: teacher.name ?? dict.sessions.teacherFallback,
                }))}
                value={draft.teacherId}
                onChange={(teacherId) => change({ teacherId })}
              />
              <div className="flex min-w-0 flex-col gap-2">
                <span id={`${id}-when`} className="leading-6 font-bold text-ink">
                  {tf.when}
                </span>
                <button
                  ref={whenButton}
                  type="button"
                  aria-labelledby={`${id}-when ${id}-when-value`}
                  aria-expanded={pickingWhen}
                  aria-controls={pickingWhen ? `${id}-picker` : undefined}
                  onClick={() => setPickingWhen(!pickingWhen)}
                  className={`${filterFieldClasses(pickingWhen)} ${pickingWhen ? "bg-surface-muted outline-3 outline-primary" : ""}`}
                >
                  <span id={`${id}-when-value`} className="min-w-0 flex-1 truncate">
                    {whenText(draft) ?? tf.anyWhen}
                  </span>
                  <ChevronDownIcon className="size-5 shrink-0 text-ink-muted" />
                </button>
              </div>
            </div>

            {pickingWhen && (
              <DateTimePicker
                id={`${id}-picker`}
                teachers={filterTeachers(teachers, { ...draft, day: null, start: null }, now)}
                minutes={minutes}
                now={now}
                today={today}
                value={draft}
                onChange={change}
                onClose={() => {
                  setPickingWhen(false);
                  whenButton.current?.focus();
                }}
              />
            )}

            <div className="flex flex-col gap-2 border-t border-line pt-5 sm:flex-row sm:items-center">
              <p
                aria-live="polite"
                className="flex-1 text-sm leading-[22px] font-medium text-ink-muted"
              >
                {plural(locale, count, tf.matches)}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row-reverse">
                <Button disabled={count === 0} onClick={show}>
                  {plural(locale, count, tf.show)}
                </Button>
                <Button variant="ghost" onClick={clearAll}>
                  {tf.clearAll}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

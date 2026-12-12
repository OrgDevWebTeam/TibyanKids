import { Button, TextField } from "@tibyan/ui";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { CheckIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import {
  type ExperienceDraft,
  type Problem,
  type QualificationDraft,
  SUBJECTS,
  type Subject,
  checkExperience,
  checkQualification,
  isClean,
  toExperience,
  toQualification,
} from "@/features/teacher/profile-edit";
import { useI18n } from "@/i18n/locale-data";
import { type Experience, PROFILE_LIMITS, type Qualification } from "@/lib/api/teacher-profile";

// The forms inside the teacher's profile (Figma "tibyan v2", 1 · Profile, Edit): the experience
// and qualification forms open in place, in their card, and the subject chips. A form's Save only
// changes the list on the page; Save changes at the top sends the profile.

/**
 * An item form: radius/xl, 24px around, 16px between, on bg/sunken at 80%, with its H6 title,
 * then Cancel (ghost) and Save (primary), 16px apart.
 */
function ItemForm({
  title,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);

  // The form opens on a click, so its first field takes the focus.
  useEffect(() => formRef.current?.querySelector("input")?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form
      ref={formRef}
      noValidate
      aria-labelledby={id}
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-button bg-[color-mix(in_srgb,var(--tibyan-surface-muted)_80%,transparent)] p-4 sm:p-6"
    >
      <h3 id={id} className="leading-[22px] font-bold text-ink">
        {title}
      </h3>
      {children}
      <div className="flex flex-wrap gap-4">
        <Button variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button type="submit">{t.save}</Button>
      </div>
    </form>
  );
}

/** The words for a field's problem. */
function useProblemText() {
  const { dict } = useI18n();
  const t = dict.teacher.profile.problems;
  return (problem: Problem | undefined, month = false) => {
    if (!problem) return undefined;
    if (problem === "required") return month ? t.chooseMonth : t.required;
    return t[problem];
  };
}

/** Add or edit an experience: job title, start and end months, still teaching, place. */
export function ExperienceForm({
  title,
  draft,
  onChange,
  onCancel,
  onSave,
}: {
  title: string;
  draft: ExperienceDraft;
  onChange: (draft: ExperienceDraft) => void;
  onCancel: () => void;
  onSave: (item: Experience) => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const id = useId();
  const problemText = useProblemText();
  // Problems show once the teacher tries to save, then follow each change.
  const [tried, setTried] = useState(false);
  const problems = tried ? checkExperience(draft) : {};
  const set = (change: Partial<ExperienceDraft>) => onChange({ ...draft, ...change });

  function submit() {
    setTried(true);
    const found = checkExperience(draft);
    if (!isClean(found)) {
      const first = (["title", "from", "to", "place"] as const).find((key) => found[key]);
      if (first) document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    onSave(toExperience(draft));
  }

  return (
    <ItemForm title={title} onSubmit={submit} onCancel={onCancel}>
      <TextField
        id={`${id}-title`}
        label={t.jobTitle}
        required
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.title}
        error={problemText(problems.title)}
        onChange={(event) => set({ title: event.target.value })}
      />
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-6">
        <TextField
          id={`${id}-from`}
          type="month"
          label={t.startDate}
          hint={t.monthHint}
          required
          dir="ltr"
          placeholder="YYYY-MM"
          max={draft.current || !draft.to ? undefined : draft.to}
          value={draft.from}
          error={problemText(problems.from, true)}
          onChange={(event) => set({ from: event.target.value })}
        />
        <TextField
          id={`${id}-to`}
          // Still teaching: the end date waits, empty, with "Present" in it.
          type={draft.current ? "text" : "month"}
          label={t.endDate}
          hint={t.monthHint}
          required={!draft.current}
          disabled={draft.current}
          dir={draft.current ? "auto" : "ltr"}
          placeholder={draft.current ? t.present : "YYYY-MM"}
          min={draft.from || undefined}
          value={draft.current ? "" : draft.to}
          error={problemText(problems.to, true)}
          onChange={(event) => set({ to: event.target.value })}
        />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start leading-6 font-bold text-ink">
        <span className="relative grid size-6 shrink-0">
          <input
            type="checkbox"
            checked={draft.current}
            onChange={(event) => set({ current: event.target.checked })}
            className={`peer size-6 cursor-pointer appearance-none rounded-lg border-2 border-control bg-surface checked:border-primary checked:bg-primary hover:border-control-hover ${FOCUS_RING}`}
          />
          <CheckIcon className="pointer-events-none absolute inset-0 m-auto size-4 text-on-primary opacity-0 peer-checked:opacity-100" />
        </span>
        {t.stillHere}
      </label>
      <TextField
        id={`${id}-place`}
        label={t.place}
        required
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.place}
        error={problemText(problems.place)}
        onChange={(event) => set({ place: event.target.value })}
      />
    </ItemForm>
  );
}

/** Add or edit a qualification: its name and the institution. */
export function QualificationForm({
  title,
  draft,
  onChange,
  onCancel,
  onSave,
}: {
  title: string;
  draft: QualificationDraft;
  onChange: (draft: QualificationDraft) => void;
  onCancel: () => void;
  onSave: (item: Qualification) => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const id = useId();
  const problemText = useProblemText();
  const [tried, setTried] = useState(false);
  const problems = tried ? checkQualification(draft) : {};

  function submit() {
    setTried(true);
    const found = checkQualification(draft);
    if (!isClean(found)) {
      const first = (["name", "institution"] as const).find((key) => found[key]);
      if (first) document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    onSave(toQualification(draft));
  }

  return (
    <ItemForm title={title} onSubmit={submit} onCancel={onCancel}>
      <TextField
        id={`${id}-name`}
        label={t.qualificationName}
        required
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.name}
        error={problemText(problems.name)}
        onChange={(event) => onChange({ ...draft, name: event.target.value })}
      />
      <TextField
        id={`${id}-institution`}
        label={t.institution}
        required
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.institution}
        error={problemText(problems.institution)}
        onChange={(event) => onChange({ ...draft, institution: event.target.value })}
      />
    </ItemForm>
  );
}

/**
 * Teaching subjects: choice chips (radius/full, 2px border, 16px across, 8px apart). A chosen
 * chip shows a check, the selected border and the secondary fill together, never colour alone.
 */
export function SubjectChips({
  label,
  chosen,
  onToggle,
}: {
  label: string;
  chosen: Subject[];
  onToggle: (subject: Subject) => void;
}) {
  const { dict } = useI18n();
  const helpId = useId();
  return (
    <fieldset aria-describedby={helpId} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 leading-6 font-bold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {SUBJECTS.map((subject) => {
          const on = chosen.includes(subject);
          return (
            <button
              key={subject}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(subject)}
              className={`inline-flex min-h-control items-center gap-1.5 rounded-full border-2 px-4 py-2 leading-6 font-bold ${
                on
                  ? "border-primary bg-secondary text-on-secondary"
                  : "border-control bg-surface text-ink hover:border-control-hover"
              } ${FOCUS_RING}`}
            >
              {on && <CheckIcon className="size-5 shrink-0" />}
              {dict.teacher.profile.subjects[subject]}
            </button>
          );
        })}
      </div>
      <p id={helpId} className="text-sm leading-5 text-ink-muted">
        {dict.teacher.profile.subjectsHelp}
      </p>
    </fieldset>
  );
}

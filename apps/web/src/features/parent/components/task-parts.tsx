import { AlertBanner, Button } from "@tibyan/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Locale } from "@/shared/i18n/config";
import { formatTemplate } from "@/shared/i18n/format";
import type { Dictionary } from "@/shared/i18n/locale-data";
import {
  type FamilyMission,
  type MissionStory,
  NOTE_MAX_LENGTH,
  type Observation,
} from "@/shared/api/missions-api";
import type { AddNoteResult } from "@/features/parent/hooks/use-child-missions";
import {
  type GlyphProps,
  ClockGlyph,
  SparklesGlyph,
  BellGlyph,
  PencilGlyph,
  ZapGlyph,
  CheckGlyph,
} from "./task-glyphs";

// The design's family task (Figma "Parent Dashboard"): PD/Family task card on Family Tasks, and
// the shorter rows of Today's tasks and Pending observations on the dashboard home. Both carry
// PD/Observation (P03): "How did it go?" with three one-tap answers and an optional note.

export type Text = Dictionary["familyTasks"];

/** The note's counter in the design (PD/Observation, Note=Open: "0 / 200"); the API takes more. */
export const NOTE_LIMIT = Math.min(200, NOTE_MAX_LENGTH);

const CHOICE_GLYPHS: Record<Observation, (props: GlyphProps) => ReactNode> = {
  independent: SparklesGlyph,
  reminder: BellGlyph,
  not_observed: ClockGlyph,
};

// Tag text: Badge, 14/14 ExtraBold.
const CHIP =
  "inline-flex items-center gap-1 rounded-full px-3 py-1 text-caption leading-none font-extrabold";

/** The status tag: Open (zap), Done (check, success) or Ended. */
export function StatusChip({
  t,
  status,
  short,
}: {
  t: Text;
  status: FamilyMission["status"];
  short?: boolean;
}) {
  if (status === "pending") {
    return (
      <span className={`${CHIP} bg-secondary text-on-secondary`}>
        {!short && <ZapGlyph />}
        {short ? t.now : t.status.pending}
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className={`${CHIP} bg-success-tint text-success`}>
        <CheckGlyph />
        {t.status.completed}
      </span>
    );
  }
  return <span className={`${CHIP} bg-surface-muted text-ink-muted`}>{t.status.expired}</span>;
}

/** One answer of "How did it go?", as a pill; a radio button underneath, for keyboards. */
export function Choice({
  name,
  value,
  label,
  checked,
  disabled,
  onChange,
}: {
  name: string;
  value: Observation;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (value: Observation) => void;
}) {
  const Icon = CHOICE_GLYPHS[value];
  return (
    <label className="relative inline-flex max-sm:w-full">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange?.(value)}
        className="peer sr-only"
      />
      {/* Option: 44px, 1px border/default; on hover ghostHover and border/strong; pressed, a 2px
          selected border on secondaryPressed; chosen, the selected border (no check in the Family
          Tasks frames). Full width on phones. */}
      <span
        className={[
          "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 leading-6 font-bold max-sm:w-full",
          "transition-colors peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2",
          "peer-focus-visible:outline-focus",
          checked
            ? "border-primary bg-secondary text-on-secondary ring-1 ring-primary"
            : "border-[var(--tibyan-border)] bg-surface text-ink",
          disabled ? "" : "cursor-pointer active:border-primary active:bg-secondary-hover",
          disabled ? "" : "active:ring-1 active:ring-primary",
          disabled || checked ? "" : "hover:border-control hover:bg-background",
        ].join(" ")}
      >
        <Icon className="size-5 text-link" />
        {label}
      </span>
    </label>
  );
}

/** Marks a suggestion done; resolves to whether it was saved. */
export type FinishSuggestion = (mission: FamilyMission) => Promise<boolean>;

type NoteBoxProps = {
  t: Text;
  locale: Locale;
  id: string;
  note: string;
  tooLong: boolean;
  disabled?: boolean;
  onChange: (note: string) => void;
};

/** Note field: the label and "Optional", the 120px box, then the count. */
export function NoteBox({ t, locale, id, note, tooLong, disabled, onChange }: NoteBoxProps) {
  const box = useRef<HTMLTextAreaElement>(null);

  // "Add a note" gives way to this box, so the cursor goes there (Note box · Focus).
  useEffect(() => box.current?.focus(), []);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`${id}-note`} className="text-sm leading-6 font-bold text-ink">
          {t.noteLabel}
        </label>
        <span className="text-sm leading-6 font-bold text-ink-muted">{t.optional}</span>
      </div>
      <textarea
        ref={box}
        id={`${id}-note`}
        value={note}
        dir="auto"
        disabled={disabled}
        placeholder={t.notePlaceholder}
        aria-invalid={tooLong || undefined}
        aria-describedby={`${id}-note-count${tooLong ? ` ${id}-note-error` : ""}`}
        onChange={(event) => onChange(event.target.value)}
        className="h-30 resize-none rounded-xl border-2 border-control bg-surface p-4 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover focus:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[invalid=true]:border-danger"
      />
      <p
        id={`${id}-note-count`}
        className={`text-end text-xs leading-5 font-medium ${tooLong ? "text-danger" : "text-ink-muted"}`}
      >
        {/* "0 / 200" reads the same way in Arabic. */}
        <span dir="ltr">
          {formatTemplate(locale, t.noteCount, { count: note.trim().length, max: NOTE_LIMIT })}
        </span>
      </p>
      {tooLong && (
        <p id={`${id}-note-error`} className="text-caption font-medium text-danger">
          {formatTemplate(locale, t.noteTooLong, { max: NOTE_LIMIT })}
        </p>
      )}
    </div>
  );
}

export function AddNoteButton({ t, onClick }: { t: Text; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-8 items-center gap-2 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-[3px] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <PencilGlyph />
      {t.addNote}
    </button>
  );
}

type LateNoteProps = {
  t: Text;
  locale: Locale;
  id: string;
  onSave: (note: string) => Promise<AddNoteResult>;
};

/** "Add a note" on a done task (the designer, 14/12: for 24 hours after the answer), sent once. */
export function LateNote({ t, locale, id, onSave }: LateNoteProps) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "saving" | Exclude<AddNoteResult, "saved">>("idle");
  const tooLong = note.trim().length > NOTE_LIMIT;

  // Once saved, the card shows the note instead of this.
  async function save() {
    const text = note.trim();
    if (!text || tooLong || state === "saving") return;
    setState("saving");
    const result = await onSave(text);
    setState(result === "saved" ? "idle" : result);
  }

  if (state === "closed") return <AlertBanner tone="danger">{t.noteClosed}</AlertBanner>;
  if (!open) return <AddNoteButton t={t} onClick={() => setOpen(true)} />;
  return (
    <>
      <NoteBox
        t={t}
        locale={locale}
        id={id}
        note={note}
        tooLong={tooLong}
        disabled={state === "saving"}
        onChange={setNote}
      />
      {state === "failed" && <AlertBanner tone="danger">{t.noteFailed}</AlertBanner>}
      <Button
        className="self-start"
        loading={state === "saving"}
        disabled={!note.trim() || tooLong}
        onClick={() => void save()}
      >
        {state === "saving" ? t.saving : t.saveNote}
      </Button>
    </>
  );
}

/** In place of "How did it go?": a linked task is done by the child's lesson, never by the parent. */
export function LinkedNote({
  t,
  locale,
  mission,
}: {
  t: Text;
  locale: Locale;
  mission: FamilyMission;
}) {
  const { link, status } = mission;
  if (!link) return null;
  const title = (locale === "ar" && link.title?.ar) || link.title?.en;
  const what = title
    ? `“${title}”`
    : link.planet === "quran"
      ? t.linked.quran
      : link.planet === "arabic"
        ? t.linked.arabic
        : t.linked.lesson;
  const line = status === "completed" ? t.linked.done : t.linked.open;
  return (
    <p className="text-sm leading-[22px] font-medium text-ink-muted">
      {line.replace("{what}", what)}
    </p>
  );
}

/** Over the title of a family task, which is suggested to the parent. */
export const SuggestionLine = ({ t }: { t: Text }) => (
  <span className="text-caption font-bold text-link">{t.suggestion.label}</span>
);

/** Under a story's task: the story, and what its author says to the parents about it. */
export function StoryNote({ t, locale, story }: { t: Text; locale: Locale; story: MissionStory }) {
  const inLocale = (words: { en: string; ar: string | null }) =>
    (locale === "ar" && words.ar) || words.en;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm leading-[22px] font-bold text-ink-muted">
        {t.aboutStory.replace("{title}", `\u2068${inLocale(story.title)}\u2069`)}
      </p>
      {story.notes.map((note, index) => (
        <p
          key={index}
          dir="auto"
          className="text-start text-sm leading-[22px] font-medium text-ink"
        >
          {inLocale(note)}
        </p>
      ))}
    </div>
  );
}

/** In place of "How did it go?": the parent did it themselves, so one button says so. */
export function SuggestionDone({
  t,
  mission,
  onFinish,
}: {
  t: Text;
  mission: FamilyMission;
  onFinish?: FinishSuggestion;
}) {
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  if (mission.status !== "pending" || !onFinish) return null;

  async function finish() {
    if (state === "saving") return;
    setState("saving");
    setState((await onFinish?.(mission)) ? "idle" : "failed");
  }

  return (
    <>
      {state === "failed" && <AlertBanner tone="danger">{t.suggestion.failed}</AlertBanner>}
      <Button className="self-start" loading={state === "saving"} onClick={() => void finish()}>
        {state === "saving" ? t.saving : t.suggestion.done}
      </Button>
    </>
  );
}

/** Whose task it is, when the family has several children. */
export const nameLine = (t: Text, name: string | undefined) =>
  name && t.forChild.replace("{child}", `\u2068${name}\u2069`);

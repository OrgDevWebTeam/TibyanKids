import { AlertBanner, Button } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { type Locale } from "@/shared/i18n/config";
import { formatTemplate } from "@/shared/i18n/format";
import { type Dictionary } from "@/shared/i18n/locale-data";
import {
  canAddNote,
  type FamilyMission,
  type MissionStory,
  missionWords,
  NOTE_MAX_LENGTH,
  type Observation,
  OBSERVATIONS,
} from "@/shared/api/missions-api";
import { type AddNoteResult } from "@/features/parent/hooks/use-child-missions";

// The design's family task (Figma "Parent Dashboard"): PD/Family task card on Family Tasks, and
// the shorter rows of Today's tasks and Pending observations on the dashboard home. Both carry
// PD/Observation (P03): "How did it go?" with three one-tap answers and an optional note.

type Text = Dictionary["familyTasks"];

/** The note's counter in the design (PD/Observation, Note=Open: "0 / 200"); the API takes more. */
const NOTE_LIMIT = Math.min(200, NOTE_MAX_LENGTH);

function Glyph({ children, className = "size-4" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

type GlyphProps = { className?: string };

const ClockGlyph = ({ className }: GlyphProps) => (
  <Glyph className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </Glyph>
);

const SparklesGlyph = ({ className }: GlyphProps) => (
  <Glyph className={className}>
    <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
  </Glyph>
);

const BellGlyph = ({ className }: GlyphProps) => (
  <Glyph className={className}>
    <path d="M10.268 21a2 2 0 0 0 3.464 0" />
    <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
  </Glyph>
);

const PencilGlyph = ({ className }: GlyphProps) => (
  <Glyph className={className}>
    <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
  </Glyph>
);

const ZapGlyph = ({ className }: GlyphProps) => (
  <Glyph className={className}>
    <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
  </Glyph>
);

const CheckGlyph = ({ className }: GlyphProps) => (
  <Glyph className={className}>
    <path d="M20 6 9 17l-5-5" />
  </Glyph>
);

const CircleCheckGlyph = ({ className }: GlyphProps) => (
  <Glyph className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="m9 12 2 2 4-4" />
  </Glyph>
);

const CHOICE_GLYPHS: Record<Observation, (props: GlyphProps) => ReactNode> = {
  independent: SparklesGlyph,
  reminder: BellGlyph,
  not_observed: ClockGlyph,
};

// Tag text: Badge, 14/14 ExtraBold.
const CHIP =
  "inline-flex items-center gap-1 rounded-full px-3 py-1 text-caption leading-none font-extrabold";

/** The status tag: Open (zap), Done (check, success) or Ended. */
function StatusChip({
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
function Choice({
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
type FinishSuggestion = (mission: FamilyMission) => Promise<boolean>;

type Answer = { status: Observation; note?: string; clientObservationId: string };

type ObserveProps = {
  t: Text;
  mission: FamilyMission;
  /** Saves the observation; resolves to whether it was saved. */
  onObserve: (mission: FamilyMission, answer: Answer) => Promise<boolean>;
  onFinish?: FinishSuggestion;
};

/** The answer being given, its note and saving, shared by the card and the row. */
function useObservation({ mission, onObserve }: Omit<ObserveProps, "t">) {
  const [choice, setChoice] = useState<Observation | undefined>(mission.observation?.status);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "failed" | "missing">("idle");
  // One id per answer, kept across retries, so a repeated request saves only once.
  const answerId = useRef<string>(undefined);
  const noteTooLong = note.trim().length > NOTE_LIMIT;

  async function save(status: Observation | undefined) {
    if (state === "saving") return;
    if (!status) return setState("missing");
    if (noteTooLong) return;
    answerId.current ??= crypto.randomUUID();
    setState("saving");
    const saved = await onObserve(mission, {
      status,
      note: note.trim() || undefined,
      clientObservationId: answerId.current,
    });
    setState(saved ? "idle" : "failed");
  }

  return {
    choice,
    setChoice,
    noteOpen,
    setNoteOpen,
    note,
    setNote,
    state,
    setState,
    noteTooLong,
    save,
  };
}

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
function NoteBox({ t, locale, id, note, tooLong, disabled, onChange }: NoteBoxProps) {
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

function AddNoteButton({ t, onClick }: { t: Text; onClick: () => void }) {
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
function LateNote({ t, locale, id, onSave }: LateNoteProps) {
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
function LinkedNote({ t, locale, mission }: { t: Text; locale: Locale; mission: FamilyMission }) {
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
const SuggestionLine = ({ t }: { t: Text }) => (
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
function SuggestionDone({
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
const nameLine = (t: Text, name: string | undefined) =>
  name && t.forChild.replace("{child}", `\u2068${name}\u2069`);

type ObservationFieldsProps = {
  t: Text;
  locale: Locale;
  id: string;
  isOpen: boolean;
  observation: ReturnType<typeof useObservation>;
  /** One tap saves (the dashboard's rows); otherwise "Confirm task" does. */
  saveOnTap?: boolean;
};

function ObservationFields({
  t,
  locale,
  id,
  isOpen,
  observation: o,
  saveOnTap,
}: ObservationFieldsProps) {
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        {/* Floated, so the legend lays out like any row: the question, and the hint across. */}
        <legend className="float-start flex w-full items-center justify-between gap-2">
          <span className="leading-6 font-bold text-ink">{t.howDidItGo}</span>
          {isOpen && <span className="text-caption text-ink-muted">{t.oneTap}</span>}
        </legend>
        <div className="clear-both flex flex-wrap gap-2 max-sm:flex-col">
          {OBSERVATIONS.map((value) => (
            <Choice
              key={value}
              name={`${id}-observation`}
              value={value}
              label={t.choices[value]}
              checked={o.choice === value}
              disabled={!isOpen || o.state === "saving"}
              onChange={(next) => {
                o.setChoice(next);
                if (saveOnTap) void o.save(next);
                else if (o.state === "missing") o.setState("idle");
              }}
            />
          ))}
        </div>
        {o.state === "missing" && (
          <p role="alert" className="text-caption font-medium text-danger">
            {t.chooseFirst}
          </p>
        )}
      </fieldset>

      {isOpen &&
        (o.noteOpen ? (
          <NoteBox
            t={t}
            locale={locale}
            id={id}
            note={o.note}
            tooLong={o.noteTooLong}
            onChange={o.setNote}
          />
        ) : (
          <AddNoteButton t={t} onClick={() => o.setNoteOpen(true)} />
        ))}

      {o.state === "failed" && <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>}
    </>
  );
}

type TaskCardProps = ObserveProps & {
  locale: Locale;
  /** Adds the one note a done task still takes, for 24 hours after the answer. */
  onAddNote?: (mission: FamilyMission, note: string) => Promise<AddNoteResult>;
  /** Shown when the family has several children. */
  childName?: string;
  /** The title's heading level, so the page outline stays correct (h3 by default). */
  headingLevel?: 3 | 4;
};

/** PD/Family task card: the time chip, status, title, the parent tip and the observation. */
export function TaskCard({
  t,
  locale,
  mission,
  onObserve,
  onFinish,
  onAddNote,
  childName,
  headingLevel = 3,
}: TaskCardProps) {
  const id = useId();
  const Heading = `h${headingLevel}` as const;
  const observation = useObservation({ mission, onObserve });
  const isOpen = mission.status === "pending";
  const notes = [mission.observation?.note, mission.additionalNote].filter(Boolean);
  const words = missionWords(mission, locale);
  const tip = mission.description !== words.task && mission.description;

  return (
    <article
      aria-labelledby={`${id}-title`}
      className={[
        "flex flex-col gap-4 rounded-button bg-surface p-6",
        // Open: border/selected and Elevation/2; otherwise border/subtle and Elevation/1.
        isOpen
          ? "border-2 border-primary shadow-[0_4px_12px_-2px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]"
          : "border border-line shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]",
      ].join(" ")}
    >
      {/* The title with the status beside it; no time chip, as in the design (Osama, 14/12). The
          task's own words may be in another language than the page, so they keep theirs. */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {childName && (
            <span className="text-caption font-bold text-link">{nameLine(t, childName)}</span>
          )}
          {mission.forParent && <SuggestionLine t={t} />}
          <Heading
            id={`${id}-title`}
            dir="auto"
            className="text-start text-lg leading-6 font-bold text-ink"
          >
            {words.title}
          </Heading>
        </div>
        <StatusChip t={t} status={mission.status} />
      </div>
      {words.task && (
        <p dir="auto" className="text-start leading-6 font-medium text-ink">
          {words.task}
        </p>
      )}
      {mission.story && <StoryNote t={t} locale={locale} story={mission.story} />}
      {tip && (
        <div className="flex gap-2 rounded-2xl bg-secondary/60 p-3">
          <SparklesGlyph className="mt-1 size-4 text-link" />
          <div className="flex min-w-0 flex-col">
            <span className="leading-6 font-bold text-link">{t.parentTip}</span>
            <p dir="auto" className="text-start text-sm leading-[22px] font-medium text-ink">
              {tip}
            </p>
          </div>
        </div>
      )}

      {mission.status === "expired" && !mission.observation ? (
        <p className="text-ink-muted">{t.endedBody}</p>
      ) : mission.forParent ? (
        <SuggestionDone t={t} mission={mission} onFinish={onFinish} />
      ) : mission.link ? (
        <LinkedNote t={t} locale={locale} mission={mission} />
      ) : (
        <ObservationFields
          t={t}
          locale={locale}
          id={id}
          isOpen={isOpen}
          observation={observation}
        />
      )}

      {!isOpen && notes.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-caption font-bold text-ink-muted">{t.yourNote}</span>
          {notes.map((note, index) => (
            <p key={index} dir="auto" className="text-start text-ink">
              {note}
            </p>
          ))}
        </div>
      )}

      {onAddNote && canAddNote(mission, new Date()) && (
        <LateNote t={t} locale={locale} id={id} onSave={(note) => onAddNote(mission, note)} />
      )}

      {isOpen && !mission.link && !mission.forParent && (
        <Button
          className="self-start"
          loading={observation.state === "saving"}
          onClick={() => void observation.save(observation.choice)}
        >
          {observation.state === "saving" ? t.saving : t.confirm}
        </Button>
      )}
    </article>
  );
}

type TaskRowProps = ObserveProps & {
  locale: Locale;
  /** The line under the title: the domain, and for a done task the answer, or the day. */
  meta: string;
  headingLevel?: 3 | 4;
  /** Shown when the family has several children. */
  childName?: string;
  /**
   * Family Tasks' Pending observations: a clock by the title, then the observation, with no frame,
   * status or tip.
   */
  plain?: boolean;
};

/**
 * A task on the dashboard home (Today's tasks and Pending observations): a short row when done,
 * and the open task with its tip and the one-tap observation (no confirm button in the design).
 */
export function TaskRow({
  t,
  locale,
  mission,
  onObserve,
  onFinish,
  meta,
  headingLevel = 4,
  childName,
  plain,
}: TaskRowProps) {
  const id = useId();
  const Heading = `h${headingLevel}` as const;
  const observation = useObservation({ mission, onObserve });
  const isOpen = mission.status === "pending";
  const words = missionWords(mission, locale);
  const says = isOpen && (
    <>
      {words.task && (
        <p dir="auto" className="text-start text-sm leading-[22px] font-medium text-ink">
          {words.task}
        </p>
      )}
      {mission.story && <StoryNote t={t} locale={locale} story={mission.story} />}
    </>
  );

  const title = (
    <div className="flex min-w-0 flex-1 flex-col">
      {mission.forParent && <SuggestionLine t={t} />}
      <Heading id={`${id}-title`} dir="auto" className="text-start leading-6 font-bold text-ink">
        {words.title}
      </Heading>
      <span className="text-caption text-ink-muted">
        {[nameLine(t, childName), meta].filter(Boolean).join(" · ")}
      </span>
    </div>
  );

  if (plain && isOpen) {
    return (
      <article aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <ClockGlyph className="mt-0.5 size-5 text-link" />
          {title}
        </div>
        {says}
        {mission.link ? (
          <LinkedNote t={t} locale={locale} mission={mission} />
        ) : (
          <ObservationFields
            t={t}
            locale={locale}
            id={id}
            isOpen
            observation={observation}
            saveOnTap
          />
        )}
      </article>
    );
  }

  if (!isOpen) {
    return (
      <article aria-labelledby={`${id}-title`} className="flex items-center gap-3 rounded-2xl p-3">
        <CircleCheckGlyph
          className={`size-5 ${mission.status === "completed" ? "text-success" : "text-ink-muted"}`}
        />
        {title}
        <StatusChip t={t} status={mission.status} />
      </article>
    );
  }

  return (
    <article
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3 rounded-2xl border-2 border-primary bg-background p-4"
    >
      <div className="flex items-start gap-2">
        <ZapGlyph className="mt-0.5 size-5 text-link" />
        {title}
        <StatusChip t={t} status={mission.status} short />
      </div>
      {says}
      {mission.description && mission.description !== words.task && (
        <p className="flex gap-2 text-caption text-ink-muted">
          <SparklesGlyph className="mt-0.5 size-4 text-link" />
          <span dir="auto" className="text-start">
            {formatTip(t.tip, mission.description)}
          </span>
        </p>
      )}
      {mission.forParent ? (
        <SuggestionDone t={t} mission={mission} onFinish={onFinish} />
      ) : mission.link ? (
        <LinkedNote t={t} locale={locale} mission={mission} />
      ) : (
        <ObservationFields
          t={t}
          locale={locale}
          id={id}
          isOpen
          observation={observation}
          saveOnTap
        />
      )}
    </article>
  );
}

/** "Tip: {tip}", with the tip's own words. */
function formatTip(template: string, tip: string): string {
  return template.replace("{tip}", tip);
}

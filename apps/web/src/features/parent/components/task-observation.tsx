import { AlertBanner } from "@tibyan/ui";
import { useRef, useState } from "react";
import type { Locale } from "@/shared/i18n/config";
import { type FamilyMission, type Observation, OBSERVATIONS } from "@/shared/api/missions-api";
import {
  type Text,
  NOTE_LIMIT,
  Choice,
  type FinishSuggestion,
  NoteBox,
  AddNoteButton,
} from "./task-parts";

type Answer = { status: Observation; note?: string; clientObservationId: string };

export type ObserveProps = {
  t: Text;
  mission: FamilyMission;
  /** Saves the observation; resolves to whether it was saved. */
  onObserve: (mission: FamilyMission, answer: Answer) => Promise<boolean>;
  onFinish?: FinishSuggestion;
};

/** The answer being given, its note and saving, shared by the card and the row. */
export function useObservation({ mission, onObserve }: Omit<ObserveProps, "t">) {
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

type ObservationFieldsProps = {
  t: Text;
  locale: Locale;
  id: string;
  isOpen: boolean;
  observation: ReturnType<typeof useObservation>;
  /** One tap saves (the dashboard's rows); otherwise "Confirm task" does. */
  saveOnTap?: boolean;
};

/** What the parent saw while the task was done. */
export function ObservationFields({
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

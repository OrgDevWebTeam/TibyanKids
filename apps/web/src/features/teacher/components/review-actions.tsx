import { AlertBanner, Button, Dialog, SelectField, TextField } from "@tibyan/ui";
import { useEffect, useId, useState } from "react";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, isolate } from "@/shared/utils/session-format";
import {
  type DecideResult,
  type NoteDecision,
  type NoteDetail,
  decideNote,
} from "@/features/teacher/api/notes-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { NOTE_MAX } from "./recitation-notes";

const REASONS = ["noise", "quiet", "cut", "otherAyah", "unplayable"] as const;
export type Reason = (typeof REASONS)[number];

/** Reviewed, Needs practice, or Cannot assess (with its dialog); Mark as noted with no recording. */
export function ReviewActions({
  note,
  childName,
  comment,
  voice,
  recording,
  assessing: openWith,
  onAssessing,
  onSent,
}: {
  note: NoteDetail;
  childName: string;
  comment: string;
  voice: Blob | undefined;
  /** The microphone is on: nothing is sent until it is stopped. */
  recording: boolean;
  /** The Cannot assess dialog is open, with this reason first; null: closed. */
  assessing: Reason | null;
  onAssessing: (reason: Reason | null) => void;
  onSent: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.recitation;
  const formId = useId();
  const [busy, setBusy] = useState<NoteDecision>();
  const [problem, setProblem] = useState<Exclude<DecideResult, "sent">>();
  const assessing = openWith !== null;
  const setAssessing = (open: boolean) => onAssessing(open ? "noise" : null);
  const [reason, setReason] = useState<Reason>("noise");
  // Each opening starts with the reason it was opened for
  useEffect(() => {
    if (openWith) setReason(openWith);
  }, [openWith]);
  const [childNote, setChildNote] = useState("");
  const offers = (decision: NoteDecision) => note.decisions.includes(decision);

  async function send(decision: NoteDecision, text?: string) {
    const session = getSession();
    if (session.status !== "signed-in" || busy || recording) return;
    setBusy(decision);
    setProblem(undefined);
    const result = await decideNote(session.token, note.id, decision, text, voice);
    setBusy(undefined);
    if (result === "sent") {
      setAssessing(false);
      onSent();
      return;
    }
    setAssessing(false);
    setProblem(result);
  }

  const reasons = { ...t.assess.reasons, ...(note.reading ? t.assess.readingReasons : {}) };
  // The reason and the teacher's words go to the parent as one note.
  const assessNote = [reasons[reason], childNote.trim()].filter(Boolean).join(". ");
  const closed = problem === "already-closed";

  return (
    <section aria-label={t.actionsLabel} className={TEACHER_CARD}>
      {problem && (
        <AlertBanner tone={closed ? "info" : "danger"}>
          {closed ? t.alreadyClosed : t.sendFailed}
        </AlertBanner>
      )}
      {offers("noted") ? (
        <div className="flex justify-end">
          <Button
            onClick={() => void send("noted")}
            loading={busy === "noted"}
            disabled={closed}
            className="w-full sm:w-auto"
          >
            {t.markNoted}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {offers("correct") && (
            <Button
              onClick={() => void send("correct", comment)}
              loading={busy === "correct"}
              disabled={closed || recording || (busy !== undefined && busy !== "correct")}
              className="order-1 w-full sm:order-3 sm:w-auto"
            >
              {t.markReviewed}
            </Button>
          )}
          {offers("needs_practice") && (
            <Button
              variant="secondary"
              onClick={() => void send("needs_practice", comment)}
              loading={busy === "needs_practice"}
              disabled={closed || recording || (busy !== undefined && busy !== "needs_practice")}
              className="order-2 w-full sm:w-auto"
            >
              {t.markPractice}
            </Button>
          )}
          {offers("poor_audio") && (
            <Button
              variant="ghost"
              onClick={() => setAssessing(true)}
              disabled={closed || recording || busy !== undefined}
              className="order-3 w-full sm:order-first sm:me-auto sm:w-auto"
            >
              {t.cannotAssess}
            </Button>
          )}
        </div>
      )}

      <Dialog
        open={assessing}
        onClose={() => {
          if (!busy) setAssessing(false);
        }}
        title={t.assess.title}
        closeLabel={t.close}
        actions={
          <>
            <Button variant="ghost" onClick={() => setAssessing(false)} disabled={Boolean(busy)}>
              {t.assess.cancel}
            </Button>
            <Button
              type="submit"
              form={formId}
              loading={busy === "poor_audio"}
              disabled={Boolean(busy)}
            >
              {t.assess.send}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send("poor_audio", assessNote);
          }}
        >
          <p className="leading-6 font-medium text-ink-muted">
            {fill(t.assess.body, { child: isolate(childName) })}
          </p>
          <SelectField
            id={`${formId}-reason`}
            label={t.assess.reason}
            value={reason}
            onChange={(event) => setReason(event.target.value as Reason)}
            options={REASONS.map((value) => ({ value, label: reasons[value] }))}
          />
          <TextField
            id={`${formId}-note`}
            label={t.assess.note}
            note={t.assess.optional}
            value={childNote}
            maxLength={NOTE_MAX - 60}
            onChange={(event) => setChildNote(event.target.value)}
          />
        </form>
      </Dialog>
    </section>
  );
}

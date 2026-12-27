import {
  AlertBanner,
  Button,
  Dialog,
  SelectField,
  Skeleton,
  StatusBadge,
  TextField,
} from "@tibyan/ui";
import { useCallback, useEffect, useId, useState } from "react";
import { Link, useLoaderData, useLocation } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { ArrowBackIcon } from "@/shared/components/dashboard-icons";
import { TeacherPlanets } from "@/features/teacher/components/teacher-planets";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { SuccessToast, TEACHER_CARD } from "@/shared/components/teacher-frame";
import { type Ayah, listAyat } from "@/shared/api/quran-api";
import { fill, isolate } from "@/shared/utils/session-format";
import {
  type FocusArea,
  focusAreas,
  lastAyahOf,
  surahName,
} from "@/features/teacher/utils/review-format";
import {
  type DecideResult,
  type NoteDecision,
  type NoteDetail,
  decideNote,
  getNote,
  repeatedErrorCodes,
} from "@/features/teacher/api/teacher-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  AiCard,
  FlagContentCard,
  LearningContextCard,
  ListenCard,
  NOTE_MAX,
  NoteCard,
  PriorAttemptsCard,
  SentNoteCard,
  levelLine,
} from "@/features/teacher/components/recitation-parts";
import { noteLine } from "@/features/teacher/utils/note-line";
import { VoiceRecorder } from "@/features/teacher/components/voice-recorder";

// Recitation review (Figma "Teacher dashboard", 11 · Recitation review). The teacher reads what
// the AI found in one recited ayah and decides (POST /teacher/notes/:id/decision), with a note
// the child's parent reads, or a voice they hear, or both. The child's recording plays when the note has one (only recordings a
// teacher reviews are kept, for 14 days).

type Data = { ayat: Ayah[] };

export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const ayat = await listAyat(session.token);
  return { ayat: ayat.ok ? ayat.data : [] };
}

/**
 * The recording chosen in the list, kept in the history entry (`location.state`), read fresh from
 * the API: another teacher may have reviewed it meanwhile. Undefined while it loads. `reload`
 * reads it again (after a decision).
 */
function useChosenNote(loaded: Data) {
  const noteId = (useLocation().state as { noteId?: string } | null)?.noteId;
  const [note, setNote] = useState<ApiResult<NoteDetail>>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const session = getSession();
    if (!noteId || session.status !== "signed-in") {
      setNote({ ok: false, error: { kind: "not-found" } });
      return;
    }
    let current = true;
    void getNote(session.token, noteId).then((result) => {
      if (current) setNote(result);
    });
    return () => {
      current = false;
    };
  }, [noteId, loaded, version]);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { note, reload };
}

/** The areas the child keeps making mistakes in, from their learner profile. */
function useFocusAreas(childId: string | undefined): FocusArea[] {
  const [focus, setFocus] = useState<FocusArea[]>([]);
  useEffect(() => {
    const session = getSession();
    if (!childId || session.status !== "signed-in") return;
    let current = true;
    void repeatedErrorCodes(session.token, childId).then((result) => {
      if (current && result.ok) setFocus(focusAreas(result.data));
    });
    return () => {
      current = false;
    };
  }, [childId]);
  return focus;
}

// The draft is kept in this tab only (sessionStorage), until the review is sent.
const DRAFT_PREFIX = "tibyan.recitation-draft.";

type Draft = { text: string; savedAt: string };

function readDraft(noteId: string): Draft | undefined {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(DRAFT_PREFIX + noteId) ?? "null");
    if (
      value &&
      typeof value === "object" &&
      "text" in value &&
      "savedAt" in value &&
      typeof value.text === "string" &&
      typeof value.savedAt === "string"
    ) {
      return { text: value.text.slice(0, NOTE_MAX), savedAt: value.savedAt };
    }
  } catch {
    // A draft that cannot be read is no draft.
  }
  return undefined;
}

function writeDraft(noteId: string, draft: Draft | undefined) {
  try {
    if (draft) sessionStorage.setItem(DRAFT_PREFIX + noteId, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_PREFIX + noteId);
  } catch {
    // Storage may be full or blocked; the note still goes with the review.
  }
}

/** The note being written, saved as a draft a moment after the teacher stops typing. */
function useDraft(noteId: string | undefined) {
  const [draft, setDraft] = useState<{ text: string; savedAt?: string; dirty?: boolean }>({
    text: "",
  });
  useEffect(() => {
    setDraft(noteId ? (readDraft(noteId) ?? { text: "" }) : { text: "" });
  }, [noteId]);
  useEffect(() => {
    if (!noteId || draft.savedAt || !draft.dirty) return;
    const timer = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      const kept = draft.text.trim() !== "";
      writeDraft(noteId, kept ? { text: draft.text, savedAt } : undefined);
      // An emptied note is no draft: the line goes back to "Draft saves automatically".
      setDraft((value) =>
        value.text === draft.text
          ? { ...value, dirty: false, savedAt: kept ? savedAt : undefined }
          : value,
      );
    }, 800);
    return () => window.clearTimeout(timer);
  }, [noteId, draft]);
  const change = (text: string) => setDraft({ text, dirty: true });
  const clear = () => {
    if (noteId) writeDraft(noteId, undefined);
    setDraft({ text: "" });
  };
  return { text: draft.text, savedAt: draft.savedAt, change, clear };
}

export function Component() {
  const loaded = useLoaderData<Data>();
  const { ayat } = loaded;
  const { note, reload } = useChosenNote(loaded);
  const { dict, locale } = useI18n();
  const t = dict.teacher.recitation;
  const item = note?.ok ? note.data : undefined;
  const focus = useFocusAreas(item?.childId ?? undefined);
  const draft = useDraft(item?.status === "open" ? item.id : undefined);
  // The voice for the parent: kept only until the review is sent or the page is left
  const [voice, setVoice] = useState<Blob>();
  const [recording, setRecording] = useState(false);
  const noteId = item?.id;
  useEffect(() => {
    setVoice(undefined);
    setRecording(false);
  }, [noteId]);
  // Review sent (for the child named) or Report sent, at the top of the page.
  const [toast, setToast] = useState<{ sentFor: string } | "report">();
  const closeToast = useCallback(() => setToast(undefined), []);
  // Cannot assess, open with this reason first (the player's "Request a new recording" too)
  const [assessing, setAssessing] = useState<Reason | null>(null);

  const back = (
    <Link
      to={`/${locale}/teacher/reviews${item?.status === "closed" ? "?tab=reviewed" : ""}`}
      className={`inline-flex items-center gap-2 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
    >
      <ArrowBackIcon className="size-5 shrink-0 rtl:-scale-x-100" />
      {t.back}
    </Link>
  );

  if (!note) {
    return (
      <>
        <PageTitle title={dict.teacher.reviews.title} />
        {back}
        <Skeleton className="h-64 w-full" />
      </>
    );
  }

  if (!note.ok || !item) {
    return (
      <>
        <PageTitle title={dict.teacher.reviews.title} />
        {back}
        {!note.ok && note.error.kind !== "not-found" ? (
          <LoadFailed />
        ) : (
          <AlertBanner tone="info">{t.gone}</AlertBanner>
        )}
      </>
    );
  }

  const name = item.child?.name ?? dict.teacher.reviews.someStudent;
  const child = isolate(name);
  // Null for an Arabic word or sentence
  const recited =
    item.surah !== null && item.ayah !== null ? { surah: item.surah, ayah: item.ayah } : null;
  const line = noteLine(dict.teacher.reviews, locale, ayat, item);
  const title = fill(t.title, { line, attempt: String(item.earlierAttempts.length + 1) });
  const text =
    item.reading?.text ?? ayat.find((a) => a.surah === item.surah && a.ayah === item.ayah)?.text;
  const level = recited && levelLine(t, recited.surah, item);
  const open = item.status === "open";

  return (
    <>
      <PageTitle title={title} />
      <TeacherPlanets page="recitation" />
      {/* Above the planets, which sit behind the cards. */}
      <div className="relative z-10 flex flex-col gap-6">
        {back}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-lg font-bold text-on-secondary lg:size-14"
            >
              {name.charAt(0)}
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="text-2xl leading-9 font-bold text-ink">{title}</h1>
              <p className="text-sm leading-5 font-medium text-ink-muted">
                {level ? fill(t.subtitle, { child, level }) : name}
              </p>
            </div>
          </div>
          <div className="shrink-0 self-start">
            <StatusBadge tone={open ? "warning" : "success"}>
              {open ? t.waiting : t.reviewed}
            </StatusBadge>
          </div>
        </header>

        {open && !item.child && (
          <AlertBanner tone="info" title={dict.teacher.reviews.shared}>
            <p className="leading-6 font-medium">{dict.teacher.reviews.sharedBody}</p>
          </AlertBanner>
        )}
        {open && item.aiDecision === "uncertain" && (
          <AlertBanner tone="warning" title={t.aiTitle}>
            <p className="leading-6 font-medium">
              {fill(item.reading ? t.aiReadingBody : t.aiBody, { child })}
            </p>
          </AlertBanner>
        )}

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_356px]">
          <div className="flex min-w-0 flex-col gap-6">
            <ListenCard
              ayahLine={line}
              text={text}
              recording={
                item.hasRecording
                  ? {
                      noteId: item.id,
                      childName: name,
                      // "Request a new recording" is Cannot assess, with its reason chosen
                      onAskAgain:
                        open && item.decisions.includes("poor_audio")
                          ? () => setAssessing("unplayable")
                          : undefined,
                    }
                  : undefined
              }
            />
            {item.hasRecording && <AiCard note={item} text={text} />}
            {open && item.hasRecording && (
              <NoteCard
                childName={name}
                text={draft.text}
                onChange={draft.change}
                savedAt={draft.savedAt}
              >
                <VoiceRecorder
                  key={item.id}
                  childName={name}
                  voice={voice}
                  onVoice={setVoice}
                  recording={recording}
                  onRecording={setRecording}
                />
              </NoteCard>
            )}
            {!open && (item.comment || item.voice) && <SentNoteCard note={item} />}
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <PriorAttemptsCard
              attempts={item.earlierAttempts}
              childName={name}
              ofReading={item.reading !== undefined}
            />
            {recited && (
              <QuranCards
                {...recited}
                ayat={ayat}
                level={levelLine(t, recited.surah, item, true)}
                focus={focus}
                canFlag={open}
                onReported={() => setToast("report")}
              />
            )}
          </div>
        </div>

        {open && (
          <ReviewActions
            note={item}
            childName={name}
            comment={draft.text}
            voice={voice}
            recording={recording}
            assessing={assessing}
            onAssessing={setAssessing}
            onSent={() => {
              draft.clear();
              setVoice(undefined);
              setToast({ sentFor: name });
              reload();
            }}
          />
        )}
      </div>
      {toast !== undefined && (
        <SuccessToast
          title={toast === "report" ? t.flag.sentTitle : t.sentTitle}
          body={
            toast === "report"
              ? t.flag.sentBody
              : fill(t.sentBody, { child: isolate(toast.sentFor) })
          }
          closeLabel={t.close}
          onClose={closeToast}
        />
      )}
    </>
  );
}

/** What only a recitation has: the learning context, and flagging the Quran content. */
function QuranCards({
  surah,
  ayah,
  ayat,
  level,
  focus,
  canFlag,
  onReported,
}: {
  surah: number;
  ayah: number;
  ayat: Ayah[];
  level: string | undefined;
  focus: FocusArea[];
  canFlag: boolean;
  onReported: () => void;
}) {
  const { dict, locale } = useI18n();
  const name = surahName(locale, ayat, surah);
  const last = lastAyahOf(ayat, surah);
  return (
    <>
      <LearningContextCard
        level={level}
        focus={focus}
        surahLine={
          last
            ? fill(dict.teacher.recitation.surahRange, { surah: name, last: String(last) })
            : name
        }
      />
      <FlagContentCard
        surah={surah}
        surahLabel={name}
        ayah={ayah}
        canFlag={canFlag}
        onSent={onReported}
      />
    </>
  );
}

const REASONS = ["noise", "quiet", "cut", "otherAyah", "unplayable"] as const;
type Reason = (typeof REASONS)[number];

/** Reviewed, Needs practice, or Cannot assess (with its dialog); Mark as noted with no recording. */
function ReviewActions({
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

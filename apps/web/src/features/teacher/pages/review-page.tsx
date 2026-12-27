import { AlertBanner, Skeleton, StatusBadge } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { Link, useLoaderData, useLocation } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { ArrowBackIcon } from "@/shared/components/dashboard-icons";
import { TeacherPlanets } from "@/features/teacher/components/teacher-planets";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { SuccessToast } from "@/shared/components/teacher-frame";
import { type Ayah, listAyat } from "@/shared/api/quran-api";
import { fill, isolate } from "@/shared/utils/session-format";
import { type FocusArea, focusAreas } from "@/features/teacher/utils/review-format";
import { type NoteDetail, getNote, repeatedErrorCodes } from "@/features/teacher/api/notes-api";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { AiCard, ListenCard, levelLine } from "@/features/teacher/components/recitation-parts";
import { NoteCard, SentNoteCard } from "@/features/teacher/components/recitation-notes";
import { PriorAttemptsCard } from "@/features/teacher/components/recitation-history";
import { noteLine } from "@/features/teacher/utils/note-line";
import { VoiceRecorder } from "@/features/teacher/components/voice-recorder";
import { useDraft } from "@/features/teacher/utils/review-draft";
import { QuranCards } from "@/features/teacher/components/quran-cards";
import { type Reason, ReviewActions } from "@/features/teacher/components/review-actions";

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

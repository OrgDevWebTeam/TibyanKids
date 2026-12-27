import { AlertBanner, Button, SelectField, TextField } from "@tibyan/ui";
import { type ReactNode, useId, useState } from "react";
import { useRevalidator } from "react-router";
import { SessionDialog } from "@/shared/components/session-dialog";
import { fill, isolate, zoneName } from "@/shared/utils/session-format";
import { isoDay, zonedNow } from "@/shared/utils/weekly-time";
import {
  AGE_BANDS,
  type AgeBand,
  GROUP_LIMITS,
  GROUP_MINUTES,
  type GroupAnswer,
  type GroupDraft,
  type TeacherGroupSession,
  cancelGroupSession,
  createGroupSession,
  saveGroupLink,
} from "@/features/teacher/api/group-api";
import { MEET_LINK } from "@/features/teacher/api/lesson-api";
import { type Subject } from "@/features/teacher/api/bookings-api";
import { plural } from "@/shared/i18n/format";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { draftProblems, lastDay, startOf } from "@/features/teacher/utils/group-draft";

// Reserved sessions · group sessions: the pop-ups that create one (its title, Google Meet link and
// time), change its link, and cancel it.

const LINK_EXAMPLE = "https://meet.google.com/abc-defg-hij";

type T = Dictionary["teacher"]["sessions"]["group"];

/** The problem in words. */
const problemText = (t: T, tooLate: string, answer: GroupAnswer) =>
  ({
    "link-taken": t.linkTaken,
    "time-taken": t.timeTaken,
    "too-late": tooLate,
    gone: t.gone,
    failed: t.failed,
    done: undefined,
  })[answer];

/** Asks the API, then closes and reads the page again, or says what went wrong. */
function useAsk(onDone: () => void) {
  const { dict } = useI18n();
  const t = dict.teacher.sessions.group;
  const revalidator = useRevalidator();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function ask(request: (token: string) => Promise<GroupAnswer>) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setBusy(true);
    setError(undefined);
    const answer = await request(session.token);
    setBusy(false);
    if (answer !== "done") return setError(problemText(t, dict.sessions.cancelClosed, answer));
    onDone();
    void revalidator.revalidate();
  }
  return { busy, error, ask };
}

/** The buttons of a dialog. */
const Actions = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>
);

type Pop = { onClose: () => void };

/** Create group session. `onCreated` gets its title. */
export function CreateGroupDialog({
  open,
  timeZone,
  onClose,
  onCreated,
}: Pop & { open: boolean; timeZone: string; onCreated: (title: string) => void }) {
  const titleId = useId();
  return (
    <SessionDialog open={open} onClose={onClose} labelledBy={titleId} width="sm:w-[560px]">
      <CreateForm titleId={titleId} timeZone={timeZone} onClose={onClose} onCreated={onCreated} />
    </SessionDialog>
  );
}

/** The form of a new group session. */
function CreateForm({
  titleId,
  timeZone,
  onClose,
  onCreated,
}: Pop & { titleId: string; timeZone: string; onCreated: (title: string) => void }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.group;
  const groups = dict.sessions.group;
  const id = useId();
  const [draft, setDraft] = useState<GroupDraft>({
    title: "",
    url: "",
    date: "",
    time: "",
    minutes: 45,
    subject: "quran",
    ageBand: null,
    seats: "6",
  });
  const [tried, setTried] = useState(false);
  const { busy, error, ask } = useAsk(() => {
    onClose();
    onCreated(draft.title.trim());
  });
  const set = (change: Partial<GroupDraft>) => setDraft((now) => ({ ...now, ...change }));

  const now = new Date();
  const { today } = zonedNow(now, timeZone);
  const problems = draftProblems(draft, timeZone, now);
  const seatsRange = fill(t.seatsRange, {
    min: String(GROUP_LIMITS.minSeats),
    max: String(GROUP_LIMITS.maxSeats),
  });
  const dateError = problems.has("date") ? t.dateRequired : problems.has("far") ? t.tooFar : null;
  const timeError = problems.has("time") ? t.timeRequired : problems.has("past") ? t.inPast : null;

  return (
    <form
      noValidate
      className="flex flex-col gap-5 p-6"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        const start = startOf(draft, timeZone);
        if (start === undefined || draftProblems(draft, timeZone, new Date()).size > 0) return;
        void ask((token) => createGroupSession(token, draft, start));
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-lg leading-6 font-bold text-ink">
          {t.create}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.createHint}</p>
      </div>
      <TextField
        id={`${id}-title`}
        label={t.titleLabel}
        placeholder={t.titlePlaceholder}
        value={draft.title}
        maxLength={GROUP_LIMITS.title}
        disabled={busy}
        error={tried && problems.has("title") ? t.titleRequired : undefined}
        onChange={(event) => set({ title: event.target.value })}
      />
      <TextField
        id={`${id}-link`}
        label={t.linkLabel}
        hint={t.linkHint}
        placeholder={LINK_EXAMPLE}
        type="url"
        dir="ltr"
        value={draft.url}
        disabled={busy}
        error={tried && problems.has("url") ? t.linkInvalid : undefined}
        onChange={(event) => set({ url: event.target.value })}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          id={`${id}-date`}
          label={t.dateLabel}
          type="date"
          min={isoDay(today)}
          max={isoDay(lastDay(today))}
          value={draft.date}
          disabled={busy}
          error={(tried && dateError) || undefined}
          onChange={(event) => set({ date: event.target.value })}
        />
        <TextField
          id={`${id}-time`}
          label={t.timeLabel}
          type="time"
          hint={zoneName(locale, dict.teacher.zone, timeZone, now)}
          value={draft.time}
          disabled={busy}
          error={(tried && timeError) || undefined}
          onChange={(event) => set({ time: event.target.value })}
        />
        <SelectField
          id={`${id}-minutes`}
          label={t.lengthLabel}
          options={GROUP_MINUTES.map((minutes) => ({
            value: String(minutes),
            label: plural(locale, minutes, t.minutes),
          }))}
          value={String(draft.minutes)}
          disabled={busy}
          onChange={(event) => set({ minutes: Number(event.target.value) })}
        />
        <TextField
          id={`${id}-seats`}
          label={t.seatsLabel}
          type="number"
          inputMode="numeric"
          min={GROUP_LIMITS.minSeats}
          max={GROUP_LIMITS.maxSeats}
          hint={seatsRange}
          value={draft.seats}
          disabled={busy}
          error={tried && problems.has("seats") ? seatsRange : undefined}
          onChange={(event) => set({ seats: event.target.value })}
        />
        <SelectField
          id={`${id}-subject`}
          label={t.subjectLabel}
          options={(["quran", "arabic"] as const).map((subject) => ({
            value: subject,
            label: dict.sessions.subjects[subject],
          }))}
          value={draft.subject}
          disabled={busy}
          onChange={(event) => set({ subject: event.target.value as Subject })}
        />
        <SelectField
          id={`${id}-ages`}
          label={t.agesLabel}
          options={[
            { value: "", label: groups.allAges },
            ...AGE_BANDS.map((band) => ({ value: band, label: groups.ages[band] })),
          ]}
          value={draft.ageBand ?? ""}
          disabled={busy}
          onChange={(event) => set({ ageBand: (event.target.value || null) as AgeBand | null })}
        />
      </div>
      <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.recordHint}</p>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <Actions>
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
          {t.back}
        </Button>
        <Button type="submit" loading={busy}>
          {t.createAction}
        </Button>
      </Actions>
    </form>
  );
}

/** Change link: the Google Meet link of a session that is not over. */
export function GroupLinkDialog({ session, onClose }: Pop & { session?: TeacherGroupSession }) {
  const titleId = useId();
  return (
    <SessionDialog
      open={Boolean(session)}
      onClose={onClose}
      labelledBy={titleId}
      width="sm:w-[480px]"
    >
      {session && <LinkForm session={session} titleId={titleId} onClose={onClose} />}
    </SessionDialog>
  );
}

/** The session's meeting link. */
function LinkForm({
  session,
  titleId,
  onClose,
}: Pop & { session: TeacherGroupSession; titleId: string }) {
  const t = useI18n().dict.teacher.sessions.group;
  const id = useId();
  const [url, setUrl] = useState(session.meetingUrl ?? "");
  const [tried, setTried] = useState(false);
  const { busy, error, ask } = useAsk(onClose);
  const valid = MEET_LINK.test(url.trim());
  return (
    <form
      noValidate
      className="flex flex-col gap-5 p-6"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (valid) void ask((token) => saveGroupLink(token, session.id, url.trim()));
      }}
    >
      <h2 id={titleId} className="text-lg leading-6 font-bold text-ink">
        {t.changeLink}
      </h2>
      <TextField
        id={id}
        label={t.linkLabel}
        hint={t.linkHint}
        placeholder={LINK_EXAMPLE}
        type="url"
        dir="ltr"
        value={url}
        disabled={busy}
        error={tried && !valid ? t.linkInvalid : undefined}
        onChange={(event) => setUrl(event.target.value)}
      />
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <Actions>
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
          {t.back}
        </Button>
        <Button type="submit" loading={busy}>
          {t.saveLink}
        </Button>
      </Actions>
    </form>
  );
}

/** Cancel this group session? The parents are told. */
export function CancelGroupDialog({ session, onClose }: Pop & { session?: TeacherGroupSession }) {
  const titleId = useId();
  return (
    <SessionDialog
      open={Boolean(session)}
      onClose={onClose}
      labelledBy={titleId}
      width="sm:w-[480px]"
    >
      {session && <CancelBody session={session} titleId={titleId} onClose={onClose} />}
    </SessionDialog>
  );
}

/** Asks before a group session is cancelled. */
function CancelBody({
  session,
  titleId,
  onClose,
}: Pop & { session: TeacherGroupSession; titleId: string }) {
  const t = useI18n().dict.teacher.sessions.group;
  const { busy, error, ask } = useAsk(onClose);
  return (
    <div className="flex flex-col gap-5 p-6">
      <h2 id={titleId} className="text-lg leading-6 font-bold text-ink">
        {t.cancelTitle}
      </h2>
      <p className="leading-6 font-medium text-ink-muted">
        {fill(t.cancelBody, { title: isolate(session.title) })}
      </p>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <Actions>
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          {t.keep}
        </Button>
        <Button
          variant="danger"
          loading={busy}
          onClick={() => void ask((token) => cancelGroupSession(token, session.id))}
        >
          {t.cancel}
        </Button>
      </Actions>
    </div>
  );
}

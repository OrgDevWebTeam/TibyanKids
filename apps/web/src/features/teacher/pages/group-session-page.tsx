import { useEffect, useId, useState } from "react";
import { AlertBanner, Button } from "@tibyan/ui";
import { Link, useBlocker, useLoaderData, useLocation, useOutletContext } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import {
  ArrowBackIcon,
  CalendarIcon,
  ClockIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { SessionDialog } from "@/shared/components/session-dialog";
import { fill, lessonHours, longDay, nameList, zoneName } from "@/shared/utils/session-format";
import { type PastGroupSession, listPastGroupSessions } from "@/features/teacher/api/group-api";
import { teacherZone } from "@/features/teacher/utils/teacher-zone";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { groupTimes } from "@/features/teacher/components/group-sessions";
import { type RecordingDuty, UPLOAD_PAGE } from "@/features/teacher/utils/recording-due";
import { Detail, StatusChip } from "@/features/teacher/components/session-parts";
import { RecordingCard } from "@/features/teacher/components/session-recording-card";
import { SubmitCard } from "@/features/teacher/components/submit-card";

// A group session that is over: when it was, who was in it, and its recording, which the teacher
// uploads here and submits to the parents of the children who were in it. Until then the teacher
// cannot leave this page, except for a lesson that is on or about to start.

export async function loader(): Promise<ApiResult<PastGroupSession[]>> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return listPastGroupSessions(session.token);
}

export function Component() {
  const past = useLoaderData<ApiResult<PastGroupSession[]>>();
  // Kept in the history entry, not in the address, as for a one-to-one session
  const chosen = useLocation().state as { groupSessionId?: string } | null;
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const session = past.ok
    ? past.data.find((item) => item.id === chosen?.groupSessionId)
    : undefined;
  return (
    <>
      <PageTitle title={t.detailTitle} />
      <div className="flex flex-col gap-2">
        <Link
          to={`/${locale}/teacher/sessions/past`}
          className={`inline-flex items-center gap-2 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
        >
          <ArrowBackIcon className="size-5 shrink-0 rtl:-scale-x-100" />
          {t.back}
        </Link>
        <h1 className="text-[2rem] leading-12 font-bold text-ink">{t.detailTitle}</h1>
      </div>
      {session && <PastGroup key={session.id} session={session} />}
      {!session &&
        (past.ok ? <AlertBanner tone="info">{t.group.gone}</AlertBanner> : <LoadFailed />)}
    </>
  );
}

/**
 * Keeps the teacher on this page while `locked`: links and the browser's Back are stopped, and
 * closing or reloading the tab asks first (a page cannot forbid that). Signing out, the end of the
 * session and the page in the other language still work. Gives back the stopped move, to explain it.
 */
function useStay(locked: boolean, sessionId: string) {
  const mustStay = () => locked && getSession().status === "signed-in";
  const blocker = useBlocker(({ nextLocation }) => {
    const next = nextLocation.state as { groupSessionId?: string } | null;
    const samePage =
      nextLocation.pathname.endsWith(UPLOAD_PAGE) && next?.groupSessionId === sessionId;
    return mustStay() && !samePage;
  });
  useEffect(() => {
    if (!locked) return;
    const ask = (event: BeforeUnloadEvent) => {
      if (getSession().status === "signed-in") event.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [locked]);
  return blocker;
}

function PastGroup({ session }: { session: PastGroupSession }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const [recording, setRecording] = useState(session.recording);
  // Also after the teacher removes the video here
  const [needed, setNeeded] = useState(session.needsRecording);
  const [uploading, setUploading] = useState(false);
  // The server cannot take the video: the teacher is not held for that
  const [refused, setRefused] = useState(false);
  const { lessonSoon, onRefused } = useOutletContext<RecordingDuty>();
  const waiting = needed && !refused;
  const locked = waiting && !lessonSoon;
  const blocker = useStay(locked, session.id);
  const stayId = useId();
  const timeZone = teacherZone();
  const { day, start, end } = groupTimes(session, timeZone);
  const zone = zoneName(locale, dict.teacher.zone, timeZone, new Date());
  const names = session.children.map((child) => child.name);
  return (
    <div className="flex max-w-[760px] flex-col gap-4 lg:gap-6">
      {locked && (
        <AlertBanner tone="warning" title={t.group.lockedTitle}>
          <p className="leading-6 font-medium">{t.group.lockedBody}</p>
        </AlertBanner>
      )}
      {waiting && lessonSoon && (
        <AlertBanner tone="info" title={t.group.lessonSoonTitle}>
          <p className="leading-6 font-medium">{t.group.lessonSoonBody}</p>
        </AlertBanner>
      )}
      <SessionDialog
        open={blocker.state === "blocked"}
        onClose={() => blocker.reset?.()}
        labelledBy={stayId}
        width="sm:w-[480px]"
      >
        <div className="flex flex-col gap-5 p-6">
          <h2 id={stayId} className="text-lg leading-6 font-bold text-ink">
            {t.group.lockedTitle}
          </h2>
          <p className="leading-6 font-medium text-ink-muted">{t.group.lockedBody}</p>
          <Button className="self-end" onClick={() => blocker.reset?.()}>
            {t.group.stay}
          </Button>
        </div>
      </SessionDialog>
      <section aria-labelledby="group-title" className={TEACHER_CARD}>
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 flex-1 flex-col">
            <h2 id="group-title" className="text-xl leading-7 font-bold text-ink">
              <bdi>{session.title}</bdi>
            </h2>
            <span className="text-sm leading-[22px] font-medium text-ink-muted">
              {t.group.kind}
            </span>
          </div>
          <StatusChip state="ended" />
        </div>
        <dl className="flex flex-col gap-4 border-t border-line pt-4">
          <Detail icon={<CalendarIcon className="size-5" />} label={t.date}>
            {longDay(locale, day)}
          </Detail>
          <Detail icon={<ClockIcon className="size-5" />} label={t.hour}>
            {fill(t.hourValue, { time: lessonHours(locale, start, end), zone })}
          </Detail>
          <Detail icon={<UsersIcon className="size-5" />} label={t.group.students}>
            {names.length > 0 ? nameList(locale, names) : t.group.nobody}
          </Detail>
        </dl>
      </section>
      {/* Nobody was in it: there is no parent to watch a recording */}
      {(session.seatsLeft < session.seats || recording) && (
        <RecordingCard
          lesson={{ groupSessionId: session.id }}
          recording={recording}
          timeZone={timeZone}
          card={TEACHER_CARD}
          onUploading={setUploading}
          onChange={(changed) => {
            setRecording(changed);
            // Also a new one: it has to be submitted
            setNeeded(true);
          }}
          onRefused={() => {
            setRefused(true);
            onRefused(session.id);
          }}
        />
      )}
      {recording && !recording.submitted && (
        <SubmitCard
          lesson={{ groupSessionId: session.id }}
          busy={uploading}
          card={TEACHER_CARD}
          onSubmitted={(sent) => {
            setRecording(sent.recording);
            setNeeded(false);
          }}
        />
      )}
    </div>
  );
}

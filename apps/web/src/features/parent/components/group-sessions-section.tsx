import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { PlanButton } from "@/shared/components/plan-limit";
import { UsersIcon } from "@/shared/components/dashboard-icons";
import { GroupSessionCard } from "@/features/parent/components/sessions/group-session-card";
import {
  type FamilyGroupSession,
  groupSessionsNow,
  withPlace,
} from "@/features/parent/utils/group-sessions";
import { openMeet } from "@/shared/utils/open-meet";
import { fill, formatTimeRange, isolate, nameList, shortDay } from "@/shared/utils/session-format";
import { SubjectTag } from "@/shared/components/subject-tag";
import { type useGroupSessions } from "@/features/parent/hooks/use-group-sessions";
import { toClock, zonedNow } from "@/shared/utils/weekly-time";
import { type FamilyPlan, isFree } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { CancelSession } from "./cancel-session";
import { NeedChildDialog } from "./need-child-dialog";
import { SESSIONS_CARD } from "./sessions-header";

type Props = {
  groups: ReturnType<typeof useGroupSessions>;
  kids: { id: string; name: string }[];
  plan: FamilyPlan | undefined;
  /** The family's time zone; missing until the page has it. */
  timeZone?: string;
  /** The page could not load the family's sessions, so there is no time zone to come. */
  failed: boolean;
  onRetry: () => void;
  now: Date;
  onJoined: (opened: boolean) => void;
  onCancelled: (session: FamilyGroupSession) => void;
};

/** Upcoming group sessions (Figma "Parent Dashboard", 14 · Sessions): the first card of Upcoming. */
export function GroupSessionsSection({
  groups,
  kids,
  plan,
  timeZone,
  failed,
  onRetry,
  now,
  onJoined,
  onCancelled,
}: Props) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const { state, book, leave, join } = groups;
  const [joiningId, setJoiningId] = useState<string>();
  const [cancelling, setCancelling] = useState<FamilyGroupSession>();
  const [needsChild, setNeedsChild] = useState(false);
  // Once the dialog has given focus back to a button that is gone, it goes to the list instead.
  const listHeading = useRef<HTMLHeadingElement>(null);
  const [focusList, setFocusList] = useState(false);
  useEffect(() => {
    if (!focusList) return;
    listHeading.current?.focus();
    setFocusList(false);
  }, [focusList]);

  const nameOf = (childId: string) => kids.find((kid) => kid.id === childId)?.name ?? "";
  const broken = failed || state.status === "failed";
  const sessions = state.status === "ready" ? groupSessionsNow(state.sessions, now) : [];
  const ready = !broken && state.status === "ready" && (sessions.length === 0 || timeZone);

  const noGroups = plan?.limits.groupSessions === 0;
  /** With no child yet, the plan alone says whether there is a seat to take. */
  const hasPlace = (session: FamilyGroupSession) =>
    session.childIds.length > 0 ? withPlace(session).length > 0 : !noGroups;

  async function open(session: FamilyGroupSession) {
    setJoiningId(session.id);
    const opened = await openMeet(() => join(session));
    setJoiningId(undefined);
    onJoined(opened);
  }

  function cancelDetails(session: FamilyGroupSession, zone: string) {
    const start = zonedNow(new Date(session.startsAt), zone);
    const end = zonedNow(new Date(session.endsAt), zone);
    return {
      teacherName: session.teacherName ?? t.teacherFallback,
      subject: t.subjects[session.subject],
      forWhom: nameList(locale, session.seatedIds.map(nameOf)),
      when: fill(t.cancelDialog.whenValue, {
        day: shortDay(locale, start.today),
        time: formatTimeRange(locale, toClock(start.minute), toClock(end.minute)),
      }),
      note: fill(t.group.cancelNote, { title: isolate(session.title) }),
    };
  }

  return (
    <section aria-labelledby="group-sessions" className={SESSIONS_CARD}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
          <UsersIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2
            ref={listHeading}
            id="group-sessions"
            tabIndex={-1}
            className="leading-[22px] font-bold text-ink focus:outline-none"
          >
            {t.group.title}
          </h2>
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {noGroups ? dict.planLimit.noGroups : t.group.subtitle}
          </p>
        </div>
      </div>

      {!broken && !ready && (
        <div aria-busy="true" className="flex flex-col gap-4">
          <Skeleton className="h-[142px] w-full" />
          <Skeleton className="h-[142px] w-full" />
        </div>
      )}

      {broken && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={onRetry}>
              {dict.common.retry}
            </Button>
          }
        >
          {dict.common.loadFailed}
        </AlertBanner>
      )}

      {ready && sessions.length === 0 && (
        <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.group.empty}</p>
      )}

      {ready && timeZone && sessions.length > 0 && (
        <ul className="flex flex-col gap-4">
          {sessions.map((session) => (
            <GroupSessionCard
              key={session.id}
              t={t}
              locale={locale}
              session={session}
              subjectTag={<SubjectTag subject={session.subject} />}
              timeZone={timeZone}
              now={now}
              nameOf={nameOf}
              onBook={(childIds) => book(session, childIds)}
              onNeedChild={() => setNeedsChild(true)}
              onCancel={() => setCancelling(session)}
              joining={joiningId === session.id}
              onJoin={() => void open(session)}
              bookInstead={
                hasPlace(session) ? undefined : (
                  <PlanButton free={isFree(plan)} className="w-full" />
                )
              }
            />
          ))}
        </ul>
      )}

      <NeedChildDialog open={needsChild} onClose={() => setNeedsChild(false)} />

      {timeZone && (
        <CancelSession
          details={cancelling && cancelDetails(cancelling, timeZone)}
          onCancel={() =>
            cancelling ? leave(cancelling) : Promise.resolve({ ok: true, data: undefined })
          }
          onClose={(done) => {
            const session = cancelling;
            setCancelling(undefined);
            if (!done || !session) return;
            onCancelled(session);
            setFocusList(true);
          }}
        />
      )}
    </section>
  );
}

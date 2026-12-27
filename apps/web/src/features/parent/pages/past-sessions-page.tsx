import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { RotateCcwIcon } from "@/shared/components/dashboard-icons";
import { PastSessionCard } from "@/features/parent/components/past-session-card";
import { type FamilyPast, mergePast } from "@/features/parent/utils/past-sessions";
import {
  type PastSession,
  isNewNote,
  listPastSessions,
  markNotesRead,
  replyToNote,
} from "@/shared/api/past-sessions-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import { SESSIONS_CARD, SessionsHeader } from "@/features/parent/components/sessions-header";
import { type NoteLink } from "@/features/parent/components/teacher-notes-card";

// Sessions · Past sessions (Figma "Parent Dashboard", section 14, 673:79892): what every child of
// the family had in the last 4 weeks, newest first, with each teacher's note and the parent's
// one reply. The notes are shown in full, so the new ones are marked read. The design's recording and its "About recordings" card wait for their API.

type State = { status: "loading" | "failed" } | { status: "ready"; past: FamilyPast };

/** The sessions the children had. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const { kids } = useDashboard();
  const link = useLocation().state as Partial<NoteLink> | null;
  const [state, setState] = useState<State>({ status: "loading" });
  const childIds = kids
    .filter((kid) => kid.status === "active")
    .map((kid) => kid.id)
    .join(",");

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState({ status: "loading" });
    const ids = childIds ? childIds.split(",") : [];
    const past = mergePast(await Promise.all(ids.map((id) => listPastSessions(session.token, id))));
    setState(past ? { status: "ready", past } : { status: "failed" });
    // Not waited for: a note that could not be marked stays new, and the next visit tries again.
    for (const id of ids) {
      const seen = past?.sessions.flatMap(({ childId, note }) =>
        childId === id && isNewNote(note) ? [note.id] : [],
      );
      if (seen?.length) void markNotesRead(session.token, id, seen);
    }
  }, [childIds]);

  useEffect(() => {
    void load();
    // Also for a notice of a newer note, opened while this page is already here.
  }, [load, link?.noteId]);

  /** Sends the reply and shows it. One sent on another device (409) is read again and shown. */
  async function reply({ childId, note }: PastSession, text: string): Promise<boolean> {
    const session = getSession();
    if (session.status !== "signed-in" || !note) return false;
    const result = await replyToNote(session.token, childId, note.id, text);
    if (result.ok) {
      setState((now) =>
        now.status === "ready"
          ? {
              ...now,
              past: {
                ...now.past,
                sessions: now.past.sessions.map((item) =>
                  item.childId === childId && item.note?.id === note.id
                    ? { ...item, note: result.data }
                    : item,
                ),
              },
            }
          : now,
      );
      return true;
    }
    if (result.error.kind === "conflict") void load();
    return false;
  }

  return (
    <>
      <PageTitle title={t.tabs.past} />
      <SessionsHeader tab="past" />

      <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start">
        <section aria-labelledby="past-sessions" className={SESSIONS_CARD}>
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"
            >
              <RotateCcwIcon className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col">
              <h2 id="past-sessions" className="leading-[22px] font-bold text-ink">
                {t.tabs.past}
              </h2>
              <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.past.range}</p>
            </div>
          </div>

          {state.status === "loading" && (
            <div aria-busy="true" className="flex flex-col gap-4">
              <Skeleton className="h-[168px] w-full" />
              <Skeleton className="h-[168px] w-full" />
            </div>
          )}
          {state.status === "failed" && (
            <AlertBanner
              tone="danger"
              action={
                <Button variant="secondary" onClick={() => void load()}>
                  {dict.common.retry}
                </Button>
              }
            >
              {dict.common.loadFailed}
            </AlertBanner>
          )}
          {state.status === "ready" && state.past.sessions.length === 0 && (
            <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.past.empty}</p>
          )}
          {state.status === "ready" && state.past.sessions.length > 0 && (
            <ul className="flex flex-col gap-4">
              {state.past.sessions.map((session) => (
                <PastSessionCard
                  key={`${session.childId}-${session.id}`}
                  t={t}
                  locale={locale}
                  session={session}
                  timeZone={state.past.familyTimeZone}
                  childName={kids.find((kid) => kid.id === session.childId)?.name ?? ""}
                  onReply={(text) => reply(session, text)}
                  opened={
                    session.note && session.note.id === link?.noteId
                      ? link.reply
                        ? "reply"
                        : "read"
                      : undefined
                  }
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

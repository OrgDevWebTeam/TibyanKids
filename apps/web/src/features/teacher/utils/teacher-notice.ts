import { type ApiResult, apiRequest } from "@/shared/api/client";
import { type ParentNotification, type Words } from "@/shared/api/notifications-api";

// The teacher's notifications page (Figma "Teacher dashboard", 9 · Notifications). Each notice
// has a heading for its kind and one line of detail. The API writes one sentence per notice, so
// the heading comes from the kind and the sentence is the detail. Pure, apart from the two calls.

/** The kinds of notice the design draws, and the one left for any other. */
export type TeacherNoticeKind =
  | "starting"
  | "started"
  | "recording"
  | "reply"
  | "booked"
  | "tomorrow"
  | "cancelled"
  | "report"
  | "other";

const KINDS: Record<string, TeacherNoticeKind> = {
  lesson_starting: "starting",
  lesson_started: "started",
  recitation_to_review: "recording",
  parent_message: "reply",
  lesson_booked: "booked",
  lesson_tomorrow: "tomorrow",
  lesson_cancelled: "cancelled",
  report_resolved: "report",
};

export type HeadingWords = {
  starting: string;
  startingNamed: string;
  started: string;
  startedNamed: string;
  recording: string;
  reply: string;
  replyNamed: string;
  replyDetail: string;
  booked: string;
  tomorrow: string;
  cancelled: string;
};

export type TeacherNotice = {
  kind: TeacherNoticeKind;
  heading: string;
  details?: string;
  /** The lesson starts soon or has started: the row offers Join session. */
  join: boolean;
};

const named = (text: string, name: string) => text.replace("{child}", name);

/**
 * What one notice says. A group session's notice (no child) keeps the API's sentence as its
 * heading, and a child no longer assigned is not named.
 */
export function teacherNotice(
  item: Pick<TeacherNotification, "type" | "title" | "childId" | "groupSessionId" | "details">,
  locale: keyof Words,
  t: HeadingWords,
  names: ReadonlyMap<string, string>,
): TeacherNotice {
  const kind = KINDS[item.type] ?? "other";
  const sentence = item.title[locale];
  // The design's line, where the API wrote one; else its sentence
  const line = item.details?.[locale] ?? sentence;
  const name = item.childId ? names.get(item.childId) : undefined;
  switch (kind) {
    case "starting":
    case "started":
      // A group session has no child: its sentence names it
      return item.groupSessionId || !item.childId
        ? { kind, heading: sentence, join: true }
        : {
            kind,
            heading: name ? named(t[`${kind}Named`], name) : t[kind],
            ...(item.details ? { details: item.details[locale] } : {}),
            join: true,
          };
    case "reply":
      return name
        ? {
            kind,
            heading: named(t.replyNamed, name),
            details: named(t.replyDetail, name),
            join: false,
          }
        : { kind, heading: t.reply, details: sentence, join: false };
    // The sentence says which report and how it ended
    case "report":
    case "other":
      return { kind, heading: sentence, join: false };
    default:
      return { kind, heading: t[kind], details: line, join: false };
  }
}

/** Where opening a notice takes the teacher, below /{locale}/teacher/. */
export function noticeTarget(kind: TeacherNoticeKind): string | undefined {
  switch (kind) {
    case "recording":
      return "reviews";
    case "reply":
      return "sessions/past";
    case "report":
    case "other":
      return undefined;
    default:
      return "sessions";
  }
}

/** A teacher's notice: the inbox's fields, and the line under the title where the API wrote one. */
export type TeacherNotification = ParentNotification & { details?: Words };

type ApiTeacherNotification = Omit<
  TeacherNotification,
  "childId" | "bookingId" | "groupSessionId" | "details"
> & {
  childId?: string | null;
  bookingId?: string | null;
  groupSessionId?: string | null;
  details?: Words | null;
};

/** Reads one notice of the teacher's inbox. Pure, so it is easy to test. */
export function toTeacherNotification(item: ApiTeacherNotification): TeacherNotification {
  const { id, type, title, childId, bookingId, groupSessionId, details, read, createdAt } = item;
  return {
    id,
    type,
    title,
    ...(childId ? { childId } : {}),
    ...(bookingId ? { bookingId } : {}),
    ...(groupSessionId ? { groupSessionId } : {}),
    ...(details?.en ? { details } : {}),
    read,
    createdAt,
  };
}

/** One page of the teacher's inbox, newest first (GET /api/v1/notifications?before=). */
export async function listTeacherInbox(
  token: string,
  before?: string,
): Promise<ApiResult<{ items: TeacherNotification[]; next: string | null }>> {
  const query = before ? `?${new URLSearchParams({ before })}` : "";
  const result = await apiRequest<{
    notifications: ApiTeacherNotification[];
    next: string | null;
  }>(`/api/v1/notifications${query}`, { token });
  return result.ok
    ? {
        ok: true,
        data: {
          items: result.data.notifications.map(toTeacherNotification),
          next: result.data.next,
        },
      }
    : result;
}

/** The names of the children assigned to the teacher, by id (GET /api/v1/teacher/children). */
export async function assignedNames(token: string): Promise<ApiResult<Map<string, string>>> {
  const result = await apiRequest<{ children: { id: string; name: string }[] }>(
    "/api/v1/teacher/children",
    { token },
  );
  return result.ok
    ? { ok: true, data: new Map(result.data.children.map(({ id, name }) => [id, name])) }
    : result;
}

/** Marks this notice and every older one read (PATCH /api/v1/notifications/read). */
export async function markAllRead(token: string, newestId: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>("/api/v1/notifications/read", {
    method: "PATCH",
    token,
    body: { lastNotificationId: newestId },
  });
  return result.ok ? { ok: true, data: undefined } : result;
}

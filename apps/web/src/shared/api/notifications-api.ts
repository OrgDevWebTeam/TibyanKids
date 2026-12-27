import { type ApiResult, apiRequest } from "./client";

// The parent's inbox and the children's daily summaries (BE-11, FE-11, FR-PAR-004). A summary is
// made after a day with activity: facts only, as 3 short lines in both languages, never a
// judgement of the child. The inbox also says when a weekly report is ready (BE-12, FE-12). Only
// the fields the screens use.

// Lessons and messages (BE-15, BE-19) reach the parent and the teacher; their title says it all.
export const BILLING_NOTICES = [
  "payment_failed",
  "renewal_soon",
  "subscription_ended",
  // By a platform admin, or a new price
  "plan_changed",
  "plan_cancelled",
  "payment_refunded",
  "plan_price_changing",
] as const;
export type BillingNotice = (typeof BILLING_NOTICES)[number];

export type NotificationType =
  | "content_review_requested"
  | "content_review_comment"
  | "content_approval_undone"
  | "content_approved"
  | "content_rejected"
  | "content_published"
  | "content_reported"
  | "report_resolved"
  | "daily_summary"
  | "quran_session_incomplete"
  | "weekly_insight"
  | "lesson_cancelled"
  | "lesson_starting"
  // The teacher's only: the lesson starts now
  | "lesson_started"
  // The teacher accepted a lesson the parent asked for
  | "lesson_accepted"
  // The teacher wrote a note about a session.
  | "session_note"
  // Once a day: the child's family tasks still to do
  | "task_reminder"
  // The family's plan: about no child
  | BillingNotice
  // The teacher's only: a parent booked, and the day before a lesson.
  | "lesson_booked"
  | "lesson_tomorrow"
  | "teacher_message"
  | "parent_message";

/** Text the API writes in both interface languages. */
export type Words = { ar: string; en: string };

export type ParentNotification = {
  id: string;
  type: NotificationType;
  title: Words;
  /** A line under the title, for the types the API writes one for. */
  details?: Words;
  contentId?: string;
  /** A rejected notice of the content admin: the reviewer's first note, read for its author only. */
  note?: string;
  childId?: string;
  summaryId?: string;
  /** A weekly lesson's notice: its booking. */
  bookingId?: string;
  /** A group session's notice: the session. */
  groupSessionId?: string;
  /** A teacher's note: the note, and what its session taught. */
  noteId?: string;
  subject?: "quran" | "arabic";
  read: boolean;
  /** ISO time. */
  createdAt: string;
};

/** One page of the inbox, newest first, and how many are unread in all. */
export type Inbox = {
  unread: number;
  /** All the user's notices (the content admin's "All · 6"); left out by an older API. */
  total?: number;
  notifications: ParentNotification[];
  /** Give it back as `before` for the next (older) page; null on the last one. */
  next: string | null;
};

export type DailySummary = {
  id: string;
  /** YYYY-MM-DD, the family's day. */
  date: string;
  /** Always 3 lines: Quran, learning, family. */
  lines: Words[];
};

type ApiNotification = Omit<
  ParentNotification,
  | "details"
  | "contentId"
  | "note"
  | "childId"
  | "summaryId"
  | "bookingId"
  | "groupSessionId"
  | "noteId"
  | "subject"
> & {
  details?: Words | null;
  contentId?: string | null;
  note?: string | null;
  childId?: string | null;
  summaryId?: string | null;
  bookingId?: string | null;
  groupSessionId?: string | null;
  noteId?: string | null;
  subject?: "quran" | "arabic" | null;
};

/** A notification as the pages use it. */
function toNotification(item: ApiNotification): ParentNotification {
  const { id, type, title, childId, summaryId, bookingId, groupSessionId, read, createdAt } = item;
  return {
    id,
    type,
    title,
    ...(item.details?.en ? { details: item.details } : {}),
    ...(item.contentId ? { contentId: item.contentId } : {}),
    ...(item.note ? { note: item.note } : {}),
    ...(childId ? { childId } : {}),
    ...(summaryId ? { summaryId } : {}),
    ...(bookingId ? { bookingId } : {}),
    ...(groupSessionId ? { groupSessionId } : {}),
    ...(item.noteId ? { noteId: item.noteId } : {}),
    ...(item.subject ? { subject: item.subject } : {}),
    read,
    createdAt,
  };
}

/** One page of the inbox (GET /api/v1/notifications?before=). */
export async function listNotifications(
  token: string,
  before?: string,
  read?: boolean,
): Promise<ApiResult<Inbox>> {
  const params = new URLSearchParams();
  if (before) params.set("before", before);
  if (read !== undefined) params.set("read", String(read));
  const query = params.size ? "?" + params.toString() : "";
  const result = await apiRequest<{
    unread: number;
    total?: number;
    notifications: ApiNotification[];
    next: string | null;
  }>(`/api/v1/notifications${query}`, { token });
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      unread: result.data.unread,
      ...(typeof result.data.total === "number" ? { total: result.data.total } : {}),
      notifications: result.data.notifications.map(toNotification),
      next: result.data.next,
    },
  };
}

/** Marks everything up to this one as read. */
export function markAllRead(token: string, lastNotificationId: string) {
  return apiRequest<{ unread: number }>("/api/v1/notifications/read", {
    token,
    method: "PATCH",
    body: { lastNotificationId },
  });
}

/** Marks one notification as read (PATCH /api/v1/notifications/:id/read). */
export async function markRead(token: string, id: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
    method: "PATCH",
    token,
  });
  return result.ok ? { ok: true, data: undefined } : result;
}

/** A child's daily summaries of the last 7 days, newest first (GET /children/:id/summaries). */
export async function listSummaries(
  token: string,
  childId: string,
): Promise<ApiResult<DailySummary[]>> {
  const result = await apiRequest<{ summaries: DailySummary[] }>(
    `/api/v1/children/${encodeURIComponent(childId)}/summaries`,
    { token },
  );
  return result.ok
    ? {
        ok: true,
        data: result.data.summaries.map(({ id, date, lines }) => ({ id, date, lines })),
      }
    : result;
}

import { type ApiResult, apiDownload, apiRequest } from "@/shared/api/client";

// A parent's conversation with one of their child's teachers (docs/contracts/teacher-messages.md,
// v1.0): GET /api/v1/children/:id/teachers/:teacherId/messages, newest first, 30 at a time. The
// dashboard home shows the teacher's latest message. Only what the screens use.

export type TeacherMessage = {
  id: string;
  from: "teacher" | "parent";
  /** "" for a voice alone. */
  text: string;
  /** Whether the message has a voice that can still be played. */
  hasVoice: boolean;
  /** When the other side saw it; null before that. */
  readAt: string | null;
  createdAt: string;
};

type ApiMessage = {
  id: string;
  from: "teacher" | "parent";
  text?: string | null;
  voice?: { available?: boolean } | null;
  readAt?: string | null;
  createdAt: string;
};

const conversation = (childId: string, teacherId: string) =>
  `/api/v1/children/${encodeURIComponent(childId)}/teachers/${encodeURIComponent(teacherId)}/messages`;

export function toMessage(message: ApiMessage): TeacherMessage {
  return {
    id: message.id,
    from: message.from,
    text: typeof message.text === "string" ? message.text.trim() : "",
    hasVoice: message.voice?.available === true,
    readAt: message.readAt ?? null,
    createdAt: message.createdAt,
  };
}

/** The newest messages with one teacher about one child. */
export async function listMessages(
  token: string,
  childId: string,
  teacherId: string,
): Promise<ApiResult<TeacherMessage[]>> {
  const result = await apiRequest<{ messages: ApiMessage[] }>(conversation(childId, teacherId), {
    token,
  });
  return result.ok ? { ok: true, data: result.data.messages.map(toMessage) } : result;
}

/** Sends the parent's written reply (POST <base>, `{ text }`, up to 1000 characters). */
export async function sendReply(
  token: string,
  childId: string,
  teacherId: string,
  text: string,
): Promise<ApiResult<TeacherMessage>> {
  const result = await apiRequest<{ message: ApiMessage }>(conversation(childId, teacherId), {
    method: "POST",
    token,
    body: { text },
  });
  return result.ok ? { ok: true, data: toMessage(result.data.message) } : result;
}

/** Marks the conversation read up to the newest message on the screen (PATCH <base>/read). */
export async function markRead(
  token: string,
  childId: string,
  teacherId: string,
  lastMessageId: string,
): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>(`${conversation(childId, teacherId)}/read`, {
    method: "PATCH",
    token,
    body: { lastMessageId },
  });
}

/**
 * The parent's one reply to a teacher's message (Ola, 14/12: the parent replies once): the
 * parent's first message after it, or null. `messages` are newest first.
 */
export function replyTo(
  messages: TeacherMessage[],
  message: TeacherMessage,
): TeacherMessage | null {
  const after = messages.filter(
    (item) => item.from === "parent" && item.createdAt > message.createdAt,
  );
  return after.at(-1) ?? null;
}

/** A message's voice. It needs the login, so it is fetched and played as a blob. */
export async function getVoice(
  token: string,
  childId: string,
  teacherId: string,
  messageId: string,
): Promise<ApiResult<Blob>> {
  const result = await apiDownload(
    `${conversation(childId, teacherId)}/${encodeURIComponent(messageId)}/voice`,
    token,
  );
  return result.ok ? { ok: true, data: result.data.blob } : result;
}

/** The newest message a teacher wrote, of all the conversations; null when there is none. */
export function latestFromTeacher<T extends { message: TeacherMessage }>(items: T[]): T | null {
  return items.reduce<T | null>((latest, item) => {
    if (item.message.from !== "teacher") return latest;
    return !latest || item.message.createdAt > latest.message.createdAt ? item : latest;
  }, null);
}

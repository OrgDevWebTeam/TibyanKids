import { Button } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { fill } from "@/shared/utils/auth-rules";
import { CircleCheckIcon } from "@/shared/components/dashboard-icons";
import { sendReply, type TeacherMessage } from "@/features/parent/api/messages-api";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { HOME_LINK } from "./home-card";

/**
 * The parent's one reply to the message (PD/Session card's Reply composer, Ola 14/12): "Reply"
 * opens it in the card; once sent, the card shows "Your reply" and no box again.
 */
export function ReplyComposer({
  childId,
  teacherId,
  name,
  onSent,
}: {
  childId: string;
  teacherId: string;
  name: string;
  onSent: (reply: TeacherMessage) => void;
}) {
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);

  async function send(text: string) {
    const session = getSession();
    if (session.status !== "signed-in") return false;
    const result = await sendReply(session.token, childId, teacherId, text);
    if (result.ok) onSent(result.data);
    return result.ok;
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-expanded={false}
        onClick={() => setOpen(true)}
        className={`${HOME_LINK} self-start`}
      >
        {dict.dashboard.teacherCard.reply}
      </button>
    );
  }
  return (
    <ReplyForm
      id={`reply-${teacherId}`}
      name={name}
      maxLength={REPLY_LIMIT}
      focusFirst
      send={send}
    />
  );
}

/**
 * The reply box of PD/Session card: "Your reply to" the teacher, Optional, the text, that it is
 * once, and Send reply. `send` says whether the reply went; its owner then shows it.
 */
export function ReplyForm({
  id,
  name,
  maxLength,
  focusFirst = false,
  send,
}: {
  id: string;
  name: string;
  maxLength: number;
  /** When the parent opened the box themselves. */
  focusFirst?: boolean;
  send: (text: string) => Promise<boolean>;
}) {
  const { dict } = useI18n();
  const t = dict.dashboard.teacherCard;
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (focusFirst) box.current?.focus();
  }, [focusFirst]);

  async function submit() {
    const reply = text.trim();
    if (!reply) return box.current?.focus();
    setSending(true);
    setFailed(false);
    const sent = await send(reply);
    setSending(false);
    setFailed(!sent);
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm leading-6 font-bold text-ink">
          {fill(t.replyTo, { name })}
        </label>
        <span className="text-sm leading-6 font-bold text-ink-muted">{t.optional}</span>
      </div>
      <textarea
        ref={box}
        id={id}
        value={text}
        dir="auto"
        maxLength={maxLength}
        placeholder={t.placeholder}
        aria-describedby={`${id}-once`}
        onChange={(event) => setText(event.target.value)}
        className="h-30 resize-none rounded-xl border-2 border-control bg-surface p-4 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover focus:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      <p id={`${id}-once`} className="text-caption font-medium text-ink-muted">
        {t.once}
      </p>
      {failed && (
        <p role="alert" className="text-caption font-medium text-danger">
          {t.sendFailed}
        </p>
      )}
      <Button type="submit" className="self-start" disabled={sending}>
        {t.send}
      </Button>
    </form>
  );
}

// The API takes up to 1000 characters (docs/contracts/teacher-messages.md).
const REPLY_LIMIT = 1000;

/** "Your reply" with when it was sent, the reply, and that each note takes one reply. */
export function SentReply({
  reply,
  timeZone,
}: {
  reply: Pick<TeacherMessage, "text" | "createdAt">;
  /** The family's, where the page has it; else the device's. */
  timeZone?: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.teacherCard;
  // "Mon 14 Dec, 8:30 AM" / "الاثنين 14 ديسمبر، 8:30 ص", as the design writes it.
  const date = new Date(reply.createdAt);
  const day = (["weekday", "day", "month"] as const)
    .map((part) =>
      formatDate(locale, date, { timeZone, [part]: part === "day" ? "numeric" : "short" }),
    )
    .join(" ");
  const time = formatDate(locale, date, { timeZone, hour: "numeric", minute: "2-digit" });
  const when = `${day}${locale === "ar" ? "، " : ", "}${time}`;
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-secondary p-4">
      <p className="flex flex-wrap items-center gap-x-2 text-sm leading-6">
        <CircleCheckIcon className="size-4 shrink-0 text-link" />
        <span className="font-bold text-ink">{t.yourReply}</span>
        <span className="font-medium text-ink-muted">{when}</span>
      </p>
      <p className="leading-6 font-medium text-ink rtl:leading-7">
        <bdi>{reply.text}</bdi>
      </p>
      <p className="text-sm leading-5 font-medium text-ink-muted">{t.sent}</p>
    </div>
  );
}

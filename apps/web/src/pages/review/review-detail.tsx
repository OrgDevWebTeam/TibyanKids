import { useState, useEffect } from "react";
import { Link, useLocation, Navigate } from "react-router";
import { Dialog } from "@tibyan/ui";
import { apiDownload, apiRequest } from "@/lib/api/client";
import { useSession } from "@/lib/session/session-store";
import { useI18n } from "@/i18n/locale-data";
import { type Kind, controls, button, panel, field, link } from "./controls";
import { useRecords } from "./moderation-list";
import { useReview } from "./review-layout";
type Words = { ar: string; en: string };
type Question = {
  prompt: string | Words;
  options?: string[];
  choices?: { code: string; label: Words }[];
  answer?: string;
  audioUrl?: string;
};
type Content = {
  _id: string;
  title: string;
  type: Kind;
  ageBand: string;
  level: number;
  version: number;
  status: "approved" | "rejected" | "in_review" | "published" | "draft" | "archived";
  description?: string;
  taskText?: string;
  taskDate?: string;
  outcomes?: string[];
  challenge?: { question: string };
  reviewedBy?: string;
  publishDate?: string;
  assignedReviewer?: { name: string };
  rejection?: { notes: string[] };
  reviewComments?: { body: string; at: string }[];
  material?: {
    format: string;
    title?: Words;
    text?: string;
    slides?: { title: string; text: string }[];
    questions?: Question[];
  };
};
export function QuestionPreview({ q }: { q: Question }) {
  const { locale, dict } = useI18n();
  return (
    <section className="mt-4 grid gap-2">
      <h3 className="font-bold">{typeof q.prompt === "string" ? q.prompt : q.prompt[locale]}</h3>
      {q.audioUrl?.startsWith("https://") && (
        <a href={q.audioUrl} className={link} target="_blank" rel="noreferrer">
          {dict.reviewAdmin.audio}
        </a>
      )}
      {q.options?.map((v, i) => (
        <p key={i} className="rounded-control bg-background p-3">
          {v}
        </p>
      ))}
      {q.choices?.map((c) => (
        <p
          key={c.code}
          className={
            "rounded-control p-3 " +
            (q.answer && c.code === q.answer ? "bg-emerald-500/20 font-bold" : "bg-background")
          }
        >
          {c.label[locale]}{" "}
          {q.answer && c.code === q.answer && <span>{dict.reviewAdmin.correct}</span>}
        </p>
      ))}
    </section>
  );
}
function Media({ id, token, video }: { id: string; token: string; video: boolean }) {
  const [url, set] = useState<string>();
  const t = useI18n().dict.reviewAdmin;
  useEffect(() => {
    let active = true,
      src = "";
    void apiDownload("/api/v1/content/" + id + "/media", token).then((r) => {
      if (active) {
        src = r.ok ? URL.createObjectURL(r.data.blob) : "";
        set(src);
      }
    });
    return () => {
      active = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [id, token]);
  return url ? (
    video ? (
      <video muted className="w-full" controls src={url} />
    ) : (
      <a href={url} target="_blank" rel="noreferrer" className={link}>
        {t.download}
      </a>
    )
  ) : url === "" ? (
    <p>{t.loadError}</p>
  ) : null;
}
export function Component() {
  const id = (useLocation().state as { id?: string } | null)?.id;
  return id && /^[a-f0-9]{24}$/i.test(id) ? (
    <Detail key={id} id={id} />
  ) : (
    <Navigate to="../queue" replace />
  );
}
function Detail({ id }: { id: string }) {
  const { data, t, locale, token, reload, placeholder } = useRecords<{
    content: Content;
    today: string;
    timeZone: string;
  }>("/" + id);
  const { refresh } = useReview();
  const session = useSession();
  const { state } = useLocation();
  const editor = state?.editor === true;
  const [note, setNote] = useState(""),
    [date, setDate] = useState(""),
    [modal, setModal] = useState<"approve" | "reject" | "undo">(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [sent, setSent] = useState(false);
  async function act(action: "approve" | "reject" | "undo" | "comment") {
    const url =
      action === "comment" ? "review-comments" : action === "undo" ? "undo-approval" : action;
    const body =
      action === "approve"
        ? { publishDate: date, ...(note.trim() ? { note } : {}) }
        : action === "reject"
          ? { notes: [note] }
          : action === "comment"
            ? { note }
            : {};
    setBusy(true);
    setError(false);
    const result = await apiRequest("/api/v1/content/" + id + "/" + url, {
      token,
      method: action === "comment" ? "POST" : "PATCH",
      body,
    });
    setBusy(false);
    if (!result.ok) {
      setError(true);
      return;
    }
    setModal(undefined);
    setSent(action === "comment");
    setNote("");
    setDate("");
    reload();
    refresh();
  }
  if (!data) return placeholder;
  const c = data.content,
    m = c.material,
    base = "/" + locale + "/review/";
  return (
    <>
      <div className={controls}>
        <Link className={link} to={base + "queue"} state={{ filters: state?.filters }}>
          {t.review}
        </Link>
        <Link
          className={link}
          to={base + "queue/detail"}
          state={{ id, editor: !editor, filters: state?.filters }}
        >
          {editor ? t.returnReview : t.editor}
        </Link>
        <Link className={link} to={base + "reports"} state={{ filters: "contentId=" + id }}>
          {t.reported}
        </Link>
      </div>
      <h1 className="text-3xl font-bold">{c.title}</h1>
      <p>
        {[t[c.type], c.ageBand, t.level + " " + c.level, t.version + " " + c.version, c._id].join(
          " · ",
        )}
      </p>
      <div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
        <article
          className={panel + " min-w-0 space-y-4 [overflow-wrap:anywhere] whitespace-pre-wrap"}
        >
          <h2 className="text-xl font-bold">{t.preview}</h2>
          {!!c.outcomes?.length && (
            <section>
              <strong>{t.learningGoals}</strong>
              <ul className="list-inside list-disc">
                {c.outcomes.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            </section>
          )}
          {c.challenge?.question && (
            <section>
              <strong>{t.challengePrompt}</strong>
              <p>{c.challenge.question}</p>
            </section>
          )}
          {c.taskDate && (
            <p>
              {t.taskDay} <bdi>{c.taskDate}</bdi>
            </p>
          )}
          {[c.description, c.taskText, m?.title?.[locale], m?.text].map(
            (text, i) => text && <p key={i}>{text}</p>,
          )}
          {m?.slides?.map((s, i) => (
            <div key={i} className="rounded-control bg-background p-4">
              <h3 className="font-bold">{s.title}</h3>
              <p>{s.text}</p>
            </div>
          ))}
          {m?.questions?.map((q, i) => (
            <QuestionPreview key={i} q={q} />
          ))}
          {(m?.format === "file" || m?.format === "video") && (
            <Media id={id} token={token} video={m.format === "video"} />
          )}
        </article>
        <section className={panel + " grid gap-4 [overflow-wrap:anywhere]"}>
          <strong className="rounded-control bg-secondary p-3 text-on-secondary">
            {t[c.status]}
          </strong>
          <p>
            {t.reviewer} {c.assignedReviewer?.name ?? t.unassigned}
          </p>
          {c.rejection?.notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
          {c.reviewComments?.map((n, i) => (
            <p key={i}>
              <time className="block text-xs text-ink-muted">
                {new Date(n.at).toLocaleString(locale)}
              </time>
              {n.body}
            </p>
          ))}
          {sent && <p role="status">{t.saved}</p>}
          {!editor && c.status === "in_review" && (
            <>
              <label>
                {t.notes}
                <textarea
                  className={field}
                  maxLength={500}
                  rows={4}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <p className="text-sm text-ink-muted">{t.reasonRequired}</p>
              <button
                className={link}
                disabled={!note.trim() || busy}
                onClick={() => void act("comment")}
              >
                {t.comment}
              </button>
              <div className={controls}>
                <button
                  disabled={busy || !note.trim()}
                  className={link + " text-danger"}
                  onClick={() => setModal("reject")}
                >
                  {t.reject}
                </button>
                <button disabled={busy} className={button} onClick={() => setModal("approve")}>
                  {t.approve}
                </button>
              </div>
            </>
          )}
          {c.status === "approved" && (
            <>
              <p>
                {t.schedule} <bdi>{c.publishDate}</bdi>
              </p>
              <Link className={link} to={base + "publish"}>
                {t.publish}
              </Link>
              {!editor &&
                session.status === "signed-in" &&
                session.account.userId === c.reviewedBy && (
                  <button className={link} onClick={() => setModal("undo")}>
                    {t.undo}
                  </button>
                )}
            </>
          )}
          {error && !modal && <p role="alert">{t.conflict}</p>}
        </section>
      </div>
      {modal && (
        <Dialog
          open
          title={t[modal]}
          closeLabel={t.cancel}
          onClose={() => {
            if (!busy) setModal(undefined);
          }}
          actions={
            <>
              <button className={link} disabled={busy} onClick={() => setModal(undefined)}>
                {t.cancel}
              </button>
              <button
                className={button}
                disabled={busy || (modal === "approve" && (!date || date < data.today))}
                onClick={() => void act(modal)}
              >
                {t.confirm}
              </button>
            </>
          }
        >
          <strong>{c.title}</strong>
          {modal === "approve" ? (
            <>
              <label className="my-4 block">
                {t.schedule} <bdi>{data.timeZone}</bdi>
                <input
                  required
                  type="date"
                  className={field}
                  min={data.today}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <p>{t.manual}</p>
            </>
          ) : modal === "reject" ? (
            <p>{note}</p>
          ) : (
            <p>{t.returnReview}</p>
          )}
          {error && <p role="alert">{t.conflict}</p>}
        </Dialog>
      )}
    </>
  );
}

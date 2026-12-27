import { useState, useEffect } from "react";
import { Link, useLocation, Navigate } from "react-router";
import { Dialog } from "@tibyan/ui";
import { apiDownload, apiRequest } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  type Kind,
  controls,
  button,
  panel,
  field,
  link,
} from "@/features/review/components/controls";
import { useRecords } from "@/features/review/components/moderation-list";
import { useReview } from "./review-layout";
import { type ReviewText, ReviewTexts } from "@/features/review/components/review-texts";
import { videoLength } from "@/features/content/utils/add-planet";
import { ageLabel, levelsOf } from "@/features/content/utils/content-list";
type Words = { ar: string; en: string };
type Question = {
  prompt: string | Words;
  options?: string[];
  choices?: { code: string; label: Words }[];
  answer?: string;
  /** The second of the video that stops for it. */
  at?: number;
  audioUrl?: string;
};
type Content = {
  _id: string;
  code?: string | null;
  /** None for a family task. */
  domain?: "faith" | "arabic" | "quran" | "character" | "future_skills" | null;
  title: string;
  type: Kind;
  ageBand: string;
  level: string;
  levels?: string[];
  version: number;
  status: "approved" | "rejected" | "in_review" | "published" | "draft" | "archived";
  description?: string;
  taskText?: string;
  taskDate?: string;
  taskDates?: string[];
  starter?: boolean;
  ageBands?: string[];
  link?: { kind?: "content" | "quran" | "arabic" } | null;
  outcomes?: string[];
  challenge?: { question: string };
  reviewedBy?: string;
  publishDate?: string;
  assignedReviewer?: { name: string };
  rejection?: { notes: string[] };
  reviewComments?: { body: string; at: string }[];
  /** A story's or a planet lesson's video. */
  video?: { status: string } | null;
  material?: {
    format: string;
    title?: Words;
    text?: string;
    slides?: { title: string; text: string }[];
    questions?: Question[];
  };
};
export function QuestionPreview({
  q,
  index,
  when,
}: {
  q: Question;
  index?: number;
  /** When it is asked, for a lesson with a video. */
  when?: string;
}) {
  const { locale, dict } = useI18n();
  return (
    <section className="mt-4 grid gap-2">
      <h3 className="font-bold">
        {index !== undefined && String(index + 1) + ". "}
        {typeof q.prompt === "string" ? q.prompt : q.prompt[locale]}
      </h3>
      {when && <p className="text-sm font-medium text-ink-muted">{when}</p>}
      {q.audioUrl?.startsWith("https://") && (
        <a href={q.audioUrl} className={link} target="_blank" rel="noreferrer">
          {dict.reviewAdmin.audio}
        </a>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {q.options?.map((v, i) => (
          <p key={i} className="rounded-control bg-background p-3">
            {v}
          </p>
        ))}
        {q.choices?.map((c, i) => (
          <p
            key={c.code}
            className={
              "flex items-center gap-2 rounded-control border p-3 text-sm " +
              (q.answer && c.code === q.answer
                ? "border-primary bg-secondary font-bold"
                : "border-line")
            }
          >
            <span className="rounded-control bg-background p-2">
              {locale === "ar" ? ("أبجدهوز"[i] ?? i + 1) : String.fromCharCode(65 + i)}
            </span>
            <span>
              {c.label[locale]}{" "}
              {q.answer && c.code === q.answer && (
                <small className="block">{dict.reviewAdmin.correct}</small>
              )}
            </span>
          </p>
        ))}
      </div>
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
/** When a task is given, and what completes it. */
function TaskPlan({
  content,
  linkedTitle,
}: {
  content: Content;
  linkedTitle?: { en: string; ar: string | null } | null;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewTexts;
  const days = content.taskDates?.length
    ? content.taskDates
    : content.taskDate
      ? [content.taskDate]
      : [];
  const day = (value: string) =>
    formatDate(locale, new Date(`${value.slice(0, 10)}T00:00:00Z`), {
      timeZone: "UTC",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const related = dict.contentAdmin.add.related;
  const kind = content.link?.kind;
  const completes = !kind
    ? t.byParent
    : kind === "content"
      ? (locale === "ar" && linkedTitle?.ar) || linkedTitle?.en || related.gone
      : related[kind];
  return (
    <dl className="grid gap-x-4 gap-y-1 rounded-control bg-background p-4 whitespace-normal sm:grid-cols-[auto_1fr]">
      <dt className="font-bold">{t.appears}</dt>
      <dd>
        {content.starter ? t.starter : days.map(day).join(locale === "ar" ? "، " : ", ") || t.noDay}
      </dd>
      <dt className="font-bold">{t.completedBy}</dt>
      <dd>{completes}</dd>
    </dl>
  );
}
function Detail({ id }: { id: string }) {
  const { data, t, locale, token, reload, placeholder } = useRecords<{
    content: Content;
    today: string;
    timeZone: string;
    texts?: ReviewText[];
    linkedTitle?: { en: string; ar: string | null } | null;
  }>("/" + id);
  const { refresh } = useReview();
  const { dict } = useI18n();
  const session = useSession();
  const { state } = useLocation();
  const editor = state?.editor === true;
  const [note, setNote] = useState(""),
    [comment, setComment] = useState(""),
    [invalid, setInvalid] = useState(false),
    [date, setDate] = useState(""),
    // After approving: on a day they pick, or they publish it themselves (Mohammad, 2026-12-26)
    [when, setWhen] = useState<"day" | "hand">("day"),
    [modal, setModal] = useState<"approve" | "reject" | "undo">(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [sent, setSent] = useState(false),
    [unsaved, setUnsaved] = useState(false),
    [wordingSaved, setWordingSaved] = useState(false);
  async function act(action: "approve" | "reject" | "undo" | "comment") {
    const url =
      action === "comment" ? "review-comments" : action === "undo" ? "undo-approval" : action;
    const body =
      action === "approve"
        ? { ...(when === "day" && { publishDate: date }), ...(note.trim() ? { note } : {}) }
        : action === "reject"
          ? { notes: [note] }
          : action === "comment"
            ? { note: comment }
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
    if (action === "comment") setComment("");
    else setNote("");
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
      <div className={controls + " text-sm"}>
        {/* Details from Publish goes back there; Review from the queue */}
        <Link
          className={link}
          to={base + (state?.from === "publish" ? "publish" : "queue")}
          state={{ filters: state?.filters }}
        >
          {state?.from === "publish" ? t.publish : t.review}
        </Link>
        <bdi className="me-auto">{c.code ?? c._id}</bdi>
        <Link
          className={link}
          to={base + "queue/detail"}
          state={{ id, editor: !editor, filters: state?.filters, from: state?.from }}
        >
          {editor ? t.returnReview : t.editor}
        </Link>
        <Link className={link} to={base + "reports"} state={{ filters: "contentId=" + id }}>
          {t.reported}
        </Link>
      </div>
      <h1 className="text-3xl font-bold">{c.title}</h1>
      <p>
        {[
          c.code,
          t[c.type],
          c.domain ? t[c.domain] : c.type === "task" && t.familyTask,
          t[c.status],
          (c.ageBands?.length ? c.ageBands : [c.ageBand])
            .map((band) => ageLabel(band, locale))
            .join(", "),
          c.level
            ? t.level +
              " " +
              levelsOf(c)
                .map((level) => t[level])
                .join(", ")
            : c.type === "task" && t.allLevels,
          t.version + " " + c.version,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <div className="grid min-w-0 gap-5">
          {!!data.texts?.length && (
            <ReviewTexts
              id={id}
              token={token}
              texts={data.texts}
              editable={!editor && c.status === "in_review"}
              saved={wordingSaved}
              onDirty={setUnsaved}
              onSaved={() => {
                setWordingSaved(true);
                reload();
              }}
            />
          )}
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
            {c.type === "task" && <TaskPlan content={c} linkedTitle={data.linkedTitle} />}
            {[c.description, c.taskText, m?.title?.[locale], m?.text].map(
              (text, i) => text && <p key={i}>{text}</p>,
            )}
            {m?.slides?.map((s, i) => (
              <div key={i} className="rounded-control bg-background p-4">
                <h3 className="font-bold">{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
            {c.video?.status === "ready" && m?.format !== "video" && (
              <section className="grid gap-2">
                <h2 className="text-xl font-bold">{dict.reviewTexts.video}</h2>
                <Media id={id} token={token} video />
              </section>
            )}
            {!!m?.questions?.length && <h2 className="text-xl font-bold">{t.questions}</h2>}
            {m?.questions?.map((q, i) => (
              <QuestionPreview
                key={i}
                index={i}
                q={q}
                when={
                  c.video?.status !== "ready"
                    ? undefined
                    : q.at === undefined
                      ? dict.reviewTexts.afterVideo
                      : dict.reviewTexts.stopsAt.replace(
                          "{time}",
                          videoLength(Math.floor(q.at)) ?? "",
                        )
                }
              />
            ))}
            {(m?.format === "file" || m?.format === "video") && (
              <Media id={id} token={token} video={m.format === "video"} />
            )}
          </article>
        </div>
        <aside className="grid min-w-0 gap-5 [overflow-wrap:anywhere]">
          <section className={panel + " grid gap-4"}>
            <h2 className="text-xl font-bold">{t.decision}</h2>
            {c.status !== "in_review" && (
              <>
                <strong
                  className={
                    "rounded-control border p-3 " +
                    (c.status === "approved"
                      ? "border-emerald-500"
                      : c.status === "rejected"
                        ? "border-danger"
                        : "border-line")
                  }
                >
                  {t[c.status]}
                </strong>
              </>
            )}
            <p>
              {t.reviewer} {c.assignedReviewer?.name ?? t.unassigned}
            </p>
            {c.rejection?.notes.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
            {!editor && c.status === "in_review" && (
              <>
                <label>
                  {t.notes}
                  <textarea
                    className={field}
                    maxLength={500}
                    rows={4}
                    placeholder={t.writeNote}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <p className="text-sm text-ink-muted">{t.reasonRequired}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    disabled={busy || !note.trim()}
                    className="rounded-control bg-secondary py-2 font-bold text-primary disabled:opacity-50"
                    onClick={() => setModal("reject")}
                  >
                    {t.reject}
                  </button>
                  <button
                    disabled={busy || unsaved}
                    className={button}
                    onClick={() => {
                      setInvalid(false);
                      setModal("approve");
                    }}
                  >
                    {t.approve}
                  </button>
                </div>
                <small>{unsaved ? dict.reviewTexts.saveFirst : t.approvalHelp}</small>
              </>
            )}
            {c.status === "rejected" && <small>{t.fixFirst}</small>}
            {c.status === "approved" && (
              <>
                <p>{t.waitingPublish}</p>
                <p>
                  {c.publishDate ? (
                    <>
                      {t.schedule} <bdi>{c.publishDate}</bdi>
                    </>
                  ) : (
                    t.noDay
                  )}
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
          <section className={panel + " grid gap-4 text-sm"}>
            <h2 className="text-xl font-bold">{t.comments}</h2>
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
                  {t.writeComment}
                  <textarea
                    className={field}
                    rows={3}
                    maxLength={500}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                  />
                </label>
                <button
                  disabled={busy || !comment.trim()}
                  className="justify-self-start rounded-control bg-secondary px-4 py-2 font-bold text-primary disabled:opacity-50"
                  onClick={() => void act("comment")}
                >
                  {t.comment}
                </button>
              </>
            )}
          </section>
        </aside>
      </div>
      {modal && (
        <Dialog
          open
          title={t[modal] + " “" + c.title + "”" + (locale === "ar" ? "؟" : "?")}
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
                disabled={busy}
                onClick={() => {
                  if (modal === "approve" && when === "day" && (!date || date < data.today))
                    setInvalid(true);
                  else void act(modal);
                }}
              >
                {t.confirm}
              </button>
            </>
          }
        >
          {modal === "approve" ? (
            <>
              <fieldset className="mt-4 grid gap-2">
                <legend className="mb-2 font-bold">{t.whenLabel}</legend>
                {(["day", "hand"] as const).map((value) => (
                  <label key={value} className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="approve-when"
                      className="size-5 shrink-0 accent-primary"
                      checked={when === value}
                      onChange={() => {
                        setInvalid(false);
                        setWhen(value);
                      }}
                    />
                    {value === "day" ? t.onDay : t.byHand}
                  </label>
                ))}
              </fieldset>
              {when === "day" && (
                <label className="my-4 block">
                  {t.dayRequired} <bdi>{data.timeZone}</bdi>
                  <input
                    required
                    type="date"
                    aria-invalid={invalid}
                    className={field + " aria-invalid:border-danger"}
                    min={data.today}
                    value={date}
                    onChange={(e) => {
                      setInvalid(false);
                      setDate(e.target.value);
                    }}
                  />
                </label>
              )}
              {invalid && (
                <p className="text-danger" role="alert">
                  {t.chooseDay}
                </p>
              )}
              <p className={when === "hand" ? "mt-4" : undefined}>
                {when === "day" ? t.manual : t.byHandHelp}
              </p>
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

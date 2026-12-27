import type { Dispatch, SetStateAction } from "react";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { Link } from "react-router";
import { formatDate } from "@/shared/i18n/format";
import { controls, panel, link } from "@/features/review/components/controls";
import { type ReviewText, ReviewTexts } from "@/features/review/components/review-texts";
import { videoLength } from "@/features/content/utils/add-planet";
import { type Words, type Question, QuestionPreview, Media } from "./question-preview";
import type { Content } from "./detail-types";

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

type DetailHeaderProps = {
  base: string;
  state: { filters?: unknown; from?: unknown } | null;
  t: Dictionary["reviewAdmin"];
  c: Content;
  id: string;
  editor: boolean;
};

/** The title, and the way back. */
export function DetailHeader({ base, state, t, c, id, editor }: DetailHeaderProps) {
  return (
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
  );
}

type DetailPreviewProps = {
  data: {
    content: Content;
    today: string;
    timeZone: string;
    texts?: ReviewText[];
    linkedTitle?: { en: string; ar: string | null } | null;
  };
  id: string;
  token: string;
  editor: boolean;
  c: Content;
  wordingSaved: boolean;
  setUnsaved: Dispatch<SetStateAction<boolean>>;
  setWordingSaved: Dispatch<SetStateAction<boolean>>;
  reload: () => void;
  t: Dictionary["reviewAdmin"];
  m:
    | {
        format: string;
        title?: Words;
        text?: string;
        slides?: { title: string; text: string }[];
        questions?: Question[];
      }
    | undefined;
  locale: "en" | "ar";
};

/** The content as a child gets it. */
export function DetailPreview({
  data,
  id,
  token,
  editor,
  c,
  wordingSaved,
  setUnsaved,
  setWordingSaved,
  reload,
  t,
  m,
  locale,
}: DetailPreviewProps) {
  const { dict } = useI18n();
  return (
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
                  : dict.reviewTexts.stopsAt.replace("{time}", videoLength(Math.floor(q.at)) ?? "")
            }
          />
        ))}
        {(m?.format === "file" || m?.format === "video") && (
          <Media id={id} token={token} video={m.format === "video"} />
        )}
      </article>
    </div>
  );
}

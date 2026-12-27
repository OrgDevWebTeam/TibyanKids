import type { Dispatch, SetStateAction } from "react";
import type { Dictionary } from "@/shared/i18n/locale-data";
import { panel, field } from "@/features/review/components/controls";
import type { Content } from "./detail-types";

type CommentsCardProps = {
  t: Dictionary["reviewAdmin"];
  c: Content;
  locale: "en" | "ar";
  sent: boolean;
  editor: boolean;
  comment: string;
  setComment: Dispatch<SetStateAction<string>>;
  busy: boolean;
  act: (action: "approve" | "reject" | "undo" | "comment") => Promise<void>;
};

/** The reviewers' comments. */
export function CommentsCard({
  t,
  c,
  locale,
  sent,
  editor,
  comment,
  setComment,
  busy,
  act,
}: CommentsCardProps) {
  return (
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
  );
}

import { useState, useEffect } from "react";
import { apiDownload } from "@/shared/api/client";
import { useI18n } from "@/shared/i18n/locale-data";
import { link } from "@/features/review/components/controls";

export type Words = { ar: string; en: string };
export type Question = {
  prompt: string | Words;
  options?: string[];
  choices?: { code: string; label: Words }[];
  answer?: string;
  /** The second of the video that stops for it. */
  at?: number;
  audioUrl?: string;
};

/** A question as the child sees it. */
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
/** The item's picture or video. */
export function Media({ id, token, video }: { id: string; token: string; video: boolean }) {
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

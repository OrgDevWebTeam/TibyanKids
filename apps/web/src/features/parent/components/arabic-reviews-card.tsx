import { useEffect, useId, useState } from "react";
import { type ArabicReviews, getArabicReviews } from "@/features/parent/utils/arabic-reviews";
import { fill, isolate } from "@/shared/utils/session-format";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { CHIP } from "./domain-bars";
import { TeacherVoice } from "./review-clips";

// Arabic reading (not in the design): the words and sentences a teacher checks because the child
// read them three times with no right reading, and what the teacher said. Only when there are any.

const SHOWN = 5;

/** What the child practised in Arabic. */
export function ArabicReviewsCard({ childId, card }: { childId: string; card: string }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress.arabic;
  const id = useId();
  const [data, setData] = useState<ArabicReviews>();

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let current = true;
    void getArabicReviews(session.token, childId).then((answer) => {
      if (current && answer.ok) setData(answer.data);
    });
    return () => {
      current = false;
    };
  }, [childId]);

  if (!data || data.waiting.length + data.reviews.length === 0) return null;
  const day = (iso: string) =>
    formatDate(locale, new Date(iso), { day: "numeric", month: "short" });
  const rows = [
    ...data.waiting.map((item) => ({
      ...item,
      line: fill(t.read, { day: day(item.recordedAt) }),
      comment: null,
      attemptId: undefined,
      voice: null,
      chip: t.waiting,
      good: false,
    })),
    ...data.reviews.map((item) => ({
      ...item,
      line: fill(t.reviewed, {
        teacher: isolate(item.teacherName ?? dict.quranProgress.teacher),
        day: day(item.reviewedAt),
      }),
      chip: t.decisions[item.decision],
      good: item.decision === "correct",
    })),
  ].slice(0, SHOWN);

  return (
    <section aria-labelledby={id} className={card}>
      <div className="flex flex-col">
        <h3 id={id} className="text-lg leading-6 font-bold text-ink">
          {t.title}
        </h3>
        <p className="text-sm leading-5 font-medium text-ink-muted rtl:leading-6">{t.hint}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {rows.map((row) => (
          <li key={row.id} className="flex items-start gap-4 rounded-2xl bg-raised p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p lang="ar" dir="rtl" className="self-start text-xl leading-9 font-bold text-ink">
                {row.text}
              </p>
              <p className="text-sm leading-5 font-medium text-ink-muted">{row.line}</p>
              {row.comment && (
                <p className="leading-6 font-medium whitespace-pre-line text-ink">
                  <bdi>{row.comment}</bdi>
                </p>
              )}
              <TeacherVoice childId={childId} attemptId={row.attemptId ?? null} voice={row.voice} />
            </div>
            <span
              className={`${CHIP} shrink-0 ${row.good ? "bg-success-tint text-success" : "bg-warning-tint text-warning"}`}
            >
              {row.chip}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

import { StoryNote } from "@/features/parent/components/task-parts";
import { useId } from "react";
import { CheckIcon } from "@/shared/components/dashboard-icons";
import { isolate } from "@/shared/utils/session-format";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CHIP } from "@/features/parent/components/domain-bars";
import { TeacherVoice } from "@/features/parent/components/review-clips";
import type { WeekReview, WeekTask } from "@/features/parent/utils/week-overview";
import { shortDay } from "./week-days";

/**
 * The week's tasks that were done, or were not: each with its title, what it says, its day, its subject
 * and the answer.
 */
export function TaskList({ title, tasks }: { title: string; tasks: WeekTask[] }) {
  const { dict, locale } = useI18n();
  const id = useId();
  if (tasks.length === 0) return null;
  const says = ({ text }: WeekTask) =>
    locale === "ar" ? (text.ar ?? text.en) : (text.en ?? text.ar);
  return (
    <div className="flex flex-col gap-3">
      <h4 id={id} className="leading-6 font-bold text-ink-muted">
        {title}
      </h4>
      <ul aria-labelledby={id} className="flex flex-col gap-3">
        {tasks.map((task) => (
          <li key={task.id} className="flex items-start gap-3 rounded-2xl bg-raised p-3">
            <span
              aria-hidden="true"
              className={`grid size-6 shrink-0 place-items-center rounded-full text-sm leading-none font-bold ${
                task.done ? "bg-success-tint text-success" : "bg-warning-tint text-warning"
              }`}
            >
              {task.done ? <CheckIcon className="size-4" /> : "–"}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="leading-6 font-bold text-ink">
                <bdi>{(locale === "ar" && task.title.ar) || task.title.en}</bdi>
              </span>
              {says(task) && (
                <span dir="auto" className="text-start leading-6 font-medium text-ink">
                  {says(task)}
                </span>
              )}
              {task.story && <StoryNote t={dict.familyTasks} locale={locale} story={task.story} />}
              <span className="text-sm leading-5 font-medium text-ink-muted">
                {[
                  formatDate(locale, new Date(task.assignedAt), shortDay),
                  task.forParent && task.done && dict.familyTasks.status.completed,
                  task.domain && dict.growth.domains[task.domain],
                  task.observation && dict.familyTasks.answered[task.observation],
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One review: what was read, or the lesson; who and when; the decision, and what they wrote. */
export function ReviewRow({ review, childId }: { review: WeekReview; childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const place =
    review.surah && review.ayah !== null
      ? dict.quranProgress.place
          .replace("{surah}", review.surah[locale])
          .replace("{ayah}", formatNumber(locale, review.ayah))
      : null;
  const title =
    place ?? review.text ?? (review.kind === "session" ? t.reviewLesson : t.reviewReading);
  return (
    <li className="flex items-start gap-3 rounded-2xl bg-raised p-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="leading-6 font-bold text-ink">
          <bdi>{title}</bdi>
        </p>
        <p className="text-sm leading-5 font-medium text-ink-muted">
          {dict.quranProgress.arabic.reviewed
            .replace("{teacher}", isolate(review.teacherName ?? dict.quranProgress.teacher))
            .replace("{day}", formatDate(locale, new Date(review.at), shortDay))}
        </p>
        {review.comment && (
          <p className="mt-1 leading-6 font-medium whitespace-pre-line text-ink">
            <bdi>{review.comment}</bdi>
          </p>
        )}
        {review.voice && (
          <div className="mt-2">
            <TeacherVoice
              childId={childId}
              attemptId={review.attemptId ?? null}
              voice={review.voice}
            />
          </div>
        )}
      </div>
      {review.decision && (
        <span
          className={`${CHIP} shrink-0 ${review.decision === "correct" ? "bg-success-tint text-success" : "bg-warning-tint text-warning"}`}
        >
          {dict.quranProgress.arabic.decisions[review.decision]}
        </span>
      )}
    </li>
  );
}

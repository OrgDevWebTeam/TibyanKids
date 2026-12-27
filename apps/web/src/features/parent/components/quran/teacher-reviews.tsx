import { Button } from "@tibyan/ui";
import { useState } from "react";
import { fill } from "@/shared/utils/auth-rules";
import { GraduationCapIcon } from "@/shared/components/dashboard-icons";
import { Avatar } from "@/shared/components/frame-look";
import type { Review } from "@/features/parent/utils/quran-progress";
import { isolate } from "@/shared/utils/session-format";
import { formatAgo, formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { CHIP } from "@/features/parent/components/domain-bars";
import { RecordingClip, TeacherVoice } from "@/features/parent/components/review-clips";
import { DASHED, TINT, Part, Card } from "./quran-look";
import { usePlace } from "./quran-rows";

/** How many reviews show before "Show all". */
const REVIEWS_SHOWN = 3;

/**
 * What the teacher said about each recording, the newest first. Before any review it still shows, with what will appear here.
 */
export function TeacherReviews({ reviews }: { reviews: Review[] }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const [all, setAll] = useState(false);
  const shown = all ? reviews : reviews.slice(0, REVIEWS_SHOWN);

  return (
    <Card icon={GraduationCapIcon} title={t.reviews} hint={t.reviewsHint}>
      {reviews.length === 0 ? (
        <div className={`${DASHED} flex flex-col gap-1 px-6 py-6 text-center`}>
          <p className="leading-6 font-bold text-ink">{t.noReview}</p>
          <p className="text-sm leading-5 font-medium text-ink-muted">{t.noReviewBody}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((review) => (
            <ReviewRow key={`${review.attemptId}-${review.reviewedAt}`} review={review} />
          ))}
        </ul>
      )}
      {reviews.length > REVIEWS_SHOWN && (
        <Button
          variant="ghost"
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
          className="self-start"
        >
          {all ? t.showLess : fill(t.showAll, { count: formatNumber(locale, reviews.length) })}
        </Button>
      )}
    </Card>
  );
}

/** One review: the recording it is about, the decision, and only what the teacher sent. */
function ReviewRow({ review }: { review: Review }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const child = useSelectedChild();
  const place = usePlace();
  const name = review.teacher?.name ?? t.teacher;
  return (
    <li className={`${TINT} flex flex-col gap-4 p-4`}>
      <div className="flex items-start gap-3">
        <Avatar name={name} size="row" letters={2} />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="leading-6 font-bold text-ink">{place(review.name, review.ayah)}</p>
          <p className="text-sm leading-5 font-bold text-ink">
            {fill(t.reviewedBy, { teacher: isolate(name) })}
          </p>
          <p className="text-sm leading-5 font-medium text-ink-muted">
            {formatAgo(locale, new Date(review.reviewedAt), new Date())}
          </p>
        </div>
        <span
          className={`${CHIP} shrink-0 ${review.decision === "correct" ? "bg-success-tint text-success" : "bg-warning-tint text-warning"}`}
        >
          {t.arabic.decisions[review.decision]}
        </span>
      </div>
      {review.hasRecording && (
        <Part label={fill(t.childRecording, { name: isolate(child.name) })}>
          <RecordingClip childId={child.id} attemptId={review.attemptId} ayah={review.ayah} />
        </Part>
      )}
      {review.comment && (
        <Part label={t.note}>
          <p className="border-s-4 border-primary ps-3 leading-6 font-medium whitespace-pre-line text-ink rtl:leading-7">
            <bdi>{review.comment}</bdi>
          </p>
        </Part>
      )}
      {review.voice && (
        <Part label={t.voiceNote}>
          <TeacherVoice childId={child.id} attemptId={review.attemptId} voice={review.voice} />
        </Part>
      )}
    </li>
  );
}

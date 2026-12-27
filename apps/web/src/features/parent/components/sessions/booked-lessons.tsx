import type { ChildDetails } from "@/shared/api/children-api";
import type { NotedSession } from "@/features/parent/hooks/use-new-notes";
import type { FamilyPlan } from "@/shared/utils/family-plan";
import { buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { VideoIcon } from "@/shared/components/session-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { SESSIONS_CARD } from "@/features/parent/components/sessions-header";
import { ReviewTeacherCard } from "@/features/parent/components/review-teacher-card";
import { TeacherNotesCard } from "@/features/parent/components/teacher-notes-card";

type SessionsHelpProps = {
  canBookMore: boolean;
  plan: FamilyPlan | undefined;
  bookLabel: string;
  notes: NotedSession[];
  childName: (childId: string) => string;
  kids: ChildDetails[];
};

/** What one-to-one sessions are and how to join. */
export function SessionsHelp({
  canBookMore,
  plan,
  bookLabel,
  notes,
  childName,
  kids,
}: SessionsHelpProps) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <section aria-labelledby="book-one-to-one" className={SESSIONS_CARD}>
        <h2 id="book-one-to-one" className="leading-[22px] font-bold text-ink">
          {t.oneToOne.title}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
          {canBookMore
            ? t.oneToOne.body
            : plan?.limits.oneToOne === 0
              ? dict.planLimit.noSessions
              : dict.planLimit.sessionsUsed}
        </p>
        <Link
          to={`/${locale}/dashboard/sessions/book`}
          className={buttonClasses("secondary", "md", true)}
        >
          {bookLabel}
        </Link>
      </section>

      <TeacherNotesCard notes={notes} nameOf={childName} />

      <ReviewTeacherCard kids={kids} plan={plan} />

      {/* On phones How joining works comes first, after the notes, as in the Mobile frames. */}
      <section
        aria-labelledby="how-joining-works"
        className={`${SESSIONS_CARD} max-xl:order-first`}
      >
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
            <VideoIcon />
          </span>
          <h2 id="how-joining-works" className="leading-[22px] font-bold text-ink">
            {t.joining.title}
          </h2>
        </div>
        <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
          {t.joining.body}
        </p>
      </section>
    </div>
  );
}

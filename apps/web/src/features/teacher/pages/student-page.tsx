import { Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { Link, useLoaderData, useLocation, useNavigate, useRevalidator } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { ArrowBackIcon, LockIcon } from "@/shared/components/dashboard-icons";
import { TeacherPlanets } from "@/features/teacher/components/teacher-planets";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { type Ayah, listAyat } from "@/shared/api/quran-api";
import { fill, isolate } from "@/shared/utils/session-format";
import { type FocusArea, focusAreas, lastAyahOf } from "@/features/teacher/utils/review-format";
import { subjectOf } from "@/features/teacher/utils/student-format";
import { type MyStudent, listMyStudents } from "@/features/teacher/api/students-api";
import { repeatedErrorCodes } from "@/features/teacher/api/notes-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { ReasonDialog } from "@/features/teacher/components/reason-dialog";
import { MemorizedSurahs } from "@/features/teacher/components/memorized-surahs";
import { LearningContextCard } from "@/features/teacher/components/recitation-history";
import { Initial, reviewLine } from "@/features/teacher/components/students-parts";

// A student's details (Figma "Teacher dashboard", 12 · My students, Student details), and "Not
// assigned (access blocked)" for a child who is not, or no longer, the teacher's. The child chosen
// in the list stays in the history entry (`location.state`), not in the address. The API never
// names a child who is not assigned, so neither does the blocked page.

type Data = { students: ApiResult<MyStudent[]>; ayat: Ayah[] };

/** Reads the teacher's children. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [students, ayat] = await Promise.all([
    listMyStudents(session.token),
    listAyat(session.token),
  ]);
  return { students, ayat: ayat.ok ? ayat.data : [] };
}

/** The areas the child keeps making mistakes in; undefined while they load. */
function useFocus(childId: string | undefined) {
  const [focus, setFocus] = useState<FocusArea[]>();
  useEffect(() => {
    const session = getSession();
    if (!childId || session.status !== "signed-in") return;
    let current = true;
    void repeatedErrorCodes(session.token, childId).then((result) => {
      if (current) setFocus(result.ok ? focusAreas(result.data) : []);
    });
    return () => {
      current = false;
    };
  }, [childId]);
  return focus;
}

/** One child of the teacher. */
export function Component() {
  const { students, ayat } = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const t = dict.teacher.students;
  const childId = (useLocation().state as { childId?: string } | null)?.childId;
  const child = students.ok ? students.data.find((item) => item.id === childId) : undefined;
  const focus = useFocus(child?.reasonRequired ? undefined : child?.id);
  const { revalidate } = useRevalidator();
  const navigate = useNavigate();

  const back = (
    <Link
      to={`/${locale}/teacher/students`}
      className={`inline-flex items-center gap-2 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
    >
      <ArrowBackIcon className="size-5 shrink-0 rtl:-scale-x-100" />
      {t.back}
    </Link>
  );

  if (!students.ok) {
    return (
      <>
        <PageTitle title={t.title} />
        {back}
        <LoadFailed />
      </>
    );
  }

  if (!child) return <Blocked />;

  if (child.reasonRequired) {
    return (
      <>
        <PageTitle title={t.title} />
        {back}
        <ReasonDialog
          childId={child.id}
          opened={() => void revalidate()}
          cancel={() => void navigate(`/${locale}/teacher/students`)}
        />
      </>
    );
  }

  const subject = subjectOf(child);
  const surah = child.current && (locale === "ar" ? child.current.name.ar : child.current.name.en);
  const last = child.current && lastAyahOf(ayat, child.current.surah);

  return (
    <>
      <PageTitle title={child.name} />
      <TeacherPlanets page="student" />
      <div className="relative z-10 flex flex-col gap-6">
        {back}
        <header className="flex items-center gap-4">
          <Initial name={child.name} large />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl leading-9 font-bold text-ink">{child.name}</h1>
            <p className="text-sm leading-5 font-medium text-ink-muted">
              {fill(t.assignedSubject, { subject: t.subjects[subject] })}
            </p>
          </div>
        </header>
        {focus === undefined && subject === "quran" ? (
          <Skeleton className="h-80 w-full" />
        ) : (
          <LearningContextCard
            intro={fill(t.detailsIntro, { child: isolate(child.name) })}
            level={child.level ? dict.spaceHome.levelNames[child.level] : t.unassigned}
            focus={subject === "quran" ? (focus ?? []) : []}
            surahLine={
              subject === "arabic"
                ? undefined
                : surah && last
                  ? fill(dict.teacher.recitation.surahRange, { surah, last: String(last) })
                  : (surah ?? t.noneYet)
            }
            lastReview={reviewLine(t, locale, child)}
          />
        )}
        <MemorizedSurahs key={child.id} childId={child.id} childName={child.name} />
      </div>
    </>
  );
}

/** Not assigned (access blocked): the lock, and why nothing is shown. */
function Blocked() {
  const { dict } = useI18n();
  const t = dict.teacher.students;
  return (
    <>
      <PageTitle title={t.blockedTitle} />
      <TeacherPlanets page="student" />
      <div className="relative z-10 flex flex-col gap-6">
        <section className={`${TEACHER_CARD} items-center px-6 py-10 text-center lg:py-16`}>
          <span
            aria-hidden="true"
            className="grid size-20 place-items-center rounded-full bg-secondary text-primary"
          >
            <LockIcon className="size-9" />
          </span>
          <h1 className="max-w-[480px] text-2xl leading-9 font-bold text-ink">{t.blockedTitle}</h1>
          <p className="max-w-[480px] leading-7 font-medium text-ink-muted">{t.blockedBody}</p>
        </section>
      </div>
    </>
  );
}

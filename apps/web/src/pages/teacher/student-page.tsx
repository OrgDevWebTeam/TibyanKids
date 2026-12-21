import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { Link, useLoaderData, useLocation, useNavigate, useRevalidator } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { ArrowBackIcon, LockIcon } from "@/features/dashboard/dashboard-icons";
import { DashboardPlanets } from "@/features/dashboard/dashboard-planets";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { TEACHER_CARD } from "@/features/dashboard/teacher-frame";
import { type Ayah, listAyat } from "@/features/quran/quran-api";
import { fill, isolate } from "@/features/sessions/session-format";
import { type FocusArea, focusAreas, lastAyahOf } from "@/features/teacher/review-format";
import { subjectOf } from "@/features/teacher/student-format";
import {
  type MyStudent,
  type RepeatLessonResult,
  listMyStudents,
  repeatQuranLesson,
  repeatedErrorCodes,
} from "@/features/teacher/teacher-api";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { ReasonDialog } from "./reason-dialog";
import { LearningContextCard } from "./recitation-parts";
import { Initial, reviewLine } from "./students-parts";

// A student's details (Figma "Teacher dashboard", 12 · My students, Student details), and "Not
// assigned (access blocked)" for a child who is not, or no longer, the teacher's. The child chosen
// in the list stays in the history entry (`location.state`), not in the address. The API never
// names a child who is not assigned, so neither does the blocked page.

type Data = { students: ApiResult<MyStudent[]>; ayat: Ayah[] };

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
      <DashboardPlanets page="teacherStudent" />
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
        {subject !== "arabic" && <RepeatLesson childId={child.id} />}
      </div>
    </>
  );
}

const REPEAT_NOTICE = {
  asked: "asked",
  "lesson-open": "open",
  "no-lesson": "none",
  failed: "failed",
} as const;

/** "Repeat lesson": the child's last Quran lesson again, which only the teacher can ask for. */
function RepeatLesson({ childId }: { childId: string }) {
  const { dict } = useI18n();
  const t = dict.teacher.students.repeatLesson;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RepeatLessonResult>();

  async function repeat() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setBusy(true);
    setResult(await repeatQuranLesson(session.token, childId));
    setBusy(false);
  }

  return (
    <section className={TEACHER_CARD} aria-labelledby="repeat-lesson">
      <h2 id="repeat-lesson" className="text-lg leading-7 font-bold text-ink">
        {t.title}
      </h2>
      <p className="text-sm leading-5 text-ink-muted">{t.body}</p>
      {result && (
        <AlertBanner tone={result === "asked" ? "success" : "danger"}>
          {t[REPEAT_NOTICE[result]]}
        </AlertBanner>
      )}
      <Button className="self-start" loading={busy} onClick={() => void repeat()}>
        {t.button}
      </Button>
    </section>
  );
}

/** Not assigned (access blocked): the lock, and why nothing is shown. */
function Blocked() {
  const { dict } = useI18n();
  const t = dict.teacher.students;
  return (
    <>
      <PageTitle title={t.blockedTitle} />
      <DashboardPlanets page="teacherStudent" />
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

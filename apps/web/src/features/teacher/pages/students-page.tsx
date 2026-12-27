import { isPlanLimit } from "@/shared/components/plan-limit";
import { useState, useId } from "react";
import { LEVEL_NAMES, type LevelName } from "@/shared/api/rewards-api";
import { DashboardDialog } from "@/shared/components/dashboard-dialog";
import { AlertBanner, Button, SelectField } from "@tibyan/ui";
import { Link, useLoaderData } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { ChevronForwardIcon, PencilIcon } from "@/shared/components/dashboard-icons";
import { TeacherPlanets } from "@/features/teacher/components/teacher-planets";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { SuccessToast, TEACHER_CARD, TeacherPageHeader } from "@/shared/components/teacher-frame";
import { fill, isolate } from "@/shared/utils/session-format";
import { subjectOf } from "@/features/teacher/utils/student-format";
import {
  type MyStudent,
  assignStudentLevel,
  listMyStudents,
} from "@/features/teacher/api/students-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { Fact, Initial, reviewLine } from "@/features/teacher/components/students-parts";

// My students (Figma "Teacher dashboard", 12 · My students, Assigned only): the children assigned
// to the teacher now, each with what helps teach them (GET /teacher/children). "Request support
// access" waits for its design and API, so it is left out.

type Data = { students: ApiResult<MyStudent[]> };

/** Reads the teacher's children. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return { students: await listMyStudents(session.token) };
}

/** The children of the teacher. */
export function Component() {
  const { students } = useLoaderData<Data>();
  const { dict } = useI18n();
  const t = dict.teacher.students;

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPlanets page="students" />
      {/* Above the planets, which sit behind the cards. */}
      <div className="relative z-10 flex flex-col gap-6 lg:gap-8">
        <TeacherPageHeader title={t.title} subtitle={t.subtitle} />
        <AlertBanner tone="info" title={t.bannerTitle}>
          <p className="leading-6 font-medium">{t.bannerBody}</p>
        </AlertBanner>
        {!students.ok ? (
          <LoadFailed />
        ) : students.data.length === 0 ? (
          <p className={`${TEACHER_CARD} leading-6 font-medium text-ink-muted`}>{t.empty}</p>
        ) : (
          <ul className="flex flex-col gap-4 lg:gap-6">
            {students.data.map((child) => (
              <li key={child.id}>
                <StudentCard child={child} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** One child: name, then Level, Current surah (or Subject), Last review and Session notes. */
function StudentCard({ child }: { child: MyStudent }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.students;
  const [saved, setSaved] = useState<LevelName>();
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState(false);
  const level = saved ?? child.level;
  const names = dict.spaceHome.levelNames;
  const arabic = subjectOf(child) === "arabic";
  const surah = child.current && (locale === "ar" ? child.current.name.ar : child.current.name.en);

  return (
    <div
      className={`${TEACHER_CARD} relative grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-5 hover:border-primary lg:grid-cols-[minmax(180px,1.2fr)_repeat(4,minmax(0,1fr))_auto] ${FOCUS_RING}`}
    >
      <Link
        to={`/${locale}/teacher/students/details`}
        state={{ childId: child.id }}
        aria-label={fill(t.open, { child: isolate(child.name) })}
        className={`absolute inset-0 rounded-card ${FOCUS_RING}`}
      />
      <div className="flex min-w-0 items-center gap-4">
        <Initial name={child.name} />
        <div className="flex min-w-0 flex-col">
          <p className="truncate leading-6 font-bold text-ink">{child.name}</p>
          <p className="text-sm leading-5 font-medium text-ink-muted">{t.assigned}</p>
        </div>
      </div>
      <ChevronForwardIcon className="col-start-2 row-start-1 size-6 shrink-0 text-ink lg:col-start-6 rtl:-scale-x-100" />
      <dl className="col-span-2 grid grid-cols-2 gap-x-4 gap-y-5 lg:col-span-4 lg:col-start-2 lg:row-start-1 lg:grid-cols-4">
        <Fact
          label={t.level}
          value={
            <span className="flex items-center gap-1">
              {level ? names[level] : t.unassigned}
              <button
                className={`relative -my-2 grid size-9 shrink-0 place-items-center rounded-full text-primary hover:bg-background ${FOCUS_RING}`}
                aria-label={fill(t.editLevel, { child: isolate(child.name) })}
                onClick={() => {
                  setToast(false);
                  setEditing(true);
                }}
              >
                <PencilIcon className="size-4" />
              </button>
            </span>
          }
        />
        {arabic ? (
          <Fact label={t.subject} value={t.subjects.arabic} />
        ) : (
          <Fact
            label={t.currentSurah}
            value={child.reasonRequired ? t.reason.needed : (surah ?? t.noneYet)}
          />
        )}
        <Fact
          label={t.lastReview}
          value={child.reasonRequired ? t.reason.needed : reviewLine(t, locale, child)}
        />
        <Fact
          label={t.sessionNotes}
          value={
            child.messagesSent > 0
              ? fill(t.notesFromYou, { count: String(child.messagesSent) })
              : t.noneYet
          }
        />
      </dl>
      {editing && (
        <LevelDialog
          child={child}
          level={level}
          close={() => setEditing(false)}
          onSaved={(value) => {
            setSaved(value);
            setEditing(false);
            setToast(true);
          }}
        />
      )}
      {toast && saved && (
        <SuccessToast
          title={t.levelSaved}
          body={child.name + " · " + names[saved]}
          closeLabel={dict.teacher.profile.close}
          onClose={() => setToast(false)}
        />
      )}
    </div>
  );
}

/** Gives a child a level. */
function LevelDialog({
  child,
  level,
  close,
  onSaved,
}: {
  child: MyStudent;
  level: LevelName | null;
  close: () => void;
  onSaved: (value: LevelName) => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.students;
  const id = useId();
  const [draft, setDraft] = useState(level);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<"plan" | "other" | false>(false);
  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    setFailed(false);
    const session = getSession();
    const result =
      session.status === "signed-in" && (await assignStudentLevel(session.token, child.id, draft));
    if (result && result.ok) {
      onSaved(result.data.level);
      return;
    }
    setSaving(false);
    setFailed(result && isPlanLimit(result.error) ? "plan" : "other");
  }
  return (
    <DashboardDialog open labelledBy={id} width="max-w-md" onEscape={saving ? undefined : close}>
      <h2 id={id} className="text-xl font-bold">
        <bdi>{child.name}</bdi>
      </h2>
      <SelectField
        id={id + "-level"}
        required
        disabled={saving}
        label={t.studentLevel}
        value={draft ?? ""}
        options={[
          ...(!level ? [{ value: "", label: t.unassigned }] : []),
          ...LEVEL_NAMES.map((value) => ({ value, label: dict.spaceHome.levelNames[value] })),
        ]}
        onChange={(event) => {
          setFailed(false);
          setDraft(LEVEL_NAMES.find((value) => value === event.target.value) ?? null);
        }}
      />
      {failed && (
        <p role="alert" className="text-danger">
          {failed === "plan" ? t.levelNotInPlan : t.levelFailed}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={saving} onClick={close}>
          {t.cancelLevel}
        </Button>
        <Button disabled={!draft} loading={saving} onClick={save}>
          {t.saveLevel}
        </Button>
      </div>
    </DashboardDialog>
  );
}

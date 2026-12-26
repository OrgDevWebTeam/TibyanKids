import { AlertBanner, SelectField } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { PlanButton } from "@/components/plan-limit";
import {
  type ReviewTeachers,
  getReviewTeachers,
  saveReviewTeacher,
} from "@/features/sessions/sessions-api";
import { fill, isolate } from "@/features/sessions/session-format";
import { type FamilyPlan, isFree } from "@/features/subscription/family-plan";
import { useI18n } from "@/i18n/locale-data";
import { type Subject } from "@/lib/api/teacher-profile";
import { getSession } from "@/lib/session/session-store";
import { SESSIONS_CARD } from "./sessions-header";

// Who reviews each child's recitations and Arabic reading (not in the design): the first teacher of
// the subject the child had a one-to-one session with, until the parent chooses another of the
// child's teachers here.

type Kid = { id: string; name: string; status: string };

const SUBJECTS: Subject[] = ["quran", "arabic"];

export function ReviewTeacherCard({ kids, plan }: { kids: Kid[]; plan: FamilyPlan | undefined }) {
  const { dict } = useI18n();
  const t = dict.sessions.reviewTeacher;
  const [choices, setChoices] = useState<ReadonlyMap<string, ReviewTeachers>>(new Map());
  const childIds = kids
    .filter((kid) => kid.status === "active")
    .map((kid) => kid.id)
    .join(",");

  useEffect(() => {
    const session = getSession();
    if (!childIds || session.status !== "signed-in") return;
    let current = true;
    void Promise.all(
      childIds
        .split(",")
        .map(async (id) => [id, await getReviewTeachers(session.token, id)] as const),
    ).then((answers) => {
      if (!current) return;
      setChoices(
        new Map(answers.flatMap(([id, answer]) => (answer.ok ? [[id, answer.data] as const] : []))),
      );
    });
    return () => {
      current = false;
    };
  }, [childIds]);

  if (plan?.limits.teacherReview === false) {
    return (
      <section aria-labelledby="review-teacher" className={SESSIONS_CARD}>
        <h2 id="review-teacher" className="leading-[22px] font-bold text-ink">
          {t.title}
        </h2>
        <p className={`${LINE} text-ink-muted`}>{dict.planLimit.noReview}</p>
        <PlanButton free={isFree(plan)} />
      </section>
    );
  }
  if (choices.size === 0) return null;
  return (
    <section aria-labelledby="review-teacher" className={SESSIONS_CARD}>
      <h2 id="review-teacher" className="leading-[22px] font-bold text-ink">
        {t.title}
      </h2>
      <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">{t.body}</p>
      {kids.map((kid) => {
        const choice = choices.get(kid.id);
        return (
          choice && (
            <ChildChoices
              key={kid.id}
              kid={kid}
              choice={choice}
              onSaved={(saved) => setChoices((all) => new Map(all).set(kid.id, saved))}
            />
          )
        );
      })}
    </section>
  );
}

const LINE = "text-sm leading-[22px] font-medium rtl:leading-6";

function ChildChoices({
  kid,
  choice,
  onSaved,
}: {
  kid: Kid;
  choice: ReviewTeachers;
  onSaved: (saved: ReviewTeachers) => void;
}) {
  const { dict } = useI18n();
  const t = dict.sessions.reviewTeacher;
  const child = isolate(kid.name);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"saved" | "failed">();

  async function choose(subject: Subject, teacherId: string) {
    const session = getSession();
    if (session.status !== "signed-in" || busy) return;
    setBusy(true);
    setResult(undefined);
    const answer = await saveReviewTeacher(session.token, kid.id, subject, teacherId);
    setBusy(false);
    setResult(answer.ok ? "saved" : "failed");
    if (answer.ok) onSaved(answer.data);
  }

  const reviewed = SUBJECTS.filter((subject) => choice[subject].reviewTeacherId !== null);
  if (reviewed.length === 0) {
    return <p className={`${LINE} text-ink`}>{fill(t.none, { child })}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {SUBJECTS.map((subject) => {
        const { reviewTeacherId, teachers } = choice[subject];
        const names = { child, subject: dict.sessions.subjects[subject] };
        if (reviewTeacherId === null) {
          return (
            <p key={subject} className={`${LINE} text-ink`}>
              {fill(t.noneOf, names)}
            </p>
          );
        }
        return (
          <SelectField
            key={subject}
            id={`review-teacher-${kid.id}-${subject}`}
            label={fill(t.label, names)}
            options={teachers.map(({ id, name }) => ({
              value: id,
              label: name ?? dict.sessions.teacherFallback,
            }))}
            value={reviewTeacherId}
            disabled={teachers.length < 2 || busy}
            onChange={(event) => void choose(subject, event.target.value)}
          />
        );
      })}
      {reviewed.every((subject) => choice[subject].teachers.length < 2) && (
        <p className={`${LINE} text-ink-muted`}>{fill(t.only, { child })}</p>
      )}
      <p role="status" className={`${LINE} text-success empty:hidden`}>
        {result === "saved" && fill(t.saved, { child })}
      </p>
      {result === "failed" && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
    </div>
  );
}

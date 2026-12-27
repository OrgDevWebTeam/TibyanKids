import { AlertBanner, SelectField } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { PlanButton } from "@/shared/components/plan-limit";
import {
  type ReviewTeachers,
  getReviewTeachers,
  saveReviewTeacher,
} from "@/shared/api/sessions-api";
import { fill, isolate } from "@/shared/utils/session-format";
import { type FamilyPlan, isFree } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { SESSIONS_CARD } from "./sessions-header";

// Who reviews each child's Quran recitations (not in the design): the first Quran teacher the child
// had a one-to-one session with, until the parent chooses another of the child's teachers here. The
// API keeps an Arabic reviewer too; the review asked to leave that choice out of the page.

type Kid = { id: string; name: string; status: string };

/** Which teacher hears the children's recitations. */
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

/** The teachers one child can have. */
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

  async function choose(teacherId: string) {
    const session = getSession();
    if (session.status !== "signed-in" || busy) return;
    setBusy(true);
    setResult(undefined);
    const answer = await saveReviewTeacher(session.token, kid.id, "quran", teacherId);
    setBusy(false);
    setResult(answer.ok ? "saved" : "failed");
    if (answer.ok) onSaved(answer.data);
  }

  const { reviewTeacherId, teachers } = choice.quran;
  const names = { child, subject: dict.sessions.subjects.quran };
  if (reviewTeacherId === null) {
    return <p className={`${LINE} text-ink`}>{fill(t.noneOf, names)}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <SelectField
        id={`review-teacher-${kid.id}`}
        label={fill(t.label, names)}
        options={teachers.map(({ id, name }) => ({
          value: id,
          label: name ?? dict.sessions.teacherFallback,
        }))}
        value={reviewTeacherId}
        disabled={teachers.length < 2 || busy}
        onChange={(event) => void choose(event.target.value)}
      />
      {teachers.length < 2 && <p className={`${LINE} text-ink-muted`}>{fill(t.only, { child })}</p>}
      <p role="status" className={`${LINE} text-success empty:hidden`}>
        {result === "saved" && fill(t.saved, { child })}
      </p>
      {result === "failed" && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
    </div>
  );
}

import { AlertBanner, Button, SelectField } from "@tibyan/ui";
import { useState } from "react";
import { useLoaderData, useRevalidator } from "react-router";
import { PageTitle } from "@/components/page-title";
import {
  type QuranPlan,
  PLAN_LEVELS,
  clearQuranPlan,
  LESSON_SIZES,
  listQuranPlans,
  saveQuranPlan,
  surahsOf,
} from "@/features/admin/quran-plan-api";
import { TEACHER_CARD, TeacherPageHeader } from "@/features/dashboard/teacher-frame";
import { type Ayah, listAyat } from "@/features/quran/quran-api";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// The Quran plan of each checker level (no Figma design yet): the content admin picks one surah,
// or a range of its ayat, for beginner, intermediate and advanced. Every child at the level
// practises only those ayat, and finishing them opens the teacher's level-up. A level without a
// plan practises every ayah of the app.

type Data = {
  plans: ApiResult<{ plans: QuranPlan[] }>;
  ayat: ApiResult<Ayah[]>;
};

export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [plans, ayat] = await Promise.all([listQuranPlans(session.token), listAyat(session.token)]);
  return { plans, ayat };
}

type Surah = ReturnType<typeof surahsOf>[number];

export function Component() {
  const { plans, ayat } = useLoaderData<Data>();
  const { dict } = useI18n();
  const t = dict.admin.quranPlan;
  const revalidator = useRevalidator();

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={t.subtitle} />
      {!plans.ok || !ayat.ok ? (
        <AlertBanner
          tone="danger"
          title={!plans.ok && plans.error.kind === "forbidden" ? t.deniedTitle : t.errorTitle}
          action={
            <Button variant="secondary" onClick={() => void revalidator.revalidate()}>
              {t.retry}
            </Button>
          }
        >
          {t.errorBody}
        </AlertBanner>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {PLAN_LEVELS.map((level) => (
            <LevelPlan
              key={level}
              plan={plans.data.plans.find((plan) => plan.level === level)}
              level={level}
              surahs={surahsOf(ayat.data)}
              onSaved={() => void revalidator.revalidate()}
            />
          ))}
        </div>
      )}
    </>
  );
}

type LevelPlanProps = {
  level: QuranPlan["level"];
  plan: QuranPlan | undefined;
  surahs: Surah[];
  onSaved: () => void;
};

/** One level's card: its plan now, and the surah and ayat to change it to. */
function LevelPlan({ level, plan, surahs, onSaved }: LevelPlanProps) {
  const { dict, locale } = useI18n();
  const t = dict.admin.quranPlan;
  const [surah, setSurah] = useState(plan?.surah ?? surahs[0]?.surah ?? 1);
  const chosen = surahs.find((item) => item.surah === surah);
  const last = chosen?.ayat ?? 1;
  const [fromAyah, setFromAyah] = useState(plan?.fromAyah ?? 1);
  const [toAyah, setToAyah] = useState(plan?.toAyah ?? last);
  const [ayatPerLesson, setAyatPerLesson] = useState(plan?.ayatPerLesson ?? 5);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"saved" | "cleared" | "failed" | null>(null);

  const nameOf = (item: Surah | undefined) => (locale === "ar" ? item?.nameAr : item?.nameEn) ?? "";
  const numbers = Array.from({ length: last }, (_, index) => ({
    value: String(index + 1),
    label: String(index + 1),
  }));
  const current = surahs.find((item) => item.surah === plan?.surah);
  const now =
    plan?.surah && current
      ? t.planOf
          .replace("{surah}", nameOf(current))
          .replace("{from}", String(plan.fromAyah))
          .replace("{to}", String(plan.toAyah))
          .replace("{size}", String(plan.ayatPerLesson))
      : t.noPlan;

  async function run(
    change: (token: string) => Promise<ApiResult<unknown>>,
    done: "saved" | "cleared",
  ) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setBusy(true);
    const result = await change(session.token);
    setBusy(false);
    setNotice(result.ok ? done : "failed");
    if (result.ok) onSaved();
  }

  return (
    <section className={TEACHER_CARD} aria-labelledby={`plan-${level}`}>
      <div className="flex flex-col gap-1">
        <h2 id={`plan-${level}`} className="text-lg leading-7 font-bold text-ink">
          {t.levels[level]}
        </h2>
        <p className="text-sm leading-5 text-ink-muted">{now}</p>
      </div>
      <SelectField
        id={`plan-${level}-surah`}
        label={t.surah}
        value={String(surah)}
        options={surahs.map((item) => ({ value: String(item.surah), label: nameOf(item) }))}
        onChange={(event) => {
          const next = Number(event.target.value);
          setSurah(next);
          setFromAyah(1);
          setToAyah(surahs.find((item) => item.surah === next)?.ayat ?? 1);
        }}
      />
      <div className="grid grid-cols-2 gap-4">
        <SelectField
          id={`plan-${level}-from`}
          label={t.fromAyah}
          value={String(fromAyah)}
          options={numbers}
          onChange={(event) => {
            const next = Number(event.target.value);
            setFromAyah(next);
            if (toAyah < next) setToAyah(next);
          }}
        />
        <SelectField
          id={`plan-${level}-to`}
          label={t.toAyah}
          value={String(toAyah)}
          options={numbers.filter((option) => Number(option.value) >= fromAyah)}
          onChange={(event) => setToAyah(Number(event.target.value))}
        />
      </div>
      <SelectField
        id={`plan-${level}-size`}
        label={t.ayatPerLesson}
        value={String(ayatPerLesson)}
        options={LESSON_SIZES.map((size) => ({ value: String(size), label: String(size) }))}
        onChange={(event) => setAyatPerLesson(Number(event.target.value))}
      />
      {notice && (
        <AlertBanner tone={notice === "failed" ? "danger" : "success"}>
          {notice === "failed" ? t.failed : notice === "saved" ? t.saved : t.cleared}
        </AlertBanner>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          loading={busy}
          onClick={() =>
            void run(
              (token) => saveQuranPlan(token, level, { surah, fromAyah, toAyah, ayatPerLesson }),
              "saved",
            )
          }
        >
          {t.save}
        </Button>
        {plan?.surah && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void run((token) => clearQuranPlan(token, level), "cleared")}
          >
            {t.clear}
          </Button>
        )}
      </div>
    </section>
  );
}

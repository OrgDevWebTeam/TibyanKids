import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useId, useState } from "react";
import {
  LESSON_SIZES,
  PLAN_LEVELS,
  type PlanLevel,
  type QuranPlan,
  clearQuranPlan,
  listQuranPlans,
  saveQuranPlan,
  surahsOf,
} from "@/features/admin/quran-plan-api";
import {
  type ArabicOption,
  type ArabicPlan,
  MIN_PLAN_ITEMS,
  clearArabicPlan,
  listArabicPlans,
  moved,
  saveArabicPlan,
} from "@/features/content-admin/arabic-plan-api";
import {
  ChevronDownIcon,
  CloseIcon,
  PencilIcon,
  PlusIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { listAyat } from "@/features/quran/quran-api";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { FormSelect } from "./form-parts";

// The Quran and Arabic types of Add content (no design from Ola yet: Mousa's choice, 2026-12-20):
// the content admin plans the lessons of each level, Beginner, Intermediate and Advanced. The
// Quran plan is one surah or part of it (docs/contracts/child-level.md); the Arabic plan is which
// letters, words or sentences the level teaches, in order (docs/contracts/arabic-plan.md). They are
// the app's own ayat and items, so a plan saves at once, with no review. The cards follow Add
// content's.

const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";
const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";
const LEVEL_TITLE = "text-xl leading-7 font-bold text-ink";
const ICON_BUTTON = `grid size-10 shrink-0 place-items-center rounded-full text-link hover:bg-secondary disabled:cursor-not-allowed disabled:text-ink-disabled disabled:hover:bg-transparent ${FOCUS_RING}`;

type Notice = "saved" | "cleared" | "failed";

/** Loads with the signed-in token; `reload` reads again. */
function usePlans<T>(load: (token: string) => Promise<ApiResult<T>>) {
  const [state, setState] = useState<ApiResult<T> | null>(null);
  const reload = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState(await load(session.token));
  }, [load]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { state, reload };
}

/** Runs a change with the signed-in token, and says how it went. */
async function run(change: (token: string) => Promise<ApiResult<unknown>>): Promise<boolean> {
  const session = getSession();
  if (session.status !== "signed-in") return false;
  return (await change(session.token)).ok;
}

function PlansHead({ title, subtitle }: { title: string; subtitle: string }) {
  const { dict } = useI18n();
  return (
    <section className={CARD} aria-label={title}>
      <div className="flex flex-col gap-1">
        <h2 className={LEVEL_TITLE}>{title}</h2>
        <p className={SUBTITLE}>{subtitle}</p>
        <p className={SUBTITLE}>{dict.contentAdmin.add.plans.intro}</p>
      </div>
    </section>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const p = useI18n().dict.contentAdmin.add.plans;
  return (
    <AlertBanner
      tone="danger"
      action={
        <Button variant="secondary" onClick={onRetry}>
          {p.retry}
        </Button>
      }
    >
      {p.loadFailed}
    </AlertBanner>
  );
}

function NoticeBanner({ notice, cleared }: { notice: Notice | null; cleared: string }) {
  const p = useI18n().dict.contentAdmin.add.plans;
  if (!notice) return null;
  return (
    <AlertBanner tone={notice === "failed" ? "danger" : "success"}>
      {notice === "failed" ? p.failed : notice === "saved" ? p.saved : cleared}
    </AlertBanner>
  );
}

const loadQuran = async (token: string) => {
  const [plans, ayat] = await Promise.all([listQuranPlans(token), listAyat(token)]);
  if (!plans.ok) return plans;
  if (!ayat.ok) return ayat;
  return { ok: true as const, data: { plans: plans.data.plans, surahs: surahsOf(ayat.data) } };
};

type Surah = ReturnType<typeof surahsOf>[number];

/** The Quran type: one card for each level. */
export function QuranPlans() {
  const { dict } = useI18n();
  const p = dict.contentAdmin.add.plans;
  const { state, reload } = usePlans(loadQuran);
  return (
    <>
      <PlansHead title={p.quranTitle} subtitle={p.quranSub} />
      {state === null ? (
        <Skeleton className="h-72 w-full rounded-card" />
      ) : !state.ok ? (
        <LoadFailed onRetry={() => void reload()} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-3">
          {PLAN_LEVELS.map((level) => (
            <QuranLevel
              key={level}
              level={level}
              plan={state.data.plans.find((plan) => plan.level === level)}
              surahs={state.data.surahs}
              onSaved={() => void reload()}
            />
          ))}
        </div>
      )}
    </>
  );
}

type QuranLevelProps = {
  level: PlanLevel;
  plan: QuranPlan | undefined;
  surahs: Surah[];
  onSaved: () => void;
};

/** One level: its plan now, then the surah and its ayat to change it to. */
function QuranLevel({ level, plan, surahs, onSaved }: QuranLevelProps) {
  const { dict, locale } = useI18n();
  const t = dict.admin.quranPlan;
  const id = useId();
  const [surah, setSurah] = useState(plan?.surah ?? surahs[0]?.surah ?? 1);
  const last = surahs.find((item) => item.surah === surah)?.ayat ?? 1;
  const [fromAyah, setFromAyah] = useState(plan?.fromAyah ?? 1);
  const [toAyah, setToAyah] = useState(plan?.toAyah ?? last);
  const [ayatPerLesson, setAyatPerLesson] = useState(plan?.ayatPerLesson ?? 5);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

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

  async function change(what: (token: string) => Promise<ApiResult<unknown>>, done: Notice) {
    setBusy(true);
    const ok = await run(what);
    setBusy(false);
    setNotice(ok ? done : "failed");
    if (ok) onSaved();
  }

  return (
    <section className={CARD} aria-labelledby={`${id}-title`}>
      <div className="flex flex-col gap-1">
        <h3 id={`${id}-title`} className={LEVEL_TITLE}>
          {t.levels[level]}
        </h3>
        <p className={SUBTITLE}>{now}</p>
      </div>
      <FormSelect
        label={t.surah}
        value={String(surah)}
        options={surahs.map((item) => ({ value: String(item.surah), label: nameOf(item) }))}
        onChange={(value) => {
          const next = Number(value);
          setSurah(next);
          setFromAyah(1);
          setToAyah(surahs.find((item) => item.surah === next)?.ayat ?? 1);
          setNotice(null);
        }}
      />
      <div className="grid grid-cols-2 gap-4">
        <FormSelect
          label={t.fromAyah}
          value={String(fromAyah)}
          options={numbers}
          onChange={(value) => {
            const next = Number(value);
            setFromAyah(next);
            if (toAyah < next) setToAyah(next);
            setNotice(null);
          }}
        />
        <FormSelect
          label={t.toAyah}
          value={String(toAyah)}
          options={numbers.filter((option) => Number(option.value) >= fromAyah)}
          onChange={(value) => {
            setToAyah(Number(value));
            setNotice(null);
          }}
        />
      </div>
      <FormSelect
        label={t.ayatPerLesson}
        value={String(ayatPerLesson)}
        options={LESSON_SIZES.map((size) => ({ value: String(size), label: String(size) }))}
        onChange={(value) => {
          setAyatPerLesson(Number(value));
          setNotice(null);
        }}
      />
      <NoticeBanner notice={notice} cleared={t.cleared} />
      <div className="mt-auto flex flex-wrap gap-3">
        <Button
          loading={busy}
          onClick={() =>
            void change(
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
            onClick={() => void change((token) => clearQuranPlan(token, level), "cleared")}
          >
            {t.clear}
          </Button>
        )}
      </div>
    </section>
  );
}

/** The Arabic type: one card for each level. */
export function ArabicPlans() {
  const { dict } = useI18n();
  const p = dict.contentAdmin.add.plans;
  const { state, reload } = usePlans(listArabicPlans);
  return (
    <>
      <PlansHead title={p.arabicTitle} subtitle={p.arabicSub} />
      {state === null ? (
        <Skeleton className="h-72 w-full rounded-card" />
      ) : !state.ok ? (
        <LoadFailed onRetry={() => void reload()} />
      ) : (
        state.data.plans.map((plan) => (
          <ArabicLevel key={plan.level} plan={plan} onSaved={() => void reload()} />
        ))
      )}
    </>
  );
}

/** One level: how many items its plan has, and behind Edit plan, the list to change. */
function ArabicLevel({ plan, onSaved }: { plan: ArabicPlan; onSaved: () => void }) {
  const { dict } = useI18n();
  const p = dict.contentAdmin.add.plans;
  const level = dict.admin.quranPlan.levels[plan.level];
  const stage = p.stages[plan.stage];
  const options = plan.options ?? [];
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const fill = (text: string, count: number) =>
    text.replace("{count}", String(count)).replace("{stage}", stage);
  const now = plan.items ? fill(p.arabicNow, plan.items.length) : fill(p.arabicAll, options.length);

  return (
    <section className={CARD} aria-labelledby={`${id}-title`}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={`${id}-title`} className={LEVEL_TITLE}>
            {level}
          </h3>
          <p className={SUBTITLE}>{now}</p>
        </div>
        {!editing && (
          <Button
            variant="secondary"
            aria-label={p.editLabel.replace("{level}", level)}
            onClick={() => {
              setNotice(null);
              setEditing(true);
            }}
          >
            <PencilIcon className="size-4" />
            {p.edit}
          </Button>
        )}
      </div>
      {editing ? (
        <ArabicEditor
          plan={plan}
          options={options}
          stage={stage}
          onDone={(result) => {
            setEditing(false);
            setNotice(result);
            if (result !== "failed") onSaved();
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <NoticeBanner notice={notice} cleared={p.cleared.replace("{stage}", stage)} />
      )}
    </section>
  );
}

type EditorProps = {
  plan: ArabicPlan;
  options: ArabicOption[];
  /** The stage's name in the sentence ("letters"). */
  stage: string;
  onDone: (result: Notice) => void;
  onCancel: () => void;
};

/** The plan's items in order (move up, move down, remove), then the stage's others to add. */
function ArabicEditor({ plan, options, stage, onDone, onCancel }: EditorProps) {
  const { dict, locale } = useI18n();
  const p = dict.contentAdmin.add.plans;
  const id = useId();
  const [items, setItems] = useState<string[]>(plan.items ?? options.map((option) => option.code));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const byCode = new Map(options.map((option) => [option.code, option]));
  const rest = options.filter((option) => !items.includes(option.code));
  const tooFew = items.length < MIN_PLAN_ITEMS;
  const meaningOf = (option: ArabicOption) =>
    (locale === "ar" ? option.meaning.ar : null) ?? option.meaning.en;
  const nameOf = (option: ArabicOption) => option.text;

  async function save(what: (token: string) => Promise<ApiResult<unknown>>, done: Notice) {
    setBusy(true);
    setFailed(false);
    const ok = await run(what);
    setBusy(false);
    if (ok) onDone(done);
    else setFailed(true);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h4 id={`${id}-chosen`} className="leading-6 font-bold text-ink">
          {p.chosen}
        </h4>
        <ol aria-labelledby={`${id}-chosen`} className="flex flex-col divide-y divide-line">
          {items.map((code, index) => {
            const option = byCode.get(code);
            if (!option) return null;
            const name = nameOf(option);
            return (
              <li key={code} className="flex items-center gap-3 py-2">
                <span className="w-6 shrink-0 text-center text-sm font-bold text-ink-muted">
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    lang="ar"
                    dir="rtl"
                    className="max-w-full self-start truncate text-lg leading-7 font-bold text-ink"
                  >
                    {option.text}
                  </span>
                  <span className="truncate text-[13px] leading-5 text-ink-muted">
                    {/* Its own direction: a sentence's English keeps its full stop at the end in Arabic */}
                    <bdi>{meaningOf(option)}</bdi>
                  </span>
                </span>
                <button
                  type="button"
                  className={ICON_BUTTON}
                  aria-label={p.moveUp.replace("{item}", name)}
                  disabled={index === 0}
                  onClick={() => setItems(moved(items, index, -1))}
                >
                  <ChevronDownIcon className="size-5 rotate-180" />
                </button>
                <button
                  type="button"
                  className={ICON_BUTTON}
                  aria-label={p.moveDown.replace("{item}", name)}
                  disabled={index === items.length - 1}
                  onClick={() => setItems(moved(items, index, 1))}
                >
                  <ChevronDownIcon className="size-5" />
                </button>
                <button
                  type="button"
                  className={ICON_BUTTON}
                  aria-label={p.remove.replace("{item}", name)}
                  onClick={() => setItems(items.filter((item) => item !== code))}
                >
                  <CloseIcon className="size-5" />
                </button>
              </li>
            );
          })}
        </ol>
        {tooFew && (
          <p role="alert" className="text-sm font-medium text-danger">
            {p.tooFew}
          </p>
        )}
      </div>
      {rest.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 id={`${id}-rest`} className="leading-6 font-bold text-ink">
            {p.available}
          </h4>
          <ul aria-labelledby={`${id}-rest`} className="flex flex-wrap gap-2">
            {rest.map((option) => (
              <li key={option.code}>
                <button
                  type="button"
                  aria-label={p.add.replace("{item}", nameOf(option))}
                  onClick={() => setItems([...items, option.code])}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-ink hover:bg-secondary ${FOCUS_RING}`}
                >
                  <PlusIcon className="size-4 text-link" />
                  <span lang="ar" dir="rtl" className="font-bold">
                    {option.text}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {failed && <AlertBanner tone="danger">{p.failed}</AlertBanner>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className={`min-h-control rounded-button px-4 leading-6 font-bold text-link hover:underline ${FOCUS_RING}`}
        >
          {p.cancel}
        </button>
        {plan.items && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void save((token) => clearArabicPlan(token, plan.level), "cleared")}
          >
            {p.useAll.replace("{stage}", stage)}
          </Button>
        )}
        <Button
          loading={busy}
          disabled={tooFew}
          onClick={() => void save((token) => saveArabicPlan(token, plan.level, items), "saved")}
        >
          {p.save}
        </Button>
      </div>
    </div>
  );
}

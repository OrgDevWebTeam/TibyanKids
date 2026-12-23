import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useState } from "react";
import {
  MAX_DAY_AYAT,
  PLAN_LEVELS,
  type PlanDay,
  type PlanLevel,
  type QuranPlan,
  clearQuranPlan,
  listQuranPlans,
  nextDay,
  repeatedDay,
  saveQuranPlan,
  surahsOf,
} from "@/features/admin/quran-plan-api";
import {
  type ArabicOption,
  type ArabicPlan,
  MAX_DAY_ITEMS,
  MIN_PLAN_ITEMS,
  PER_DAY,
  clearArabicPlan,
  daysOf,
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
// the content admin plans each level, Beginner, Intermediate and Advanced, day by day. A Quran day
// is a range of ayat of one surah (docs/contracts/child-level.md); an Arabic day is the letters,
// words or sentences the child learns that day (docs/contracts/arabic-plan.md). They are the app's
// own ayat and items, so a plan saves at once, with no review. The cards follow Add content's.

const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";
const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";
const LEVEL_TITLE = "text-xl leading-7 font-bold text-ink";
const DAY_TITLE = "leading-6 font-bold text-ink";
const DAY_CARD = "flex flex-col gap-3 rounded-card border border-line p-3 md:p-4";
const TEXT_BUTTON = `min-h-control rounded-button px-4 leading-6 font-bold text-link hover:underline disabled:cursor-not-allowed disabled:text-ink-disabled disabled:no-underline ${FOCUS_RING}`;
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

/** Saves or clears with the signed-in token: busy while it runs, and whether it worked. */
function useChange(onDone: (result: Notice) => void) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function change(what: (token: string) => Promise<ApiResult<unknown>>, done: Notice) {
    setBusy(true);
    setFailed(false);
    const ok = await run(what);
    setBusy(false);
    if (ok) onDone(done);
    else setFailed(true);
  }
  return { busy, failed, change };
}

/** Move up, move down and remove, for a day or an item named `name`. */
function RowButtons({
  name,
  index,
  count,
  onMove,
  onRemove,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const p = useI18n().dict.contentAdmin.add.plans;
  return (
    <span className="flex shrink-0 items-center">
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label={p.moveUp.replace("{item}", name)}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      >
        <ChevronDownIcon className="size-5 rotate-180" />
      </button>
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label={p.moveDown.replace("{item}", name)}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        <ChevronDownIcon className="size-5" />
      </button>
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label={p.remove.replace("{item}", name)}
        onClick={onRemove}
      >
        <CloseIcon className="size-5" />
      </button>
    </span>
  );
}

/** Cancel, the clear button when the level has a plan, and Save. */
function EditorActions({
  busy,
  failed,
  clearLabel,
  canSave,
  onCancel,
  onClear,
  onSave,
}: {
  busy: boolean;
  failed: boolean;
  clearLabel: string;
  canSave: boolean;
  onCancel: () => void;
  onClear: (() => void) | null;
  onSave: () => void;
}) {
  const p = useI18n().dict.contentAdmin.add.plans;
  return (
    <>
      {failed && <AlertBanner tone="danger">{p.failed}</AlertBanner>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={busy} className={TEXT_BUTTON}>
          {p.cancel}
        </button>
        {onClear && (
          <Button variant="secondary" disabled={busy} onClick={onClear}>
            {clearLabel}
          </Button>
        )}
        <Button loading={busy} disabled={!canSave} onClick={onSave}>
          {p.save}
        </Button>
      </div>
    </>
  );
}

/** A level's card: its name, what it teaches now, and behind Edit plan, the editor. */
function LevelCard({
  title,
  now,
  cleared,
  editor,
}: {
  title: string;
  now: string;
  cleared: string;
  editor: (done: (result: Notice) => void, cancel: () => void) => ReactNode;
}) {
  const p = useI18n().dict.contentAdmin.add.plans;
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  return (
    <section className={CARD} aria-labelledby={`${id}-title`}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={`${id}-title`} className={LEVEL_TITLE}>
            {title}
          </h3>
          <p className={SUBTITLE}>{now}</p>
        </div>
        {!editing && (
          <Button
            variant="secondary"
            aria-label={p.editLabel.replace("{level}", title)}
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
        editor(
          (result) => {
            setEditing(false);
            setNotice(result);
          },
          () => setEditing(false),
        )
      ) : (
        <NoticeBanner notice={notice} cleared={cleared} />
      )}
    </section>
  );
}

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
        PLAN_LEVELS.map((level) => (
          <QuranLevel
            key={level}
            level={level}
            plan={state.data.plans.find((plan) => plan.level === level)}
            surahs={state.data.surahs}
            onSaved={() => void reload()}
          />
        ))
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

const ayatIn = (days: readonly PlanDay[]) =>
  days.reduce((sum, day) => sum + day.toAyah - day.fromAyah + 1, 0);

/** One level: how many days and ayat its plan has, and behind Edit plan, its days to change. */
function QuranLevel({ level, plan, surahs, onSaved }: QuranLevelProps) {
  const { dict } = useI18n();
  const t = dict.admin.quranPlan;
  const p = dict.contentAdmin.add.plans;
  const days = plan?.days ?? null;
  const now = days
    ? p.quranNow.replace("{days}", String(days.length)).replace("{count}", String(ayatIn(days)))
    : t.noPlan;
  return (
    <LevelCard
      title={t.levels[level]}
      now={now}
      cleared={t.cleared}
      editor={(done, cancel) => (
        <QuranEditor
          level={level}
          days={days}
          surahs={surahs}
          onCancel={cancel}
          onDone={(result) => {
            done(result);
            if (result !== "failed") onSaved();
          }}
        />
      )}
    />
  );
}

type QuranEditorProps = {
  level: PlanLevel;
  days: PlanDay[] | null;
  surahs: Surah[];
  onDone: (result: Notice) => void;
  onCancel: () => void;
};

/** The plan's days in order: each a surah and its ayat (move up, move down, remove), and Add a day. */
function QuranEditor({ level, days: saved, surahs, onDone, onCancel }: QuranEditorProps) {
  const { dict, locale } = useI18n();
  const t = dict.admin.quranPlan;
  const p = dict.contentAdmin.add.plans;
  const [days, setDays] = useState<PlanDay[]>(saved ?? [nextDay([], surahs)]);
  const { busy, failed, change } = useChange(onDone);
  const repeated = repeatedDay(days);
  const problem =
    days.length === 0
      ? p.noDays
      : repeated !== null
        ? p.repeatedAyah.replace("{n}", String(repeated))
        : null;
  const nameOf = (item: Surah | undefined) => (locale === "ar" ? item?.nameAr : item?.nameEn) ?? "";
  const numbers = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => ({
      value: String(from + index),
      label: String(from + index),
    }));
  const setDay = (index: number, day: PlanDay) =>
    setDays(days.map((each, at) => (at === index ? day : each)));

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3" aria-label={p.chosen}>
        {days.map((day, index) => {
          const last = surahs.find((item) => item.surah === day.surah)?.ayat ?? day.toAyah;
          const name = p.day.replace("{n}", String(index + 1));
          return (
            <li key={index} className={DAY_CARD}>
              <div className="flex items-center justify-between gap-3">
                <h4 className={DAY_TITLE}>{name}</h4>
                <RowButtons
                  name={name}
                  index={index}
                  count={days.length}
                  onMove={(by) => setDays(moved(days, index, by))}
                  onRemove={() => setDays(days.filter((_, at) => at !== index))}
                />
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <FormSelect
                  label={t.surah}
                  value={String(day.surah)}
                  options={surahs.map((item) => ({
                    value: String(item.surah),
                    label: nameOf(item),
                  }))}
                  onChange={(value) => {
                    const surah = surahs.find((item) => item.surah === Number(value));
                    setDay(index, {
                      surah: Number(value),
                      fromAyah: 1,
                      toAyah: Math.min(surah?.ayat ?? 1, MAX_DAY_AYAT),
                    });
                  }}
                />
                <FormSelect
                  label={t.fromAyah}
                  value={String(day.fromAyah)}
                  options={numbers(1, last)}
                  onChange={(value) => {
                    const fromAyah = Number(value);
                    const toAyah = Math.min(
                      Math.max(day.toAyah, fromAyah),
                      fromAyah + MAX_DAY_AYAT - 1,
                    );
                    setDay(index, { ...day, fromAyah, toAyah });
                  }}
                />
                <FormSelect
                  label={t.toAyah}
                  value={String(day.toAyah)}
                  options={numbers(day.fromAyah, Math.min(last, day.fromAyah + MAX_DAY_AYAT - 1))}
                  onChange={(value) => setDay(index, { ...day, toAyah: Number(value) })}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <div>
        <Button variant="secondary" onClick={() => setDays([...days, nextDay(days, surahs)])}>
          <PlusIcon className="size-4" />
          {p.addDay}
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
      <EditorActions
        busy={busy}
        failed={failed}
        clearLabel={t.clear}
        canSave={problem === null}
        onCancel={onCancel}
        onClear={
          saved ? () => void change((token) => clearQuranPlan(token, level), "cleared") : null
        }
        onSave={() => void change((token) => saveQuranPlan(token, level, days), "saved")}
      />
    </div>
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

/** One level: how many days and items its plan has, and behind Edit plan, its days to change. */
function ArabicLevel({ plan, onSaved }: { plan: ArabicPlan; onSaved: () => void }) {
  const { dict } = useI18n();
  const p = dict.contentAdmin.add.plans;
  const stage = p.stages[plan.stage];
  const options = plan.options ?? [];
  const now = plan.days
    ? p.arabicNow
        .replace("{days}", String(plan.days.length))
        .replace("{count}", String(plan.days.flat().length))
        .replace("{stage}", stage)
    : p.arabicAll
        .replace("{count}", String(options.length))
        .replace("{stage}", stage)
        .replace("{perDay}", String(PER_DAY[plan.stage]));
  return (
    <LevelCard
      title={dict.admin.quranPlan.levels[plan.level]}
      now={now}
      cleared={p.cleared.replace("{stage}", stage)}
      editor={(done, cancel) => (
        <ArabicEditor
          plan={plan}
          options={options}
          stage={stage}
          onCancel={cancel}
          onDone={(result) => {
            done(result);
            if (result !== "failed") onSaved();
          }}
        />
      )}
    />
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

type PlansText = ReturnType<typeof useI18n>["dict"]["contentAdmin"]["add"]["plans"];

/** Why these days cannot be saved, or null. */
function daysProblem(days: string[][], p: PlansText) {
  if (days.length === 0) return p.noDays;
  const empty = days.findIndex((day) => day.length === 0);
  if (empty !== -1) return p.emptyDay.replace("{n}", String(empty + 1));
  if (days.flat().length < MIN_PLAN_ITEMS) return p.tooFew;
  return null;
}

/**
 * The plan's days in order, each with its items (move up, move down, remove); the stage's other
 * items are added to the day being filled, and Add a day starts a new one.
 */
function ArabicEditor({ plan, options, stage, onDone, onCancel }: EditorProps) {
  const { dict, locale } = useI18n();
  const p = dict.contentAdmin.add.plans;
  const id = useId();
  const [days, setDays] = useState<string[][]>(daysOf(plan));
  const [filling, setFilling] = useState(Math.max(0, days.length - 1));
  const { busy, failed, change } = useChange(onDone);
  const byCode = new Map(options.map((option) => [option.code, option]));
  const used = new Set(days.flat());
  const rest = options.filter((option) => !used.has(option.code));
  const full = (days[filling]?.length ?? MAX_DAY_ITEMS) >= MAX_DAY_ITEMS;
  const problem = daysProblem(days, p);
  const meaningOf = (option: ArabicOption) =>
    (locale === "ar" ? option.meaning.ar : null) ?? option.meaning.en;
  const setDay = (index: number, codes: string[]) =>
    setDays(days.map((day, at) => (at === index ? codes : day)));

  function removeDay(index: number) {
    setDays(days.filter((_, at) => at !== index));
    setFilling(Math.max(0, Math.min(filling, days.length - 2)));
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3" aria-label={p.chosen}>
        {days.map((day, index) => {
          const name = p.day.replace("{n}", String(index + 1));
          return (
            <li
              key={index}
              className={`${DAY_CARD} ${index === filling ? "border-link" : ""}`}
              aria-current={index === filling ? "true" : undefined}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className={DAY_TITLE}>{name}</h4>
                <span className="flex items-center gap-1">
                  {index === filling ? (
                    <span className="px-2 text-sm font-medium text-link">{p.filling}</span>
                  ) : (
                    <button type="button" className={TEXT_BUTTON} onClick={() => setFilling(index)}>
                      {p.fillDay}
                    </button>
                  )}
                  <RowButtons
                    name={name}
                    index={index}
                    count={days.length}
                    onMove={(by) => {
                      setDays(moved(days, index, by));
                      if (filling === index) setFilling(index + by);
                      else if (filling === index + by) setFilling(index);
                    }}
                    onRemove={() => removeDay(index)}
                  />
                </span>
              </div>
              {day.length === 0 ? (
                <p className={SUBTITLE}>{p.dayEmpty}</p>
              ) : (
                <ol className="flex flex-col divide-y divide-line">
                  {day.map((code, at) => {
                    const option = byCode.get(code);
                    if (!option) return null;
                    return (
                      <li key={code} className="flex items-center gap-3 py-2">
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
                        <RowButtons
                          name={option.text}
                          index={at}
                          count={day.length}
                          onMove={(by) => setDay(index, moved(day, at, by))}
                          onRemove={() =>
                            setDay(
                              index,
                              day.filter((item) => item !== code),
                            )
                          }
                        />
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
      <div>
        <Button
          variant="secondary"
          onClick={() => {
            setDays([...days, []]);
            setFilling(days.length);
          }}
        >
          <PlusIcon className="size-4" />
          {p.addDay}
        </Button>
      </div>
      {rest.length > 0 && days.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 id={`${id}-rest`} className={DAY_TITLE}>
            {p.addTo.replace("{n}", String(filling + 1))}
          </h4>
          {full && <p className={SUBTITLE}>{p.dayFull.replace("{max}", String(MAX_DAY_ITEMS))}</p>}
          <ul aria-labelledby={`${id}-rest`} className="flex flex-wrap gap-2">
            {rest.map((option) => (
              <li key={option.code}>
                <button
                  type="button"
                  disabled={full}
                  aria-label={p.add.replace("{item}", option.text)}
                  onClick={() => setDay(filling, [...(days[filling] ?? []), option.code])}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-ink hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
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
      {problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
      <EditorActions
        busy={busy}
        failed={failed}
        clearLabel={p.useAll.replace("{stage}", stage)}
        canSave={problem === null}
        onCancel={onCancel}
        onClear={
          plan.days
            ? () => void change((token) => clearArabicPlan(token, plan.level), "cleared")
            : null
        }
        onSave={() => void change((token) => saveArabicPlan(token, plan.level, days), "saved")}
      />
    </div>
  );
}

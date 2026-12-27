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
  moved,
  nextDay,
  repeatedDay,
  saveQuranPlan,
  surahsOf,
} from "@/features/admin/api/quran-plan-api";
import {
  ChevronDownIcon,
  CloseIcon,
  PencilIcon,
  PlusIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { listAyat } from "@/shared/api/quran-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { FormSelect } from "./form-parts";

// The Quran type of Add content (no design from Ola yet: Mousa's choice, 2026-12-20): the content
// admin plans each level, Beginner, Intermediate and Advanced, day by day. A day is a range of ayat
// of one surah (docs/contracts/child-level.md). They are the app's own ayat, so a plan saves at once,
// with no review. The cards follow Add content's.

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

/** The title of a plans page. */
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

/** Says that loading failed, with a button to try again. */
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

/** Whether the plan was saved or emptied. */
function NoticeBanner({ notice, cleared }: { notice: Notice | null; cleared: string }) {
  const p = useI18n().dict.contentAdmin.add.plans;
  if (!notice) return null;
  return (
    <AlertBanner tone={notice === "failed" ? "danger" : "success"}>
      {notice === "failed" ? p.failed : notice === "saved" ? p.saved : cleared}
    </AlertBanner>
  );
}

/** Reads the Quran plans and the ayat. */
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

/** Move up, move down and remove, for a day named `name`. */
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

/** How many ayat these days have. */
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

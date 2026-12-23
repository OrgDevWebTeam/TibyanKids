import { type ReactNode, useId, useState } from "react";
import { type QuranPlan } from "@/features/admin/quran-plan-api";
import {
  type ArabicOption,
  type ArabicPlan,
  daysOf,
} from "@/features/content-admin/arabic-plan-api";
import { type ContentRow } from "@/features/content-admin/content-list";
import { openOf } from "@/features/content-admin/content-target";
import { type SurahItem, type TaskItem, taskList } from "@/features/content-admin/planet-order";
import { ChevronDownIcon, TrashIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatNumber } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { EditButton, StatusPill } from "./content-page";
import { type Dragged, OrderList, type OrderRow } from "./order-list";
import { useDropArea } from "./use-drop-area";
import { useRowText } from "./use-row-text";

// What is inside a planet on Planets Content: a level behind its arrow, the Quran and Arabic levels,
// and the rows that have no order, which are the tasks and what waits for a reviewer.

export const MUTED = "text-sm leading-5 font-medium text-ink-muted";

type LevelProps = {
  name: string;
  /** What it holds, beside its name: "Lessons: 2 · Waiting for review: 1". */
  summary: string;
  startsOpen?: boolean;
  /** The tasks, so they do not look like a fourth level. */
  tinted?: boolean;
  /** Set while something that can move to this level is dragged. */
  drop?: () => void;
  children: ReactNode;
};

/** A level of a planet, behind its own arrow. */
export function LevelSection({
  name,
  summary,
  startsOpen = false,
  tinted = false,
  drop,
  children,
}: LevelProps) {
  const [open, setOpen] = useState(startsOpen);
  const { area, over } = useDropArea(drop);
  const id = useId();
  const edge = !drop
    ? `border-line ${tinted ? "bg-background" : ""}`
    : over
      ? "border-primary bg-secondary"
      : "border-dashed border-primary";
  return (
    <section aria-labelledby={id} {...area} className={`rounded-control border ${edge}`}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex min-h-14 w-full items-center gap-3 rounded-control px-4 text-start ${FOCUS_RING}`}
        >
          <span className="flex flex-1 flex-wrap items-baseline gap-x-2 leading-6 font-bold text-ink">
            <span id={id}>{name}</span>
            <span className={MUTED}>{summary}</span>
          </span>
          <ChevronDownIcon
            className={`size-5 shrink-0 text-ink-muted ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h3>
      {open && <div className="flex flex-col gap-3 px-4 pb-4">{children}</div>}
    </section>
  );
}

/** "Ages 9–11" or "Beginner" as a chip, so each item says who it is for. */
export function Chip({ text }: { text: string }) {
  return (
    <span className="inline-block rounded-sm bg-secondary px-2 text-[13px] leading-6 font-bold whitespace-nowrap text-on-secondary">
      {text}
    </span>
  );
}

/** The bin beside Edit. */
export function RemoveButton({ name, onClick }: { name: string; onClick: () => void }) {
  const t = useI18n().dict.contentAdmin.planets;
  return (
    <button
      type="button"
      aria-label={t.removeItem.replace("{name}", name)}
      title={t.remove}
      onClick={onClick}
      className={`grid size-11 shrink-0 place-items-center rounded-full text-primary hover:bg-background ${FOCUS_RING}`}
    >
      <TrashIcon className="size-5" />
    </button>
  );
}

type TaskListProps = OrderProps & {
  /** The planet's tasks, or the family tasks. */
  place: string;
  label: string;
  /** The published tasks, in order. */
  tasks: ContentRow[];
  waiting: ContentRow[];
  /** What an order is saved with, and whether the task is completed by a lesson or story. */
  items: TaskItem[];
  moves: { label: string; onMove: (id: string) => void }[];
  onRemove: (row: ContentRow) => void;
};

/** Tasks in the order children get them, dragged like lessons, then those that wait for review. */
export function TaskList({
  place,
  label,
  tasks,
  waiting,
  items,
  moves,
  onRemove,
  ...drag
}: TaskListProps) {
  const rows = items.flatMap((item): OrderRow[] => {
    const row = tasks.find((task) => task.id === item.contentId);
    if (!row) return [];
    return [
      {
        id: item.id,
        name: row.title,
        title: <WorkTitle row={row} />,
        note: <WorkNote row={row} />,
        action: <WorkActions row={row} onRemove={onRemove} />,
        // A story's task is on the story's planet, and a linked one on its content's
        stays: item.linked || Boolean(row.story),
      },
    ];
  });
  return (
    <>
      {rows.length > 0 && (
        <OrderList list={taskList(place)} label={label} rows={rows} moves={moves} {...drag} />
      )}
      <WaitingList rows={waiting} />
    </>
  );
}

/** A planet's tasks, in a section of their own apart from its levels: a task belongs to days. */
export function TaskSection(props: Omit<TaskListProps, "label">) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.planets;
  const count = props.tasks.length + props.waiting.length;
  if (count === 0) return null;
  return (
    <LevelSection name={t.tasks} summary={formatNumber(locale, count)} startsOpen tinted>
      <p className={MUTED}>{t.tasksNote}</p>
      <TaskList {...props} label={t.tasks} />
    </LevelSection>
  );
}

/** What waits for the reviewer, on a level or among the tasks. */
export function WaitingList({ rows }: { rows: ContentRow[] }) {
  const title = useI18n().dict.contentAdmin.planets.waiting;
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 border-t border-line pt-4">
      <h4 className="leading-6 font-bold text-ink">{title}</h4>
      <ul aria-label={title} className="flex flex-col">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0"
          >
            <div className="flex min-w-0 flex-1 basis-full flex-col leading-7 font-bold text-ink sm:basis-0">
              <WorkTitle row={row} />
              <span className="text-[13px] leading-5 font-medium text-ink-muted">
                <WorkNote row={row} />
              </span>
            </div>
            <WorkActions row={row} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function WorkTitle({ row }: { row: ContentRow }) {
  const t = useI18n().dict.contentAdmin.planets;
  const text = useRowText(row);
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <bdi>{row.title}</bdi>
      <Chip text={text.everyAge ? text.age : t.ages.replace("{ages}", text.age)} />
      {/* A lesson is inside its level; a task says its own */}
      {row.type === "task" && text.level !== "—" && <Chip text={text.level} />}
    </span>
  );
}

/** The code, and for a task its days and its story. */
function WorkNote({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  const note = [row.code, ...(row.type === "task" ? [text.appears, text.story] : [])];
  return note.filter(Boolean).join(" · ");
}

function WorkActions({ row, onRemove }: { row: ContentRow; onRemove?: (row: ContentRow) => void }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.planets;
  const target = openOf(row);
  return (
    <>
      {row.status !== "published" && <StatusPill row={row} />}
      {target && (
        <EditButton
          to={`/${locale}/admin/${target.page}`}
          id={target.id}
          label={t.editItem.replace("{name}", row.title)}
        />
      )}
      {onRemove && row.status === "published" && !row.story && (
        <RemoveButton name={row.title} onClick={() => onRemove(row)} />
      )}
    </>
  );
}

type OrderProps = {
  dragged: Dragged | null;
  onDrag: (dragged: Dragged | null) => void;
  onOrder: (ids: string[]) => void;
};

const surahName = (surah: SurahItem, locale: "en" | "ar") =>
  (locale === "ar" ? surah.title.ar : null) ?? surah.title.en;

function Ayat({ ayat }: { ayat: SurahItem["ayat"] }) {
  const { locale } = useI18n();
  return (
    <ol className="flex flex-col gap-2">
      {ayat.map(({ ayah, text }) => (
        <li key={ayah} className="flex items-baseline gap-3">
          <span className="text-sm font-bold text-ink-muted">{formatNumber(locale, ayah)}</span>
          <p lang="ar" dir="rtl" className="flex-1 text-start text-xl leading-10 text-ink">
            {text}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** A level of the Quran planet: its plan's ayat, or every surah in the order the levels share. */
export function QuranLevel({
  plan,
  surahs,
  ...drag
}: OrderProps & { plan: QuranPlan; surahs: SurahItem[] }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.planets;
  const name = dict.admin.quranPlan.levels[plan.level];
  const number = (value: number) => formatNumber(locale, value);
  if (plan.days) {
    return (
      <LevelSection name={name} summary={t.daysCount.replace("{count}", number(plan.days.length))}>
        {plan.days.map((day, index) => {
          const surah = surahs.find((item) => item.id === String(day.surah));
          const line = t.dayLine
            .replace("{n}", number(index + 1))
            .replace("{surah}", surah ? surahName(surah, locale) : number(day.surah))
            .replace("{from}", number(day.fromAyah))
            .replace("{to}", number(day.toAyah));
          const inDay = (surah?.ayat ?? []).filter(
            ({ ayah }) => ayah >= day.fromAyah && ayah <= day.toAyah,
          );
          return (
            <div key={index} className="flex flex-col gap-2">
              <h4 className="leading-6 font-bold text-ink">{line}</h4>
              <Ayat ayat={inDay} />
            </div>
          );
        })}
      </LevelSection>
    );
  }
  const rows: OrderRow[] = surahs.map((surah) => ({
    id: surah.id,
    name: surahName(surah, locale),
    title: surahName(surah, locale),
    note: t.ayat.replace("{count}", number(surah.ayat.length)),
    details: <Ayat ayat={surah.ayat} />,
  }));
  return (
    <LevelSection name={name} summary={t.counts.quran.replace("{count}", number(surahs.length))}>
      <p className={MUTED}>{t.quranNote}</p>
      <OrderList list="quran" label={name} rows={rows} {...drag} />
    </LevelSection>
  );
}

/** What a level teaches, in order: its plan's items, or every item without one. */
export function taughtBy(plan: ArabicPlan): ArabicOption[] {
  const options = plan.options ?? [];
  return daysOf(plan).flatMap((day) =>
    day.flatMap((code) => options.find((option) => option.code === code) ?? []),
  );
}

/** A level of the Arabic planet: its letters, words or sentences. */
export function ArabicLevel({ plan, ...drag }: OrderProps & { plan: ArabicPlan }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.planets;
  const level = dict.admin.quranPlan.levels[plan.level];
  const taught = taughtBy(plan);
  const rest = (plan.options ?? []).filter((option) => !taught.includes(option));
  const rows = taught.map((item) => ({
    id: item.code,
    name: item.text,
    title: (
      <span lang="ar" dir="rtl" className="text-lg">
        {item.text}
      </span>
    ),
    note: <bdi>{(locale === "ar" ? item.meaning.ar : null) ?? item.meaning.en}</bdi>,
  }));
  const stage = dict.contentAdmin.add.plans.stages[plan.stage];
  return (
    <LevelSection name={level} summary={[stage, formatNumber(locale, taught.length)].join(" · ")}>
      <OrderList list={`arabic-${plan.level}`} label={level} rows={rows} {...drag} />
      {rest.length > 0 && (
        <p className={MUTED}>
          {t.notInPlan}{" "}
          <span lang="ar" dir="rtl">
            {rest.map((item) => item.text).join("، ")}
          </span>
        </p>
      )}
    </LevelSection>
  );
}

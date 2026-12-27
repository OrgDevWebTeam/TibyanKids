import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { type QuranPlan, listQuranPlans } from "@/features/admin/api/quran-plan-api";
import { COMPETENCIES, type Competency } from "@/features/content/utils/add-content";
import { moveTask } from "@/features/content/utils/edit-mission";
import {
  type ArabicLevel as Arabic,
  listArabicLevels,
  saveArabicOrder,
} from "@/features/content/api/arabic-order-api";
import {
  type ContentRow,
  LEVELS,
  type Level,
  ageLabel,
  bandsOf,
  removeContent,
} from "@/features/content/utils/content-list";
import {
  OTHER_PLANET,
  type OrderedPlanet,
  type PlanetItem,
  type Planets,
  type Shelf,
  canDrop,
  isAtLevel,
  listPlanets,
  savePlanetOrder,
  shelfName,
  shelfOf,
  taskPlaceOf,
  withLevelOrder,
} from "@/features/content/utils/planet-order";
import {
  PLACES,
  PLANETS,
  type PlaceName as Place,
  type PlanetName as Planet,
  type PlanetWork,
  listPlanetWork,
} from "@/features/content/utils/planet-work";
import {
  BookOpenIcon,
  ChevronDownIcon,
  GlobeIcon,
  HeartIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  SparklesIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { RemoveDialog } from "@/features/content/components/delete-draft-dialog";
import { EditButton } from "./content-page";
import { type Dragged, OrderList, type OrderRow } from "@/features/content/components/order-list";
import {
  ArabicLevel,
  Chip,
  LevelSection,
  MUTED,
  QuranLevel,
  RemoveButton,
  TaskList,
  TaskSection,
  WaitingList,
} from "@/features/content/components/planet-parts";
import { useDropArea } from "@/features/content/hooks/use-drop-area";

// The content admin's Planets Content page (/admin/planets-content): the planets of Child World, each
// opened by its arrow (?open=faith opens one at once), and in each its three levels: Beginner,
// Intermediate and Advanced (Mohammad, 21/12). This replaces Ola's list of Faith and Manners (tibyan
// v2, 432-164337).
//
// What is created on a level of Faith, Manners or Story is a lesson of that level, for the age band it
// shows. It stays until the admin removes it. It is dragged to another place, level or planet; a new
// level or planet opens it in Edit planet content, since a Review admin approves the change. Quran
// and Arabic are the lessons that come with the app: their order can change, never their words, since
// each has its recordings and its AI check. The admin adds letters, words and sentences to Arabic. What was sent to review is on its level from that moment.
// A planet's tasks, which belong to days, are apart from its lessons. They are dragged too: to another
// place or planet, which sends the task to review for its new planet. Family tasks are not tasks of the
// child's: they are suggested to the parents and on no planet, so they have a card of their own after
// the planets, and stay in it.

const ICONS = {
  quran: BookOpenIcon,
  arabic: GlobeIcon,
  faith: SparklesIcon,
  character: HeartIcon,
  story: PlayIcon,
  family: UsersIcon,
};

type Data = { planets: Planets; arabic: Arabic[]; quran: QuranPlan[]; work: PlanetWork };

async function load(token: string): Promise<ApiResult<Data>> {
  const [planets, arabic, quran, work] = await Promise.all([
    listPlanets(token),
    listArabicLevels(token),
    listQuranPlans(token),
    listPlanetWork(token),
  ]);
  if (!planets.ok) return planets;
  if (!arabic.ok) return arabic;
  if (!quran.ok) return quran;
  if (!work.ok) return work;
  return {
    ok: true,
    data: {
      planets: planets.data,
      arabic: arabic.data.levels,
      quran: quran.data.plans,
      work: work.data,
    },
  };
}

const sorted = <T extends { id: string }>(items: T[], ids: string[]) =>
  ids.flatMap((id) => items.find((item) => item.id === id) ?? []);

export function Component() {
  const { dict } = useI18n();
  const t = dict.contentAdmin.planets;
  const [state, setState] = useState<ApiResult<Data>>();

  const read = useCallback(async () => {
    const session = getSession();
    if (session.status === "signed-in") setState(await load(session.token));
  }, []);
  useEffect(() => {
    void read();
  }, [read]);

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={t.subtitle} />
      {!state ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          {PLANETS.map((planet) => (
            <Skeleton key={planet} className="h-20 w-full rounded-card" />
          ))}
        </div>
      ) : state.ok ? (
        <PlanetList
          data={state.data}
          onChange={(data) => setState({ ok: true, data })}
          read={read}
        />
      ) : (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => void read()}>
              {t.retry}
            </Button>
          }
        >
          {t.loadFailed}
        </AlertBanner>
      )}
    </>
  );
}

type PlanetListProps = { data: Data; onChange: (data: Data) => void; read: () => Promise<void> };
type Moving = { item: PlanetItem; moveTo?: Planet; level?: Level };
type MovingTask = { row: ContentRow; to: Competency };
type Removing = { id: string; title: string; story: boolean };

function PlanetList({ data, onChange, read }: PlanetListProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.planets;
  const { levels } = dict.contentAdmin.content;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [open, setOpen] = useState<Place[]>(() =>
    PLACES.filter((planet) => planet === params.get("open")),
  );
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [movingTask, setMovingTask] = useState<MovingTask | null>(null);
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [notice, setNotice] = useState<
    "saved" | "failed" | "removed" | "sent" | "inUse" | "notMoved" | null
  >(null);
  // One save at a time, in the order the changes were made
  const queue = useRef(Promise.resolve());

  /** Shows the new order at once, then saves it. After a failure, the saved order is read again. */
  function change(next: Data, save: (token: string) => Promise<ApiResult<unknown>>) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    onChange(next);
    setNotice(null);
    queue.current = queue.current.then(async () => {
      const result = await save(session.token);
      setNotice(result.ok ? "saved" : "failed");
      if (!result.ok) await read();
    });
  }

  function order(planet: OrderedPlanet, ids: string[]) {
    const items = sorted<{ id: string }>(data.planets[planet], ids);
    change({ ...data, planets: { ...data.planets, [planet]: items } }, (token) =>
      savePlanetOrder(token, planet, ids),
    );
  }
  const orderArabic = (level: Arabic) => (ids: string[]) => {
    const byCode = new Map(level.items.map((item) => [item.code, item]));
    const items = ids.flatMap((id) => byCode.get(id) ?? []);
    const arabic = data.arabic.map((one) => (one === level ? { ...one, items } : one));
    change({ ...data, arabic }, (token) => saveArabicOrder(token, level.level, ids));
  };

  /** Asks before an item of the list `from` moves to another level, planet or both. */
  function askToMove(from: string, id: string, to: { planet: Planet; level?: Level }) {
    const shelf = shelfOf(from);
    if (!shelf || shelf.planet === "story") return;
    const item = data.planets[shelf.planet].find((lesson) => lesson.id === id);
    if (!item) return;
    setMoving({
      item,
      moveTo: to.planet === shelf.planet ? undefined : to.planet,
      level: to.level,
    });
  }

  /** The published tasks of a place, in order. */
  const tasksAt = (place: Place) =>
    data.planets.tasks.filter((item) =>
      data.work[place].tasks.some((row) => row.id === item.contentId),
    );
  /** A place's tasks in a new order; the other places' keep theirs. */
  function orderTasks(ids: string[]) {
    const next = ids.values();
    const { tasks } = data.planets;
    const order = tasks.map(({ id }) => (ids.includes(id) ? (next.next().value ?? id) : id));
    change({ ...data, planets: { ...data.planets, tasks: sorted(tasks, order) } }, (token) =>
      savePlanetOrder(token, "tasks", ids),
    );
  }
  function askToMoveTask(id: string, to: Competency) {
    const item = data.planets.tasks.find((task) => task.id === id);
    const row = PLACES.flatMap((place) => data.work[place].tasks).find(
      (task) => task.id === item?.contentId,
    );
    if (row) setMovingTask({ row, to });
  }
  async function sendTask({ row, to }: MovingTask) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSending(true);
    const result = await moveTask(session.token, row.id, to);
    setSending(false);
    setMovingTask(null);
    // Something is missing, such as its day: Edit task opens with the new place chosen
    if (result === "form") {
      void navigate(`/${locale}/admin/tasks/edit`, { state: { id: row.id, moveTo: to } });
      return;
    }
    setNotice(result === "failed" ? "notMoved" : result);
    if (result === "sent") {
      setOpen((now) => (now.includes(to) ? now : [...now, to]));
      await read();
    }
  }
  const taskProps = (place: Place) => ({
    place,
    tasks: data.work[place].tasks,
    waiting: data.work[place].waiting.filter((row) => row.type === "task"),
    items: tasksAt(place),
    onOrder: orderTasks,
    onRemove: ({ id, title }: ContentRow) => setRemoving({ id, title, story: false }),
    // A family task is on no planet and stays with the others
    moves:
      place === "family"
        ? []
        : COMPETENCIES.filter((to) => to !== place).map((to) => ({
            label: t.moveTo.replace("{planet}", t.names[to]),
            onMove: (id: string) => askToMoveTask(id, to),
          })),
    dragged,
    onDrag: setDragged,
  });

  const dropOn = (to: { planet: Planet; level?: Level }) =>
    dragged && !dragged.stays && canDrop(dragged.list, to)
      ? () => {
          const planet = COMPETENCIES.find((item) => item === to.planet);
          if (taskPlaceOf(dragged.list) && planet) askToMoveTask(dragged.id, planet);
          else askToMove(dragged.list, dragged.id, { planet: to.planet, level: to.level });
          setDragged(null);
        }
      : undefined;

  const count: Record<Planet, number> = {
    quran: data.planets.quran.length,
    arabic: data.arabic.reduce((sum, level) => sum + level.items.length, 0),
    faith: data.planets.faith.length,
    character: data.planets.character.length,
    story: data.planets.story.length,
  };
  const toggle = (place: Place) =>
    setOpen((now) =>
      now.includes(place) ? now.filter((name) => name !== place) : [...now, place],
    );
  const family = data.work.family;
  const dragProps = { dragged, onDrag: setDragged };
  const number = (value: number) => formatNumber(locale, value);
  const nameOf = ({ title }: PlanetItem) => (locale === "ar" ? title.ar : null) ?? title.en;

  function itemRow(planet: Shelf["planet"], item: PlanetItem): OrderRow {
    const name = nameOf(item);
    const story = planet === "story";
    return {
      id: item.id,
      name,
      title: (
        <span className="flex flex-wrap items-center gap-x-2">
          <bdi>{name}</bdi>
          <Chip
            text={t.ages.replace(
              "{ages}",
              bandsOf(item)
                .map((band) => ageLabel(band, locale))
                .join(", "),
            )}
          />
        </span>
      ),
      note: item.code,
      action: (
        <>
          <EditButton
            to={`/${locale}/admin/${story ? "content/edit" : "planets-content/edit"}`}
            id={item.contentId}
            label={t.editItem.replace("{name}", name)}
          />
          <RemoveButton
            name={name}
            onClick={() => setRemoving({ id: item.contentId, title: name, story })}
          />
        </>
      ),
    };
  }

  /** The lessons of a planet at one level, and what waits for review there. */
  function levelOf(planet: Shelf["planet"], level: Level | null) {
    const items = data.planets[planet].filter((item) => isAtLevel(item, level));
    const waiting = data.work[planet].waiting.filter(
      (row) => row.type !== "task" && isAtLevel(row, level),
    );
    // Only stories from before they were asked for a level can be without one
    if (level === null && items.length + waiting.length === 0) return null;
    const list = shelfName({ planet, level });
    const name = level ? levels[level] : t.noLevel;
    const moves = [];
    if (planet !== "story") {
      const other = OTHER_PLANET[planet];
      for (const item of LEVELS.filter((one) => one !== level)) {
        moves.push({
          label: t.moveTo.replace("{planet}", levels[item]),
          onMove: (id: string) => askToMove(list, id, { planet, level: item }),
        });
      }
      moves.push({
        label: t.moveTo.replace("{planet}", t.names[other]),
        onMove: (id: string) => askToMove(list, id, { planet: other }),
      });
    }
    const summary = [
      t.levelCounts[planet].replace("{count}", number(items.length)),
      waiting.length > 0 && t.waitingCount.replace("{count}", number(waiting.length)),
    ];
    return (
      <LevelSection
        key={level ?? "none"}
        name={name}
        summary={summary.filter(Boolean).join(" · ")}
        startsOpen
        drop={level ? dropOn({ planet, level }) : undefined}
      >
        {level === null && <p className={MUTED}>{t.noLevelNote}</p>}
        {items.length > 0 ? (
          <OrderList
            list={list}
            label={name}
            rows={items.map((item) => itemRow(planet, item))}
            onOrder={(ids) => order(planet, withLevelOrder(data.planets[planet], level, ids))}
            moves={moves}
            {...dragProps}
          />
        ) : (
          waiting.length === 0 && <p className={MUTED}>{t.emptyLevel[planet]}</p>
        )}
        <WaitingList rows={waiting} />
        {level && (
          <Link
            to={`/${locale}/admin/${planet === "story" ? "building-a-story" : "planets-content/new"}`}
            state={{ planet, level }}
            className={`${buttonClasses("secondary")} gap-2 self-start`}
          >
            <PlusIcon className="size-5 shrink-0" />
            {planet === "story" ? t.addStory : t.addLesson}
          </Link>
        )}
      </LevelSection>
    );
  }

  function content(planet: Planet) {
    if (planet === "quran") {
      return data.quran.map((plan) => (
        <QuranLevel
          key={plan.level}
          plan={plan}
          surahs={data.planets.quran}
          onOrder={(ids) => order("quran", ids)}
          {...dragProps}
        />
      ));
    }
    if (planet === "arabic") {
      return data.arabic.map((level) => (
        <ArabicLevel key={level.level} level={level} onOrder={orderArabic(level)} {...dragProps} />
      ));
    }
    return [...LEVELS, null].map((level) => levelOf(planet, level));
  }

  return (
    <>
      <p className={MUTED}>{t.help}</p>
      <p role="status" className="sr-only">
        {notice === "saved"
          ? t.saved
          : notice === "removed"
            ? t.removed
            : notice === "sent"
              ? t.taskSent
              : ""}
      </p>
      {notice === "failed" && <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>}
      {notice === "notMoved" && <AlertBanner tone="danger">{t.taskNotMoved}</AlertBanner>}
      {notice === "inUse" && <AlertBanner tone="warning">{t.inUse}</AlertBanner>}
      {PLANETS.map((planet) => {
        return (
          <PlanetCard
            key={planet}
            planet={planet}
            count={count[planet]}
            work={data.work[planet]}
            open={open.includes(planet)}
            onToggle={() => toggle(planet)}
            // On its own planet an item is dropped on a level
            drop={dropOn({ planet })}
          >
            {content(planet)}
            {(planet === "quran" || planet === "arabic") && (
              <Link
                to={`/${locale}/admin/content/new`}
                state={{ type: planet }}
                className={`${buttonClasses("secondary")} gap-2 self-start`}
              >
                {planet === "quran" ? (
                  <PencilIcon className="size-5 shrink-0" />
                ) : (
                  <PlusIcon className="size-5 shrink-0" />
                )}
                {planet === "quran" ? t.editPlan : t.addArabic}
              </Link>
            )}
            <TaskSection {...taskProps(planet)} />
          </PlanetCard>
        );
      })}
      <PlanetCard
        planet="family"
        count={family.tasks.length}
        work={{ tasks: [], waiting: family.waiting }}
        open={open.includes("family")}
        onToggle={() => toggle("family")}
      >
        <p className={MUTED}>{t.familyNote}</p>
        <TaskList {...taskProps("family")} label={t.names.family} />
        <Link
          to={`/${locale}/admin/content/new`}
          state={{ type: "family" }}
          className={`${buttonClasses("secondary")} gap-2 self-start`}
        >
          <PlusIcon className="size-5 shrink-0" />
          {t.addFamilyTask}
        </Link>
      </PlanetCard>
      {moving && (
        <MoveDialog
          to={moving.moveTo ? t.names[moving.moveTo] : moving.level ? levels[moving.level] : ""}
          body={(moving.moveTo ? t.moveBody : t.moveLevelBody).replace(
            "{title}",
            nameOf(moving.item),
          )}
          onClose={() => setMoving(null)}
          onMove={() =>
            void navigate(`/${locale}/admin/planets-content/edit`, {
              state: { id: moving.item.contentId, moveTo: moving.moveTo, level: moving.level },
            })
          }
        />
      )}
      {movingTask && (
        <MoveDialog
          to={t.names[movingTask.to]}
          body={t.moveTaskBody.replace("{title}", movingTask.row.title)}
          busy={sending}
          go={t.moveTaskGo}
          onClose={() => setMovingTask(null)}
          onMove={() => void sendTask(movingTask)}
        />
      )}
      {removing && (
        <RemoveDialog
          words={{
            title: t.removeTitle,
            body: (removing.story ? t.removeStory : t.removeBody).replace(
              "{title}",
              removing.title,
            ),
            button: t.remove,
            failed: t.removeFailed,
          }}
          run={(token) => removeContent(token, removing.id)}
          onClose={() => setRemoving(null)}
          onDone={() => {
            setRemoving(null);
            setNotice("removed");
            void read();
          }}
        />
      )}
    </>
  );
}

type PlanetCardProps = {
  planet: Place;
  count: number;
  work: PlanetWork[Place];
  open: boolean;
  onToggle: () => void;
  /** Set while a lesson or task that can move here is dragged. */
  drop?: () => void;
  children: ReactNode;
};

/** A planet, or the family tasks: its name and how much it has, and behind the arrow, what is in it. */
function PlanetCard({ planet, count, work, open, onToggle, drop, children }: PlanetCardProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.planets;
  const id = useId();
  const { area, over } = useDropArea(drop);
  const Icon = ICONS[planet];
  const edge = !drop
    ? "border-transparent bg-surface"
    : over
      ? "border-primary bg-secondary"
      : "border-dashed border-primary bg-surface";
  const number = (value: number) => formatNumber(locale, value);
  const summary = [
    t.counts[planet].replace("{count}", number(count)),
    work.tasks.length > 0 && t.tasksCount.replace("{count}", number(work.tasks.length)),
    work.waiting.length > 0 && t.waitingCount.replace("{count}", number(work.waiting.length)),
  ];
  return (
    <section aria-labelledby={id} {...area} className={`rounded-card border-2 ${edge}`}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={`flex min-h-20 w-full items-center gap-4 rounded-card px-4 text-start md:px-6 ${FOCUS_RING}`}
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary">
            <Icon className="size-5" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span id={id} className="text-xl leading-7 font-bold text-ink">
              {t.names[planet]}
            </span>
            <span className={MUTED}>{drop ? t.dropHere : summary.filter(Boolean).join(" · ")}</span>
          </span>
          <ChevronDownIcon
            className={`size-6 shrink-0 text-ink-muted ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      {open && <div className="flex flex-col gap-4 px-4 pb-6 md:px-6">{children}</div>}
    </section>
  );
}

type MoveDialogProps = {
  to: string;
  body: string;
  /** The button; "Continue" without one. */
  go?: string;
  busy?: boolean;
  onClose: () => void;
  onMove: () => void;
};

/** "Move to Faith planet?": children keep it where it is until a Review admin approves the move. */
function MoveDialog({ to, body, go, busy, onClose, onMove }: MoveDialogProps) {
  const t = useI18n().dict.contentAdmin.planets;
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      className="mx-auto mt-[14vh] w-[calc(100%-2rem)] max-w-[480px] rounded-[24px] border-0 bg-surface p-0 text-ink backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id={id} className="text-xl leading-7 font-bold">
          {t.moveTitle.replace("{planet}", to)}
        </h2>
        <p className="leading-6 text-ink">{body}</p>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => ref.current?.close()}>
            {t.cancel}
          </Button>
          <Button onClick={onMove} disabled={busy} aria-busy={busy}>
            {go ?? t.moveGo}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

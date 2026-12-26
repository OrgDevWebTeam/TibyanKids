import { AlertBanner, Button, EmptyState, Skeleton } from "@tibyan/ui";
import { type ReactNode, useState } from "react";
import { PageTitle } from "@/components/page-title";
import { fill } from "@/features/auth/auth-rules";
import {
  BookOpenIcon,
  CheckIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
  EyeIcon,
  HeartIcon,
  InfoIcon,
  PlayIcon,
  TargetIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { DOMAIN, domainColours } from "@/features/growth/growth-cards";
import {
  dayProgress,
  familyTasksOf,
  pendingFromEarlier,
  splitPending,
  stillOpen,
  tasksOf,
  todaysMissions,
} from "@/features/missions/mission-day";
import {
  dayKey,
  type WeekDay,
  weekLabel,
  weekProgress,
  weekStart,
} from "@/features/missions/mission-week";
import { type FamilyMission, type WeeklyValue } from "@/features/missions/missions-api";
import { TaskCard, TaskRow } from "@/features/missions/task-card";
import { useChildMissions } from "@/features/missions/use-child-missions";
import { formatDate, formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { useNameAmongSeveral, useSelectedChild } from "./dashboard-context";
import { HOME_LINK } from "./home-card";

// Tasks (Figma "Parent Dashboard", section 2, drawn as Family Tasks), with the parent's observation (P03,
// FR-FAM-002): how a family task works, then today's timeline (today's progress, observations
// still open from earlier days, today's tasks) with the rail beside it ("This week" and "How
// observations help"). Missions are open all day, two a day (Ola). The week switcher goes back a
// week at a time (#167); another week lists its own missions. This week's value (#178) heads the
// rail on this week only (Osama, 14/12). Under the child's tasks are the family tasks (Mohammad,
// 25/12): suggestions of the day for the parents, which count in none of the progress.

// Card: card/radius, border/subtle, 24px padding, Elevation/1.
const CARD =
  "rounded-button border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

export function Component() {
  const child = useSelectedChild();
  return <ChildTasks key={child.id} childId={child.id} childName={child.name} />;
}

function ChildTasks({ childId, childName }: { childId: string; childName: string }) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks;
  const nameShown = useNameAmongSeveral();
  // 0 is this week, -1 last week, and so on: the switcher never goes past this week.
  const [offset, setOffset] = useState(0);
  const [showRest, setShowRest] = useState(false);
  const current = offset === 0;
  const now = new Date();
  const start = weekStart(now, offset);
  // This week shows the latest missions, so one still open from last week waits under Pending
  // observations; another week shows exactly its own.
  const { state, announcement, reload, observe, finish, addNote } = useChildMissions(
    childId,
    t.saved,
    current ? undefined : dayKey(start),
  );
  const missions = state.status === "ready" ? state.missions : [];
  const shown = current ? todaysMissions(missions, now) : missions;
  const today = current ? tasksOf(shown) : [];
  const family = familyTasksOf(shown);
  const earlier = tasksOf(missions);
  const pending = current ? pendingFromEarlier(missions, now) : [];
  // Pending observations: the latest earlier day's, the others behind "1 more from Saturday", as on
  // the dashboard home (Ola, 14/12).
  const { latest, rest, restDay } = splitPending(pending);
  const [first] = latest;
  const latestDay = first ? new Date(first.assignedAt) : undefined;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const weekday = (date: Date) => formatDate(locale, date, { weekday: "long" });
  const pendingSub =
    !latestDay || latestDay.toDateString() === yesterday.toDateString()
      ? t.pendingSub
      : fill(t.pendingSubOn, { day: weekday(latestDay) });
  const weeklyValue = current && state.status === "ready" ? state.weeklyValue : undefined;
  const label = weekLabel(locale, t.week.label, start);
  const progress = dayProgress(today);
  // "1 of 2 missions done today"; in Arabic the total has its own form ("تمّت مهمة من مهمتين اليوم").
  const progressText = fill(t.dayProgress[new Intl.PluralRules(locale).select(progress.done)], {
    done: formatNumber(locale, progress.done),
    total: plural(locale, progress.total, t.dayTotal),
  });

  const pendingMeta = (mission: FamilyMission) =>
    [
      formatDate(locale, new Date(mission.assignedAt), { weekday: "long" }),
      mission.domain && t.domains[mission.domain],
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <>
      <PageTitle title={t.title} />
      {/* Page header: the title, with the week switcher beside it, under it on phones. */}
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{t.title}</h1>
          <p className="leading-6 font-medium text-ink-muted">{t.subtitle}</p>
        </div>
        <WeekSwitcher
          label={label}
          canGoNext={!current}
          onPrevious={() => setOffset((value) => value - 1)}
          onNext={() => setOffset((value) => Math.min(0, value + 1))}
        />
      </header>

      <ValueLoop />

      <p className="sr-only" role="status">
        {announcement}
      </p>

      {/* Content: today's timeline (16px between its blocks) and the 340px rail beside it from
          1280px, under it on smaller screens; 24px between them. */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {state.status === "loading" && (
            <div aria-busy="true" className="flex flex-col gap-4">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-56 w-full" />
            </div>
          )}

          {state.status === "failed" && (
            <AlertBanner
              tone="danger"
              action={
                <Button variant="secondary" onClick={() => void reload()}>
                  {dict.common.retry}
                </Button>
              }
            >
              {dict.common.loadFailed}
            </AlertBanner>
          )}

          {state.status === "ready" && current && missions.length === 0 && (
            <EmptyState title={t.emptyTitle} description={t.emptyBody} headingLevel={2} />
          )}

          {state.status === "ready" && !current && missions.length === 0 && (
            <EmptyState title={t.week.emptyTitle} description={t.emptyBody} headingLevel={2} />
          )}

          {!current && earlier.length > 0 && (
            // Another week: its missions, newest first, each with its answer or still open. The
            // rail's card already carries the week's name as a region, so this one stays unnamed.
            <section className="flex flex-col gap-4">
              <h2 className="sr-only">{label}</h2>
              {earlier.map((mission) => (
                <TaskCard
                  key={mission.id}
                  t={t}
                  locale={locale}
                  mission={mission}
                  childName={nameShown}
                  onObserve={observe}
                  onFinish={finish}
                />
              ))}
            </section>
          )}

          {today.length > 0 && (
            // Day progress: how many of today's missions are answered, with a success meter on a
            // light track, straight on the page (no card in the design).
            <div className="flex flex-col gap-3">
              <p className="text-lg leading-6 font-bold text-ink">{progressText}</p>
              <div
                role="meter"
                aria-label={progressText}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
                className="h-2 overflow-hidden rounded-full bg-line"
              >
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: `${(progress.done / progress.total) * 100}%` }}
                />
              </div>
            </div>
          )}

          {pending.length > 0 && (
            <section
              aria-labelledby="pending-observations"
              className={`flex flex-col gap-4 ${CARD}`}
            >
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-link">
                  <EyeIcon />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <h2 id="pending-observations" className="text-lg leading-6 font-bold text-ink">
                    {t.pendingTitle}
                  </h2>
                  <p className="text-caption text-ink-muted">{pendingSub}</p>
                </div>
                <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-warning-tint px-2 py-1 text-caption leading-none font-extrabold text-warning">
                  {formatNumber(locale, stillOpen(pending))}
                </span>
              </div>
              {(showRest ? pending : latest).map((mission) => (
                <TaskRow
                  key={mission.id}
                  t={t}
                  locale={locale}
                  mission={mission}
                  childName={nameShown}
                  meta={pendingMeta(mission)}
                  headingLevel={3}
                  onObserve={observe}
                  onFinish={finish}
                  plain
                />
              ))}
              {!showRest && rest.length > 0 && (
                <div className="border-t border-line pt-4">
                  <button
                    type="button"
                    aria-expanded={false}
                    onClick={() => setShowRest(true)}
                    className={HOME_LINK}
                  >
                    {restDay
                      ? plural(locale, rest.length, t.moreFrom).replace("{day}", weekday(restDay))
                      : plural(locale, rest.length, t.moreEarlier)}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Always there, so a day without a planned task says so (25/12). */}
          {current && missions.length > 0 && (
            <section aria-labelledby="tasks-today" className="flex flex-col gap-4">
              <h2 id="tasks-today" className="leading-6 font-bold text-ink-muted">
                {t.todayHeading}
              </h2>
              {today.length === 0 && (
                <p className={`${CARD} leading-6 font-medium text-ink-muted`}>{t.todayEmpty}</p>
              )}
              {/* In the day's order, as in the design: the morning's first. */}
              {[...today]
                .sort((one, other) => one.assignedAt.localeCompare(other.assignedAt))
                .map((mission) => (
                  <TaskCard
                    key={mission.id}
                    t={t}
                    locale={locale}
                    mission={mission}
                    childName={nameShown}
                    onObserve={observe}
                    onFinish={finish}
                    onAddNote={addNote}
                  />
                ))}
            </section>
          )}

          {family.length > 0 && (
            <section aria-labelledby="family-tasks" className="flex flex-col gap-4">
              <div className="flex flex-col">
                <h2 id="family-tasks" className="leading-6 font-bold text-ink-muted">
                  {t.familyHeading}
                </h2>
                <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.familySub}</p>
              </div>
              {family.map((mission) => (
                <TaskCard
                  key={mission.id}
                  t={t}
                  locale={locale}
                  mission={mission}
                  childName={nameShown}
                  onObserve={observe}
                  onFinish={finish}
                />
              ))}
            </section>
          )}
        </div>
        <div className="flex flex-col gap-6">
          {weeklyValue && <ValueCard value={weeklyValue} />}
          {state.status === "ready" && (
            <WeekCard
              title={current ? t.week.title : label}
              days={weekProgress(earlier, start, now)}
            />
          )}
          <ObservationsHelp childName={childName} />
        </div>
      </div>
    </>
  );
}

// The switcher's pills (Figma "Pill · chevron-left"): 48px, a 1.5px border/default ring, no fill,
// and a 20px chevron in primary.
const PILL = `grid size-12 shrink-0 place-items-center rounded-full border-[1.5px] border-[var(--tibyan-border)] text-primary transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:text-ink-disabled disabled:hover:bg-transparent ${FOCUS_RING}`;

/**
 * The week switcher (Figma "Date switcher", 8px gap): the pills around the week in Label (16/24
 * bold). Next stops at this week, since later weeks have no missions yet.
 */
function WeekSwitcher({
  label,
  canGoNext,
  onPrevious,
  onNext,
}: {
  label: string;
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const t = useI18n().dict.familyTasks.week;

  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label={t.previous} onClick={onPrevious} className={PILL}>
        <ChevronBackIcon />
      </button>
      <p aria-live="polite" className="leading-6 font-bold whitespace-nowrap text-ink">
        {label}
      </p>
      <button
        type="button"
        aria-label={t.next}
        disabled={!canGoNext}
        onClick={onNext}
        className={PILL}
      >
        <ChevronForwardIcon />
      </button>
    </div>
  );
}

/**
 * The rail's "This week's value" (#178): a heart, the value, and how many of its missions were done
 * in a Manners (coral) chip, with the line under the name when the API sends one.
 */
function ValueCard({ value }: { value: WeeklyValue }) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks.value;
  const name = value.name[locale];
  // "3 of 5 generosity missions"; in Arabic "3 من 5 مهام للكرم" (لـ + الكرم is written للكرم).
  const forValue =
    locale === "ar"
      ? name.startsWith("ال")
        ? `لل${name.slice(2)}`
        : `لـ${name}`
      : name.toLocaleLowerCase("en");
  const chip = plural(locale, value.total, t.missions)
    .replace("{done}", formatNumber(locale, value.done))
    .replace("{value}", forValue);

  return (
    <section
      aria-labelledby="week-value"
      className={`flex flex-col gap-4 ${CARD} ${DOMAIN}`}
      style={domainColours("character")}
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-link">
        <HeartIcon />
      </span>
      <h2 id="week-value" className="text-lg leading-6 font-bold text-ink">
        {fill(t.title, { value: name })}
      </h2>
      {value.description && (
        <p className="text-sm leading-5 font-medium text-ink-muted">{value.description[locale]}</p>
      )}
      <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-[var(--growth-tint)] px-3 py-1 text-caption leading-none font-extrabold text-[var(--growth-text)]">
        <HeartIcon className="size-4 shrink-0" />
        {chip}
      </span>
    </section>
  );
}

/**
 * The rail's "This week" (Figma: a card, 24px padding, 16px gap, H6 heading): the week's days in
 * 36px circles, each over its initial in Caption (12px between), in seven equal columns so they
 * fit the 340px rail and a 360px phone (fixed 8px gaps ran 10px out of the card). Today is ringed in
 * primary with how many of its missions are answered, a day all answered has a success check, and
 * a day without missions a dash. A day partly answered (not drawn in the design) shows its count.
 */
function WeekCard({ title, days }: { title: string; days: WeekDay[] }) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks.week;

  return (
    <section aria-labelledby="week-days" className={`flex flex-col gap-4 ${CARD}`}>
      <h2 id="week-days" className="leading-[22px] font-bold text-ink">
        {title}
      </h2>
      <ol className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const name = formatDate(locale, day.date, { weekday: "long" });
          const count = `${formatNumber(locale, day.done)}/${formatNumber(locale, day.total)}`;
          let text = fill(t.none, { day: name });
          if (day.total > 0 && day.done === day.total) text = fill(t.done, { day: name });
          else if (day.total > 0) {
            text = fill(t.partial, {
              day: name,
              done: formatNumber(locale, day.done),
              total: formatNumber(locale, day.total),
            });
          }
          let mark: ReactNode = "–";
          let look = "bg-raised text-ink-muted";
          if (day.state === "today") {
            mark = day.total > 0 ? count : "–";
            look = "border-2 border-primary bg-secondary text-link";
          } else if (day.state === "done") {
            mark = <CheckIcon className="size-4 shrink-0" />;
            look = "bg-success-tint text-success";
          } else if (day.state === "partial") {
            mark = count;
            look = "bg-secondary text-link";
          }

          return (
            <li key={day.date.getTime()} className="flex flex-col items-center gap-3">
              <span
                aria-hidden="true"
                className={`grid size-9 place-items-center rounded-full text-sm leading-5 font-medium ${look}`}
              >
                {mark}
              </span>
              <span aria-hidden="true" className="text-sm leading-5 font-medium text-ink-muted">
                {formatDate(locale, day.date, { weekday: "narrow" })}
              </span>
              <span className="sr-only">{text}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The rail's "How observations help" (Figma: an info-tint card, 24px padding, 16px gap): the info
 * icon and a Label heading in info text, then Body Small.
 */
function ObservationsHelp({ childName }: { childName: string }) {
  const { dict } = useI18n();
  const t = dict.familyTasks.observationsHelp;

  return (
    <section
      aria-labelledby="observations-help"
      className="flex flex-col gap-4 rounded-button border border-info-tint bg-info-tint p-6"
    >
      <div className="flex items-center gap-2 text-info">
        <InfoIcon />
        <h2 id="observations-help" className="leading-6 font-bold">
          {t.title}
        </h2>
      </div>
      {/* Body Small: 14/22, 14/24 in Arabic. The name keeps its own direction. */}
      <p className="text-sm leading-[22px] font-medium text-ink rtl:leading-6">
        {fill(t.body, { child: `⁨${childName}⁩` })}
      </p>
    </section>
  );
}

/** How a family task works: story, decision, concept, then the real-life mission. */
function ValueLoop() {
  const { dict } = useI18n();
  const t = dict.familyTasks.loop;
  const steps: { icon: ReactNode; label: string }[] = [
    { icon: <PlayIcon />, label: t.story },
    { icon: <TargetIcon />, label: t.decision },
    { icon: <BookOpenIcon />, label: t.concept },
    { icon: <HeartIcon />, label: t.mission },
  ];

  return (
    <section aria-labelledby="value-loop" className={`@container flex flex-col gap-4 ${CARD}`}>
      <h2 id="value-loop" className="leading-6 font-bold text-ink">
        {t.title}
      </h2>
      {/* A card 768px wide or more: the steps across it, a chevron halfway between each two.
          Narrower (phones, tablets, a narrow window): a list, one step under the other, without
          chevrons, so no step runs out of the card. */}
      <ol className="flex flex-col gap-4 @3xl:flex-row @3xl:items-center">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className={`flex min-w-0 items-center gap-2 ${index > 0 ? "@3xl:flex-1" : ""}`}
          >
            {index > 0 && (
              <span aria-hidden="true" className="hidden flex-1 justify-center @3xl:flex">
                <ChevronForwardIcon className="size-5 shrink-0 text-primary" />
              </span>
            )}
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-link">
              {step.icon}
            </span>
            <span className="min-w-0 leading-6 font-bold text-ink">{step.label}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

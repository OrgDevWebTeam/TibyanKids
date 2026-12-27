import { AlertBanner, Button, Skeleton, StatusBadge, type StatusTone } from "@tibyan/ui";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ageLabel } from "@/features/content/utils/content-list";
import { kindOf, problemText } from "@/features/content/utils/placement-form";
import {
  bankHealth,
  placementHistory,
  placementPreview,
  placementVersions,
  type BankHealth,
  type BankProblem,
  type HistoryEvent,
  type PlacementStatus,
  type PlacementVersion,
} from "@/features/content/api/placement-items-api";
import { type PlacementItem, isReading } from "@/shared/api/placement-api";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import { type Locale } from "@/shared/i18n/config";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { LetterTiles, Letters, Verse, WordChoices } from "@/features/child/pages/placement-page";
import { ReadAloud } from "@/features/child/components/placement-read-aloud";

// The parts of the placement test's screens (docs/contracts/placement-items.md) that the content
// team's pages and the reviewers' share: the status, the approval, the bank's health, and an item's
// preview, history and versions.

type Words = Dictionary["placementAdmin"];

/** Fills the `{name}` slots of a text: numbers in the page language, words as they are. */
export function fill(locale: Locale, text: string, values: Record<string, string | number>) {
  return text.replace(/\{(\w+)\}/g, (slot, name: string) => {
    const value = values[name];
    return value === undefined
      ? slot
      : typeof value === "number"
        ? formatNumber(locale, value)
        : value;
  });
}

const TONES: Record<PlacementStatus, StatusTone> = {
  draft: "neutral",
  in_review: "info",
  approved: "success",
  rejected: "warning",
  published: "success",
  archived: "neutral",
};

export function StatusTag({ status }: { status: PlacementStatus }) {
  const { dict } = useI18n();
  return <StatusBadge tone={TONES[status]}>{dict.placementAdmin.statuses[status]}</StatusBadge>;
}

/** The kind of an item, as the team names it: "Arabic: read a word aloud". */
export function useKindName() {
  const t = useI18n().dict.placementAdmin;
  return (version: Pick<PlacementVersion, "type" | "body">) =>
    t.kinds[kindOf(version.type, version.body)];
}

/** "Words · Hard" for a question, "Passage" for the rest. */
export function useStepName() {
  const t = useI18n().dict.placementAdmin;
  return (version: Pick<PlacementVersion, "step" | "difficulty">) =>
    [
      version.step && t.steps[version.step],
      version.difficulty && t.difficulties[version.difficulty],
    ]
      .filter(Boolean)
      .join(" · ");
}

export function useAges() {
  const { locale } = useI18n();
  return (bands: readonly string[]) =>
    bands.map((band) => ageLabel(band, locale)).join(locale === "ar" ? "، " : ", ");
}

/** Text kept in its own direction inside an Arabic sentence: a Latin name, a date. */
const isolate = (locale: Locale) => (text: string) =>
  locale === "ar" ? `\u2068${text}\u2069` : text;

/** The name before its role: "O-04" of "O-04 (religious reviewer)". */
const shortName = (by: string) => by.replace(/\s*\(.*\)\s*$/, "") || by;

/**
 * Who approved the version: a reviewer in the app, or (the seed) someone outside it. Nothing when
 * neither did: the status says where it stands.
 */
export function ApprovalLine({
  version,
  details = false,
}: {
  version: Pick<PlacementVersion, "approval" | "signOff">;
  /** The whole record of an approval given outside the app, as on the item's own page. */
  details?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const { approval, signOff } = version;
  const isolated = isolate(locale);
  if (approval) {
    const date = approval.at
      ? formatDate(locale, new Date(approval.at), { dateStyle: "medium" })
      : "";
    return (
      <span className="text-sm text-ink-muted">
        {approval.by
          ? fill(locale, t.approvedBy, { name: isolated(approval.by.name) })
          : t.approvedGone}
        {date && SEPARATOR + isolated(date)}
      </span>
    );
  }
  if (!signOff) return null;
  return (
    <span className="flex flex-col text-sm text-ink-muted">
      <span>{fill(locale, t.signedOff, { name: isolated(shortName(signOff.by)) })}</span>
      {details && (
        <bdi className="text-xs">
          {fill(locale, t.signOffDetails, {
            by: signOff.by,
            method: signOff.method,
            recordedBy: signOff.recordedBy,
            date: signOff.date,
          })}
        </bdi>
      )}
    </span>
  );
}

/** Each problem in the team's words. */
export function ProblemList({ problems }: { problems: readonly BankProblem[] }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const what = (problem: BankProblem) => {
    const key = [problem.step, problem.difficulty].filter(Boolean).join("_");
    return (
      t.needs[key as keyof Words["needs"]] ?? t.needs[problem.step as keyof Words["needs"]] ?? ""
    );
  };
  return (
    <ul className="list-inside list-disc">
      {problems.map((problem, i) => (
        <li key={i}>
          <bdi>{problemText(problem, t.problems, (band) => ageLabel(band, locale), what)}</bdi>
        </li>
      ))}
    </ul>
  );
}

/** Whether the bank children get now lets the test run, and what stops it. */
export function HealthBanner({ token, version = 0 }: { token: string; version?: number }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin.health;
  const [health, setHealth] = useState<ApiResult<BankHealth>>();
  useEffect(() => {
    let live = true;
    setHealth(undefined);
    void bankHealth(token).then((result) => live && setHealth(result));
    return () => {
      live = false;
    };
  }, [token, version]);
  if (!health) return <Skeleton className="h-20 w-full rounded-card" />;
  if (!health.ok) return <AlertBanner tone="warning">{t.failed}</AlertBanner>;
  const { release, problems } = health.data;
  const values = { number: release.number, items: release.items };
  return problems.length ? (
    <AlertBanner tone="danger" title={t.broken}>
      <p>{fill(locale, t.brokenBody, values)}</p>
      <ProblemList problems={problems} />
    </AlertBanner>
  ) : (
    <AlertBanner tone="success" title={t.ok}>
      {fill(locale, t.okBody, values)}
    </AlertBanner>
  );
}

/** Something read from the API: a skeleton while it comes, an error with Try again if it fails. */
function useLoaded<T>(load: () => Promise<ApiResult<T>>) {
  const [result, setResult] = useState<ApiResult<T>>();
  const read = useCallback(() => {
    setResult(undefined);
    void load().then(setResult);
  }, [load]);
  useEffect(() => {
    let live = true;
    void load().then((value) => live && setResult(value));
    return () => {
      live = false;
    };
  }, [load]);
  return { result, read };
}

function Failed({ title, retry }: { title: string; retry: () => void }) {
  const t = useI18n().dict.placementAdmin;
  return (
    <AlertBanner
      tone="danger"
      action={
        <Button variant="secondary" onClick={retry}>
          {t.retry}
        </Button>
      }
    >
      {title}
    </AlertBanner>
  );
}

const LANGUAGES = ["en", "ar"] as const;
const SEPARATOR = " · ";

/**
 * The item as the child sees it (features/child/pages/placement-page.tsx), in either language. The choices are in
 * the order written; read aloud cannot be pressed.
 */
export function PlacementPreview({ token, id }: { token: string; id: string }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin.preview;
  const [language, setLanguage] = useState<"en" | "ar">(locale);
  const load = useCallback(() => placementPreview<PlacementItem>(token, id), [token, id]);
  const { result, read } = useLoaded(load);
  if (!result) return <Skeleton className="h-64 w-full rounded-card" />;
  if (!result.ok) return <Failed title={t.failed} retry={read} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">{t.hint}</p>
        <div role="group" aria-label={t.language} className="flex gap-1">
          {LANGUAGES.map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={language === one}
              onClick={() => setLanguage(one)}
              className={`min-h-10 rounded-control border-2 px-3 text-sm font-bold ${FOCUS_RING} ${
                language === one
                  ? "border-primary bg-secondary text-on-secondary"
                  : "border-control bg-surface text-ink"
              }`}
            >
              {one === "ar" ? "العربية" : "English"}
            </button>
          ))}
        </div>
      </div>
      {result.data.preview.map((item) => (
        <ChildView key={item.code} item={item} language={language} />
      ))}
    </div>
  );
}

/** One item, drawn with the child's own parts, its words in the language chosen. */
function ChildView({ item, language }: { item: PlacementItem; language: "en" | "ar" }) {
  const t = useI18n().dict.placementAdmin.preview;
  const noop = () => undefined;
  return (
    <section
      dir={language === "ar" ? "rtl" : "ltr"}
      lang={language}
      // The child's parts keep their sizes: a narrow panel scrolls rather than squeezing them
      className="flex flex-col items-center-safe gap-5 overflow-x-auto rounded-[28px] border border-line bg-background px-4 py-6"
    >
      <h3 className="text-center text-xl font-bold text-ink">{item.prompt[language]}</h3>
      {"audioUrl" in item && item.audioUrl && <p className="text-sm text-ink-muted">{t.sound}</p>}
      {item.ayah && <Verse ayah={item.ayah} named={isReading(item)} />}
      {isReading(item) ? (
        <>
          {item.word && <Letters text={item.word} />}
          {/* Shown as the child sees it; nothing is recorded here */}
          <div inert className="w-full">
            <ReadAloud item={item} checking={false} onRead={noop} onWithoutMic={noop} />
          </div>
        </>
      ) : (
        <>
          {item.text && <Letters text={item.text} />}
          <fieldset className="w-full">
            <legend className="sr-only">{item.prompt[language]}</legend>
            {/* The child's tiles show the page's language: give them the preview's in both */}
            {(() => {
              const question = {
                ...item,
                choices: item.choices.map((choice) => ({
                  ...choice,
                  ar: choice[language],
                  en: choice[language],
                })),
              };
              return item.ayah ? (
                <WordChoices question={question} choice={undefined} onSelect={noop} />
              ) : (
                <LetterTiles question={question} choice={undefined} onSelect={noop} />
              );
            })()}
          </fieldset>
        </>
      )}
    </section>
  );
}

/** What the team did to the item, in all its versions, the newest first, 50 at a time. */
export function PlacementHistory({ token, id }: { token: string; id: string }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin.history;
  const [events, setEvents] = useState<HistoryEvent[]>();
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const read = useCallback(
    async (before?: string) => {
      setBusy(true);
      setFailed(false);
      const result = await placementHistory(token, id, before);
      setBusy(false);
      if (!result.ok) {
        setFailed(true);
        return;
      }
      setEvents((now) => [...(before ? (now ?? []) : []), ...result.data.events]);
      setNext(result.data.next);
    },
    [token, id],
  );
  useEffect(() => {
    void read();
  }, [read]);

  if (failed && !events) return <Failed title={t.failed} retry={() => void read()} />;
  if (!events) return <Skeleton className="h-40 w-full rounded-card" />;
  if (!events.length) return <p className="text-ink-muted">{t.empty}</p>;
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col divide-y divide-line">
        {events.map((event) => (
          <li key={event.id} className="flex flex-col gap-0.5 py-3">
            <span className="font-bold text-ink">
              {t.actions[event.action as keyof typeof t.actions] ?? event.action}
            </span>
            <span className="text-sm text-ink-muted">
              {fill(locale, t.who, {
                name: event.by?.name ?? t.gone,
                version: event.version ?? "",
              })}
              {SEPARATOR}
              <time dateTime={event.at}>
                {formatDate(locale, new Date(event.at), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </time>
            </span>
            {!!event.fields.length && (
              <bdi className="text-sm text-ink-muted">
                {fill(locale, t.changed, { fields: event.fields.join(", ") })}
              </bdi>
            )}
          </li>
        ))}
      </ol>
      {failed && (
        <p role="alert" className="text-danger">
          {t.failed}
        </p>
      )}
      {next && (
        <Button
          variant="secondary"
          loading={busy}
          onClick={() => void read(next)}
          className="self-start"
        >
          {t.older}
        </Button>
      )}
    </div>
  );
}

/** Every version of the item, the newest first, each one to open. */
export function PlacementVersions({
  token,
  id,
  open,
}: {
  token: string;
  id: string;
  /** A link to another version. */
  open: (version: PlacementVersion) => ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const load = useCallback(() => placementVersions(token, id), [token, id]);
  const { result, read } = useLoaded(load);
  if (!result) return <Skeleton className="h-40 w-full rounded-card" />;
  if (!result.ok) return <Failed title={t.versions.failed} retry={read} />;
  return (
    <ol className="flex flex-col divide-y divide-line">
      {result.data.versions.map((version) => (
        <li key={version.id} className="flex flex-wrap items-center gap-3 py-3">
          <span className="font-bold text-ink">
            {fill(locale, t.editor.version, { version: version.version })}
          </span>
          <StatusTag status={version.status} />
          <ApprovalLine version={version} />
          <span className="ms-auto">
            {version.id === id ? (
              <span className="text-sm font-bold text-ink-muted">{t.versions.current}</span>
            ) : (
              open(version)
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

const TABS = ["preview", "history", "versions"] as const;

/** Preview, History and Versions of a saved item, as tabs. */
export function ItemTabs({
  token,
  id,
  open,
  version = 0,
}: {
  token: string;
  id: string;
  open: (version: PlacementVersion) => ReactNode;
  /** Changes after a save, so the tabs read the item again. */
  version?: number;
}) {
  const { dict } = useI18n();
  const t = dict.placementAdmin.tabs;
  const [tab, setTab] = useState<(typeof TABS)[number]>("preview");
  const tabId = (one: string) => `placement-tab-${one}`;
  return (
    <section className="flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6">
      <div role="tablist" className="flex gap-1 border-b border-line">
        {TABS.map((one) => (
          <button
            key={one}
            id={tabId(one)}
            type="button"
            role="tab"
            aria-selected={tab === one}
            aria-controls={tabId(one) + "-panel"}
            onClick={() => setTab(one)}
            className={`-mb-px min-h-12 border-b-[3px] px-4 font-bold ${FOCUS_RING} ${
              tab === one ? "border-primary text-primary" : "border-transparent text-ink-muted"
            }`}
          >
            {t[one]}
          </button>
        ))}
      </div>
      <div
        id={tabId(tab) + "-panel"}
        role="tabpanel"
        aria-labelledby={tabId(tab)}
        key={tab + version}
      >
        {tab === "preview" ? (
          <PlacementPreview token={token} id={id} />
        ) : tab === "history" ? (
          <PlacementHistory token={token} id={id} />
        ) : (
          <PlacementVersions token={token} id={id} open={open} />
        )}
      </div>
    </section>
  );
}

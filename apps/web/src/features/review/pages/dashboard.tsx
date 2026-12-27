import { separator } from "@/features/review/components/moderation-list";
import { useDayRefresh } from "@/features/review/components/controls";
import { PublishAction } from "@/features/review/components/publish";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Skeleton, AlertBanner } from "@tibyan/ui";
import {
  InboxIcon,
  ArrowBackIcon,
  ClockIcon,
  CircleCheckIcon,
  TriangleAlertIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest, type ApiResult } from "@/shared/api/client";
import { useReview } from "./review-layout";

const sections = [
  ["review", ClockIcon, "bg-primary/10 text-primary"],
  ["publish", CircleCheckIcon, "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"],
  ["reported", TriangleAlertIcon, "bg-orange-500/15 text-orange-700 dark:text-orange-300"],
] as const;
/** Today, or the last 7 days with today (Mohammad, 2026-12-26). In the address, so it stays. */
const RANGES = ["today", "week"] as const;
type Range = (typeof RANGES)[number];
type Data = {
  badges: { review: number; reported: number };
  refreshAfterMs: number;
  date: string;
  /** The first day counted: the date itself, or six days before it. */
  from: string;
  timeZone: string;
  /** Each content admin's content: waiting for review, ready to publish, declined and live. */
  team?: TeamRow[];
} & Record<
  (typeof sections)[number][0],
  {
    total: number;
    /** `by`: the content admin who sent it, for what waits for review. */
    items: Array<{
      id: string;
      title: string | null;
      at: string;
      by?: string | null;
      publishDate?: string | null;
    }>;
  }
>;
type TeamRow = {
  id: string;
  name: string | null;
  inReview: number;
  ready: number;
  declined: number;
  published: number;
};

export function Component() {
  const { locale, dict } = useI18n();
  const t = dict.reviewAdmin;
  const { token, name, setCounts } = useReview();
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const range: Range = params.get("range") === "week" ? "week" : "today";
  const week = range === "week";
  /** A word for today, or its "last 7 days" form. */
  const w = <K extends keyof typeof t>(key: K) =>
    week ? (t[(key + "Week") as keyof typeof t] as string) : (t[key] as string);
  const [published, setPublished] = useState("");
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<ApiResult<Data>>();
  const refresh = useCallback(() => {
    setResult(undefined);
    setRevision((v) => v + 1);
  }, []);
  useEffect(() => {
    let current = true;
    setResult(undefined);
    void apiRequest<Data>("/api/v1/content/review-dashboard?range=" + range, { token }).then(
      (r) => {
        if (current) {
          setResult(r);
          setCounts(r.ok ? r.data.badges : {});
        }
      },
    );
    return () => {
      current = false;
    };
  }, [token, revision, range, setCounts]);
  useEffect(() => {
    if (result?.ok && sections.some(([key]) => hash === "#" + key))
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: "nearest" });
  }, [hash, result]);
  const data = result?.ok ? result.data : null;
  useDayRefresh(data?.refreshAfterMs, refresh);
  return (
    <>
      {published && (
        <p role="status">
          {t.published} {published}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">
            {name ? (
              <>
                {t.welcome} <bdi>{name}</bdi>
              </>
            ) : (
              t.dashboard
            )}
          </h1>
          {data && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              {t.role} <span aria-hidden className="size-1 rounded-full bg-ink-muted" />
              {week
                ? new Intl.DateTimeFormat(locale, {
                    dateStyle: "medium",
                    timeZone: "UTC",
                  }).formatRange(new Date(data.from), new Date(data.date))
                : new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(
                    new Date(data.date),
                  )}
              <span aria-hidden className="size-1 rounded-full bg-ink-muted" />
              {w("intro")}
            </p>
          )}
        </div>
        <div
          role="radiogroup"
          aria-label={t.rangeLabel}
          className="flex items-center gap-1 rounded-full bg-surface-muted p-1.5"
        >
          {RANGES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={range === value}
              className={
                "min-h-11 rounded-full px-4 text-sm font-bold text-ink-muted aria-checked:bg-surface aria-checked:text-primary aria-checked:shadow-sm " +
                FOCUS_RING
              }
              onClick={() =>
                setParams(value === "week" ? { range: "week" } : {}, { replace: true })
              }
            >
              {value === "week" ? t.rangeWeek : t.rangeToday}
            </button>
          ))}
        </div>
      </div>
      {result && !result.ok && (
        <AlertBanner tone="danger">
          {result.error.kind === "forbidden" ? t.denied : t.fail}{" "}
          <button className={"font-bold underline " + FOCUS_RING} onClick={refresh}>
            {t.retry}
          </button>
        </AlertBanner>
      )}
      <section aria-label={w("today")} aria-busy={!result} className="grid gap-4 md:grid-cols-3">
        {sections.map(([key, Icon, color]) => (
          <Link
            key={key}
            to={key === "review" ? "queue" : key === "publish" ? "publish" : "reports"}
            className={
              "rounded-[20px] border border-line bg-surface p-5 hover:border-primary " + FOCUS_RING
            }
          >
            <div className="flex items-center justify-between">
              <span className={"grid size-10 place-items-center rounded-xl " + color}>
                <Icon className="size-5" />
              </span>
              <ArrowBackIcon className="size-5 ltr:rotate-180" />
            </div>
            {!result ? (
              <Skeleton className="my-3 h-8 w-2/3" />
            ) : (
              <strong className="mt-2 block text-3xl tabular-nums">
                {data?.[key].total.toLocaleString(locale) ?? "—"}
              </strong>
            )}
            <div className="text-sm text-ink-muted">{w(`${key}Count`)}</div>
          </Link>
        ))}
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        {sections.map(([key, Icon, color]) => (
          <section
            key={key}
            id={key}
            className={
              "scroll-mt-24 rounded-[20px] border border-line bg-surface p-6 target:ring-2 target:ring-primary " +
              (key === "publish" ? "order-last lg:col-span-2" : "")
            }
          >
            <h2 className="mb-3 flex items-center gap-2 font-bold">
              {w(`${key}Count`)}
              <span className="text-sm font-normal text-ink-muted">
                {data?.[key].total.toLocaleString(locale)}
              </span>

              <Link
                className="ms-auto text-sm text-primary underline"
                to={key === "review" ? "queue" : key === "reported" ? "reports" : "publish"}
              >
                {t.viewAll}
              </Link>
            </h2>
            {!result ? (
              <div aria-busy="true" className="grid gap-3">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <Skeleton key={n} className={n % 2 ? "h-3 w-1/2" : "h-3 w-2/3"} />
                ))}
              </div>
            ) : !data ? (
              <button className={"text-primary underline " + FOCUS_RING} onClick={refresh}>
                {t.retry}
              </button>
            ) : data[key].items.length ? (
              <ul className="divide-y divide-line">
                {data[key].items.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 py-3">
                    <span
                      aria-hidden
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold text-on-secondary"
                    >
                      {<Icon className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1 text-sm">
                      <bdi className="block font-bold [overflow-wrap:anywhere]">
                        {key !== "publish" ? (
                          <Link
                            to={key === "review" ? "queue/detail" : "reports"}
                            state={{ id: item.id }}
                          >
                            {item.title ?? t.unavailable}
                          </Link>
                        ) : (
                          (item.title ?? t.unavailable)
                        )}
                      </bdi>
                      {key === "publish" ? (
                        // Its publication day, not when it was approved: that is what it waits for
                        <span className="text-xs text-ink-muted">
                          {item.publishDate ? (
                            <time dateTime={item.publishDate}>
                              {t.publishesOn.replace(
                                "{date}",
                                new Intl.DateTimeFormat(locale, {
                                  timeZone: "UTC",
                                  dateStyle: "medium",
                                }).format(new Date(item.publishDate + "T00:00:00Z")),
                              )}
                            </time>
                          ) : (
                            t.noDayShort
                          )}
                        </span>
                      ) : (
                        <span className="text-xs text-ink-muted">
                          <time dateTime={item.at}>
                            {new Intl.DateTimeFormat(locale, {
                              timeZone: data.timeZone,
                              ...(week && { dateStyle: "medium" }),
                              timeStyle: "short",
                            }).format(new Date(item.at))}
                          </time>
                          {item.by && <bdi>{separator + t.sentBy.replace("{name}", item.by)}</bdi>}
                        </span>
                      )}
                    </div>
                    {key === "publish" && (
                      <PublishAction
                        item={{
                          id: item.id,
                          title: item.title ?? t.unavailable,
                          ...(item.publishDate && { publishDate: item.publishDate }),
                        }}
                        done={() => {
                          setPublished(item.title ?? t.unavailable);
                          refresh();
                        }}
                      />
                    )}
                    {key === "review" && (
                      <span
                        className={"flex items-center gap-1 rounded-lg px-2 py-1 text-xs " + color}
                      >
                        <Icon className="size-4" />
                        {t.inReview}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex min-h-44 flex-col items-center justify-center gap-3 text-center">
                <span className="grid size-16 place-items-center rounded-full bg-secondary text-on-secondary">
                  <InboxIcon className="size-8" />
                </span>
                <strong>{key === "review" ? t.reviewEmpty : w(`${key}Empty`)}</strong>
                <p className="text-sm text-ink-muted">{t[`${key}Hint`]}</p>
              </div>
            )}
          </section>
        ))}
      </div>
      {data?.team && <Team rows={data.team} />}
    </>
  );
}

/** What each content admin sent: the review workspace by who it comes from. */
function Team({ rows }: { rows: TeamRow[] }) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const columns = ["inReview", "ready", "declined", "published"] as const;
  return (
    <section
      className="rounded-[20px] border border-line bg-surface p-6"
      aria-labelledby="content-team"
    >
      <h2 id="content-team" className="font-bold">
        {t.teamHeading}
      </h2>
      <p className="mb-3 text-sm text-ink-muted">{t.teamIntro}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-muted">{t.teamEmpty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-start text-sm [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-2 [&_th]:text-start">
            <thead className="bg-secondary/50 text-xs">
              <tr>
                <th>{t.contentAdmin}</th>
                {columns.map((key) => (
                  <th key={key}>{t[`team_${key}`]}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <bdi className="font-bold">{row.name ?? t.unavailable}</bdi>
                  </td>
                  {columns.map((key) => (
                    <td key={key} className="tabular-nums">
                      {row[key].toLocaleString(locale)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

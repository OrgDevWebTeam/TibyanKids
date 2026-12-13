import { Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { CircleCheckIcon } from "@/features/dashboard/dashboard-icons";
import {
  changeText,
  type ChildStatus,
  getChildStatus,
  type StatusBar,
} from "@/features/growth/child-status";
import { DOMAIN, domainColours } from "@/features/growth/growth-cards";
import { formatTemplate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { HOME_CARD } from "./home-card";

// Status at a glance on the dashboard home (Figma "Parent Dashboard", section 1, and "States ·
// Dashboard · Not on track"), from GET /children/:id/status (#176): the chip, one dot per day of
// the last 7 with the active ones filled, and a bar per growth domain with its change from the
// week before. The API's "sufficient" evidence is the design's "On track this week", "limited" is
// "Not on track this week". The design's sentence about the child ("Layla is growing steadily…")
// has no text from the API, so the card leaves it out.

type State = { status: "loading" } | { status: "failed" } | { status: "ready"; data: ChildStatus };

function useChildStatus(childId: string): State {
  const [state, setState] = useState<State>({ status: "loading" });
  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    void getChildStatus(session.token, childId).then((result) => {
      if (!live) return;
      setState(result.ok ? { status: "ready", data: result.data } : { status: "failed" });
    });
    return () => {
      live = false;
    };
  }, [childId]);
  return state;
}

// Tag text: Badge, 14/14 ExtraBold.
const CHIP =
  "inline-flex items-center gap-1 rounded-full px-3 py-1 text-caption leading-none font-extrabold";

export function StatusCard({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.status;
  const state = useChildStatus(childId);

  return (
    <section aria-label={t.label} className={`${HOME_CARD} lg:flex-row lg:items-start lg:gap-12`}>
      {state.status === "loading" && (
        <div role="status" className="flex w-full flex-col gap-3">
          <span className="sr-only">{t.loading}</span>
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}
      {state.status === "failed" && (
        <p role="alert" className="leading-6 font-medium text-ink-muted rtl:leading-7">
          {dict.common.loadFailed}
        </p>
      )}
      {state.status === "ready" && (
        <>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
            {state.data.evidenceStatus === "sufficient" ? (
              <span className={`${CHIP} bg-success-tint text-success`}>
                <CircleCheckIcon className="size-4 shrink-0" />
                {t.onTrack}
              </span>
            ) : (
              <span className={`${CHIP} bg-warning-tint text-warning`}>
                <CircleCheckIcon className="size-4 shrink-0" />
                {t.notOnTrack}
              </span>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span aria-hidden="true" className="flex gap-2">
                {Array.from({ length: state.data.totalDays }, (_, day) => (
                  <span
                    key={day}
                    className={`size-3 rounded-full ${day < state.data.activeDays ? "bg-success-fill" : "bg-line"}`}
                  />
                ))}
              </span>
              <span className="text-caption font-medium text-ink-muted">
                {formatTemplate(locale, t.activeDays, {
                  active: state.data.activeDays,
                  total: state.data.totalDays,
                })}
              </span>
            </div>
          </div>
          <ul className="flex w-full flex-col gap-4 lg:w-[420px] lg:shrink-0">
            {state.data.bars.map((bar) => (
              <DomainBar key={bar.domain} bar={bar} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function DomainBar({ bar }: { bar: StatusBar }) {
  const { dict, locale } = useI18n();
  const name = dict.growth.domains[bar.domain];
  const change = changeText(locale, bar);
  return (
    <li style={domainColours(bar.domain)} className={`flex flex-col gap-2 ${DOMAIN}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="leading-6 font-bold text-ink">{name}</span>
        {bar.trend === "steady" && (
          <span className={`${CHIP} bg-success-tint text-success`}>
            {dict.dashboard.status.steady}
          </span>
        )}
        {change && (
          <span className={`${CHIP} bg-[var(--growth-tint)] text-[var(--growth-text)]`}>
            <TrendGlyph down={bar.trend === "declined"} />
            <span dir="ltr">{change}</span>
          </span>
        )}
      </div>
      <div
        role="meter"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={bar.percentage ?? 0}
        aria-valuetext={
          bar.percentage === null ? dict.growth.chips.notAssessed : `${bar.percentage}%`
        }
        className="h-2 overflow-hidden rounded-full bg-line"
      >
        {bar.percentage !== null && (
          <div
            className="h-full rounded-full bg-[var(--growth-fill)]"
            style={{ width: `${bar.percentage}%` }}
          />
        )}
      </div>
    </li>
  );
}

/** Lucide trending-up / trending-down, mirrored in Arabic so it points along the reading. */
function TrendGlyph({ down }: { down: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="size-4 shrink-0 rtl:-scale-x-100"
    >
      {down ? (
        <>
          <path d="M16 17h6v-6" />
          <path d="m22 17-8.5-8.5-5 5L2 7" />
        </>
      ) : (
        <>
          <path d="M16 7h6v6" />
          <path d="m22 7-8.5 8.5-5-5L2 17" />
        </>
      )}
    </svg>
  );
}

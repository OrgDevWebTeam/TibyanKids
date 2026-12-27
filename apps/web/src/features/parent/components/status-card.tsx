import { Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { CircleCheckIcon } from "@/shared/components/dashboard-icons";
import { type ChildStatus, getChildStatus } from "@/features/parent/utils/child-status";
import { formatTemplate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { CHIP, DomainBars } from "./domain-bars";
import { HOME_CARD } from "./home-card";

// Status at a glance on the dashboard home (Figma "Parent Dashboard", section 1, and "States ·
// Dashboard · Not on track"), from GET /children/:id/status (#176): the chip, one dot per day of
// the last 7 with the active ones filled, and a bar per planet, Quran too (25/12), for the XP earned
// there, with its change from the 7 days before. The API's "sufficient" evidence is the design's "On track this week", "limited" is
// "Not on track this week". The design's sentence about the child ("Layla is growing steadily…")
// is the API's `summary`.

type State = { status: "loading" } | { status: "failed" } | { status: "ready"; data: ChildStatus };

/** The child's last 7 days from GET /children/:id/status; the weekly report's pending card too. */
export function useChildStatus(childId: string): State {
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

/** How the child is doing on each planet. */
export function StatusCard({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.status;
  const state = useChildStatus(childId);

  return (
    <section aria-label={t.label} className={HOME_CARD}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-12">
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
              {/* The design's sentence about the child (H5 on phones), when the API sends it. */}
              {state.data.summary && (
                <p className="text-[17px] leading-6 font-bold text-ink lg:text-xl lg:leading-7">
                  {state.data.summary[locale]}
                </p>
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
            <DomainBars bars={state.data.bars} className="w-full lg:w-[420px] lg:shrink-0" />
          </>
        )}
      </div>
    </section>
  );
}

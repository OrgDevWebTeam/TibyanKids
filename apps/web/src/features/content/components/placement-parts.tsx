import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useEffect, useState, type ReactNode } from "react";
import { ageLabel } from "@/features/content/utils/content-list";
import { problemText } from "@/features/content/utils/placement-form";
import {
  bankHealth,
  type BankHealth,
  type BankProblem,
  type PlacementVersion,
} from "@/features/content/api/placement-items-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { type Words, fill } from "./placement-look";
import { PlacementPreview } from "./placement-preview";
import { PlacementHistory, PlacementVersions } from "./placement-history";

// The parts of the placement test's screens (docs/contracts/placement-items.md) that the content
// team's pages and the reviewers' share: the status, the approval, the bank's health, and an item's
// preview, history and versions.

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

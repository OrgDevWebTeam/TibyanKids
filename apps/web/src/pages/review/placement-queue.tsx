import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { PageTitle } from "@/components/page-title";
import {
  listPlacementItems,
  type PlacementRow,
} from "@/features/content-admin/placement-items-api";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { TeacherPageHeader } from "@/features/dashboard/teacher-frame";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { ItemList } from "../content-admin/placement-items-page";
import { HealthBanner } from "../content-admin/placement-parts";
import { useReview } from "./review-layout";

// The reviewers' Placement test (docs/contracts/placement-items.md): the versions waiting for a
// review, the approved ones waiting to be published, or every item, with the bank's health.

const TABS = ["in_review", "approved", "all"] as const;
type Tab = (typeof TABS)[number];

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const { token, version } = useReview();
  const [tab, setTab] = useState<Tab>("in_review");
  const [list, setList] = useState<ApiResult<{ items: PlacementRow[] }>>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let live = true;
    setList(undefined);
    void listPlacementItems(token, tab === "all" ? {} : { status: tab }).then(
      (result) => live && setList(result),
    );
    return () => {
      live = false;
    };
  }, [token, tab, revision, version]);

  // With a status, each row is the version in it: the one being worked on
  const rows = list?.ok ? list.data.items : [];

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={t.review.subtitle} />
      <HealthBanner token={token} version={version} />
      <div role="group" aria-label={t.review.tabsLabel} className="flex flex-wrap gap-2">
        {TABS.map((one) => (
          <button
            key={one}
            type="button"
            aria-pressed={tab === one}
            onClick={() => setTab(one)}
            className={`min-h-11 rounded-full border-2 px-4 font-bold ${FOCUS_RING} ${
              tab === one
                ? "border-primary bg-secondary text-on-secondary"
                : "border-control bg-surface text-ink hover:border-control-hover"
            }`}
          >
            {t.review.tabs[one]}
          </button>
        ))}
      </div>
      {!list ? (
        <Skeleton className="h-64 w-full rounded-card" />
      ) : !list.ok ? (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => setRevision((n) => n + 1)}>
              {t.retry}
            </Button>
          }
        >
          {t.loadFailed}
        </AlertBanner>
      ) : rows.length ? (
        <ItemList rows={rows} base={`/${locale}/review/placement/detail`} action={t.review.open} />
      ) : (
        <p className="rounded-card bg-surface p-6 text-center text-ink-muted">
          {tab === "in_review" ? t.review.emptyInReview : t.empty}
        </p>
      )}
    </>
  );
}

import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { PageTitle } from "@/shared/components/page-title";
import {
  listPlacementItems,
  type PlacementRow,
  setPlacementActive,
} from "@/features/content/api/placement-items-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { ItemList } from "@/features/content/pages/placement-items-page";
import { HealthBanner } from "@/features/content/components/placement-parts";
import { useReview } from "./review-layout";
import { Toggle } from "@/features/review/components/taxonomy-rules";
import { button, link } from "@/features/review/components/controls";

// The reviewers' Placement test (docs/contracts/placement-items.md): the versions waiting for a
// review, the approved ones waiting to be published, or every item, with the bank's health. "In the
// test" lists the published ones with Taxonomy's switch: off, a question stays published but no
// child gets it (Mousa, 2026-12-27).

const TABS = ["in_review", "approved", "live", "all"] as const;
type Tab = (typeof TABS)[number];

/** The placement items that wait for a review. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const { token, version } = useReview();
  const [tab, setTab] = useState<Tab>("in_review");
  const [list, setList] = useState<ApiResult<{ items: PlacementRow[] }>>();
  const [revision, setRevision] = useState(0);
  const [turning, setTurning] = useState<PlacementRow>();
  const [message, setMessage] = useState<{ tone: "info" | "danger"; text: string }>();
  const r = dict.reviewAdmin;

  async function turn(row: PlacementRow, active: boolean) {
    setTurning(undefined);
    const result = await setPlacementActive(token, row.published!.id, active);
    setMessage(
      result.ok
        ? {
            tone: "info",
            text: (active ? t.review.onNotice : t.review.offNotice).replace("{code}", row.code),
          }
        : {
            tone: "danger",
            text: result.error.status === 409 ? t.review.tooFew : t.loadFailed,
          },
    );
    setRevision((n) => n + 1);
  }

  useEffect(() => {
    let live = true;
    setList(undefined);
    void listPlacementItems(
      token,
      tab === "all" ? {} : { status: tab === "live" ? "published" : tab },
    ).then((result) => live && setList(result));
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
      {message && (
        <p
          role="status"
          className={`rounded-control px-4 py-3 ${
            message.tone === "info" ? "bg-secondary text-on-secondary" : "bg-danger/10 text-danger"
          }`}
        >
          {message.text}
        </p>
      )}
      {turning && (
        <Dialog
          open
          title={r.deactivateTitle.replace("{title}", turning.code)}
          closeLabel={r.cancel}
          onClose={() => setTurning(undefined)}
          actions={
            <>
              <button className={link} onClick={() => setTurning(undefined)}>
                {r.cancel}
              </button>
              <button className={button} onClick={() => void turn(turning, false)}>
                {r.deactivate}
              </button>
            </>
          }
        >
          <p>{t.review.offBody}</p>
        </Dialog>
      )}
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
        <ItemList
          rows={rows}
          base={`/${locale}/review/placement/detail`}
          action={t.review.open}
          extra={
            tab === "live" || tab === "all"
              ? {
                  header: t.review.tabs.live,
                  cell: (row) =>
                    row.published && typeof row.active === "boolean" ? (
                      <span className="flex items-center gap-3">
                        <Toggle
                          on={row.active}
                          label={r.showFor.replace("{title}", row.code)}
                          onChange={(on) => (on ? void turn(row, true) : setTurning(row))}
                        />
                        <span className="font-bold">{row.active ? r.active : r.deactivated}</span>
                      </span>
                    ) : null,
                }
              : undefined
          }
        />
      ) : (
        <p className="rounded-card bg-surface p-6 text-center text-ink-muted">
          {tab === "in_review" ? t.review.emptyInReview : t.empty}
        </p>
      )}
    </>
  );
}

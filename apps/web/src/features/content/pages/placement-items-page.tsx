import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { EDITOR_KINDS, type EditorKind } from "@/features/content/utils/placement-form";
import {
  PLACEMENT_AGE_BANDS,
  PLACEMENT_STATUSES,
  PLACEMENT_STEPS,
  listPlacementItems,
  type PlacementFilters,
  type PlacementRow,
} from "@/features/content/api/placement-items-api";
import { ageLabel } from "@/features/content/utils/content-list";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { HealthBanner } from "@/features/content/components/placement-parts";
import {
  ApprovalLine,
  StatusTag,
  fill,
  useAges,
  useKindName,
  useStepName,
} from "@/features/content/components/placement-look";
import { PlacementOrder } from "@/features/content/components/placement-order";

// Placement test (docs/contracts/placement-items.md): every question, passage and the reading prompt
// of the placement test, with the bank's health over them. The filters are in the address, so a
// list can be opened again as it was.

const FILTER_KEYS = ["track", "step", "ageBand", "status", "q"] as const;
/** The reading prompt is never made again: it has one code, and a code is never used twice. */
const NEW_KINDS = EDITOR_KINDS.filter((kind) => kind !== "reading_prompt");
const SELECT = `min-h-12 w-full rounded-control border-2 border-control bg-surface px-3 text-ink ${FOCUS_RING}`;

/** The placement items, with their filters. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const session = getSession();
  const token = session.status === "signed-in" ? session.token : "";
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(
    FILTER_KEYS.flatMap((key) => (params.get(key) ? [[key, params.get(key)]] : [])),
  ) as PlacementFilters;
  const [search, setSearch] = useState(filters.q ?? "");
  const [list, setList] = useState<ApiResult<{ items: PlacementRow[] }>>();
  const [revision, setRevision] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const query = params.toString();

  useEffect(() => {
    let live = true;
    setList(undefined);
    // Only the filters go to the API: "view" is the page's own
    const sent = new URLSearchParams(query);
    sent.delete("view");
    void listPlacementItems(token, Object.fromEntries(sent)).then(
      (result) => live && setList(result),
    );
    return () => {
      live = false;
    };
  }, [token, query, revision]);

  // The code typed in the search goes to the address once the typing stops. Only a change does:
  // a navigation for nothing could take the place of the link just clicked.
  useEffect(() => {
    if (search.trim() === (filters.q ?? "")) return;
    const timer = window.setTimeout(() => setFilter("q", search.trim()), 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the search changes
  }, [search]);

  function setFilter(key: (typeof FILTER_KEYS)[number], value: string) {
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  }

  const filtered = FILTER_KEYS.some((key) => params.get(key));
  // "Order in the test" (Mousa, 2026-12-27): the whole published bank, in the address too
  const ordering = params.get("view") === "order";

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={t.subtitle}>
        <Button onClick={() => setChoosing(true)}>{t.newItem}</Button>
      </TeacherPageHeader>
      <HealthBanner token={token} />

      <div role="group" aria-label={t.order.views} className="flex flex-wrap gap-2">
        {([false, true] as const).map((one) => (
          <button
            key={String(one)}
            type="button"
            aria-pressed={ordering === one}
            onClick={() => setParams(one ? { view: "order" } : {}, { replace: true })}
            className={`min-h-11 rounded-full border-2 px-4 font-bold ${FOCUS_RING} ${
              ordering === one
                ? "border-primary bg-secondary text-on-secondary"
                : "border-control bg-surface text-ink hover:border-control-hover"
            }`}
          >
            {one ? t.order.title : t.order.questions}
          </button>
        ))}
      </div>

      {ordering ? (
        list?.ok ? (
          <PlacementOrder key={revision} rows={list.data.items} token={token} />
        ) : !list ? (
          <Skeleton className="h-64 w-full rounded-card" />
        ) : (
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
        )
      ) : (
        <>
          <section aria-label={t.filters.label} className="flex flex-wrap items-end gap-3">
            <FilterSelect
              label={t.filters.track}
              value={filters.track ?? ""}
              options={(["arabic", "quran"] as const).map((value) => [value, t.tracks[value]])}
              onChange={(value) => setFilter("track", value)}
            />
            <FilterSelect
              label={t.filters.step}
              value={filters.step ?? ""}
              options={PLACEMENT_STEPS.map((value) => [value, t.steps[value]])}
              onChange={(value) => setFilter("step", value)}
            />
            <FilterSelect
              label={t.filters.ageBand}
              value={filters.ageBand ?? ""}
              options={PLACEMENT_AGE_BANDS.map((value) => [value, ageLabel(value, locale)])}
              onChange={(value) => setFilter("ageBand", value)}
            />
            <FilterSelect
              label={t.filters.status}
              value={filters.status ?? ""}
              options={PLACEMENT_STATUSES.map((value) => [value, t.statuses[value]])}
              onChange={(value) => setFilter("status", value)}
            />
            <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm font-bold text-ink">
              {t.filters.search}
              <input
                type="search"
                dir="ltr"
                value={search}
                maxLength={40}
                onChange={(event) => setSearch(event.target.value)}
                className={SELECT + " font-normal"}
              />
            </label>
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setParams(new URLSearchParams(), { replace: true });
                }}
                className={`min-h-12 rounded-control px-3 font-bold text-primary underline ${FOCUS_RING}`}
              >
                {t.filters.clear}
              </button>
            )}
          </section>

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
          ) : list.data.items.length ? (
            <ItemList rows={list.data.items} base={`/${locale}/admin/placement/edit`} />
          ) : (
            <p className="rounded-card bg-surface p-6 text-center text-ink-muted">
              {filtered ? t.noMatch : t.empty}
            </p>
          )}
        </>
      )}

      <NewItemDialog open={choosing} onClose={() => setChoosing(false)} />
    </>
  );
}

/** One filter of the list. */
function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  const t = useI18n().dict.placementAdmin.filters;
  return (
    <label className="flex min-w-36 flex-col gap-1 text-sm font-bold text-ink">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={SELECT + " font-normal"}
      >
        <option value="">{t.all}</option>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The items: a table on wide screens, cards on phones. */
export function ItemList({
  rows,
  base,
  action,
  extra,
}: {
  rows: readonly PlacementRow[];
  /** The page that opens an item. */
  base: string;
  /** The words of the link: Open, or Review. */
  action?: string;
  /** One more column: the reviewer's switch on Placement test (Mousa, 2026-12-27). */
  extra?: { header: string; cell: (row: PlacementRow) => ReactNode };
}) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const kindName = useKindName();
  const stepName = useStepName();
  const ages = useAges();
  const target = (row: PlacementRow) => row.working?.id ?? row.id;
  const working = (row: PlacementRow) =>
    row.published && row.working
      ? fill(locale, t.working, {
          version: row.working.version,
          status: t.statuses[row.working.status],
        })
      : null;
  const open = (row: PlacementRow) => (
    <Link
      to={base}
      state={{ id: target(row) }}
      aria-label={[action ?? t.open, row.code].join(" ")}
      className={`inline-flex min-h-10 items-center justify-center rounded-control border-2 border-control bg-surface px-4 text-sm font-bold whitespace-nowrap text-primary hover:border-control-hover ${FOCUS_RING}`}
    >
      {action ?? t.open}
    </Link>
  );

  return (
    <>
      <div className="hidden overflow-x-auto rounded-card bg-surface md:block">
        <table className="w-full text-start [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle [&_th]:px-4 [&_th]:py-3 [&_th]:text-start">
          <thead className="border-b border-line text-sm text-ink-muted">
            <tr>
              <th scope="col">{t.columns.code}</th>
              <th scope="col">{t.columns.kind}</th>
              <th scope="col">{t.columns.ages}</th>
              <th scope="col">{t.columns.status}</th>
              <th scope="col">{t.columns.approval}</th>
              {extra && <th scope="col">{extra.header}</th>}
              <th scope="col">
                <span className="sr-only">{t.open}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.rootId}>
                <td>
                  <bdi dir="ltr" className="font-bold text-ink">
                    {row.code}
                  </bdi>
                </td>
                <td>
                  <span className="block text-ink">{kindName(row)}</span>
                  <span className="block text-sm text-ink-muted">{stepName(row)}</span>
                </td>
                <td className="text-sm text-ink">{ages(row.ageBands)}</td>
                <td>
                  <StatusTag status={row.status} />
                  {working(row) && (
                    <span className="mt-1 block text-xs text-ink-muted">{working(row)}</span>
                  )}
                </td>
                <td>
                  <ApprovalLine version={row} />
                </td>
                {extra && <td>{extra.cell(row)}</td>}
                <td className="text-end">{open(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {rows.map((row) => (
          <li key={row.rootId} className="flex flex-col gap-2 rounded-card bg-surface p-4">
            <div className="flex items-center justify-between gap-3">
              <bdi dir="ltr" className="font-bold text-ink">
                {row.code}
              </bdi>
              <StatusTag status={row.status} />
            </div>
            <span className="text-ink">{kindName(row)}</span>
            <span className="text-sm text-ink-muted">
              {[stepName(row), ages(row.ageBands)].filter(Boolean).join(" · ")}
            </span>
            {working(row) && <span className="text-xs text-ink-muted">{working(row)}</span>}
            <ApprovalLine version={row} />
            {extra?.cell(row)}
            <div className="self-end">{open(row)}</div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** "What do you want to add?": the kinds of item, then the editor. */
function NewItemDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const navigate = useNavigate();
  const [kind, setKind] = useState<EditorKind>(NEW_KINDS[0]!);
  const id = useId();
  if (!open) return null;
  return (
    <Dialog
      open
      title={t.chooseKind}
      closeLabel={t.editor.cancel}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.editor.cancel}
          </Button>
          <Button
            onClick={() => void navigate(`/${locale}/admin/placement/new`, { state: { kind } })}
          >
            {t.newItem}
          </Button>
        </>
      }
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t.chooseKind}</legend>
        {NEW_KINDS.map((one) => (
          <label
            key={one}
            className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-control border-2 px-3 font-medium text-ink ${
              kind === one ? "border-primary bg-secondary" : "border-control"
            }`}
          >
            <input
              type="radio"
              name={id}
              checked={kind === one}
              onChange={() => setKind(one)}
              className="size-5 accent-primary"
            />
            {t.kinds[one]}
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}

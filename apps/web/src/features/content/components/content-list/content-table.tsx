import { Skeleton } from "@tibyan/ui";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { ResizableTable } from "@/shared/components/resizable-table";
import { type ContentRow, PAGE_SIZE, statusOf } from "@/features/content/utils/content-list";
import { openOf } from "@/features/content/utils/content-target";
import {
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  GlobeIcon,
  LockIcon,
  PencilIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { useRowText } from "@/features/content/hooks/use-row-text";
import { useWords, CARD, type State, CELL, CodeLine, TypeChip, RowTitle } from "./list-basics";
import { DraftRow, DraftCard } from "./draft-rows";
import { NoteCell, RejectionBox, ReviewRow, ReviewCard } from "./review-rows";
import { Pager } from "./list-notes";

/** Table head: Title, Type, Age band, Level, Status, Last edited, and the Edit column. */
export function TableHead({ asRow = false }: { asRow?: boolean }) {
  const { dict } = useI18n();
  const c = dict.contentAdmin.content.columns;
  const words = useWords();
  const r = dict.contentAdmin.inReview;
  const cells: [string, string][] = words.review
    ? [
        [c.title, ""],
        [c.type, "w-[184px]"],
        [r.submitted, "w-[152px]"],
        [r.status, "w-[136px]"],
      ]
    : words.drafts
      ? [
          [c.title, ""],
          [c.type, "w-[184px]"],
          [c.edited, "w-[172px]"],
        ]
      : [
          [c.title, ""],
          [c.type, "w-[112px]"],
          [c.age, "w-[124px]"],
          [c.level, "w-[132px] max-xl:hidden"],
          [c.status, "w-[132px]"],
          [c.edited, "w-[124px] max-lg:hidden"],
        ];
  const head = (
    <tr>
      {cells.map(([label, width]) => (
        <th
          key={label}
          scope="col"
          className={`h-10 px-4 text-start text-[13px] leading-5 font-bold whitespace-nowrap text-ink-muted ${width}`}
        >
          {label}
        </th>
      ))}
      <th
        scope="col"
        className={`${words.drafts ? "w-[230px]" : words.review ? "w-16" : "w-[116px]"} px-4`}
      >
        <span className="sr-only">{dict.contentAdmin.content.edit}</span>
      </th>
    </tr>
  );
  if (asRow) return head;
  return (
    <table className="w-full table-fixed border-collapse bg-surface-muted">
      <thead>{head}</thead>
    </table>
  );
}

/** The content: rows on tablets and computers, cards on phones, and the pages. */
export function ContentTable({
  state,
  onPage,
  onDelete,
}: {
  state: State;
  onPage: (page: number) => void;
  onDelete: (row: ContentRow) => void;
}) {
  const { locale } = useI18n();
  const { title, drafts, review } = useWords();
  const tableName = "content-" + (review ? "review" : drafts ? "drafts" : "status");
  const rows = state.status === "ready" ? state.list.items : null;
  // Level or Age, and Last edited, hide on tablets; Drafts and In review show all theirs
  const hiding = (cell: number) =>
    drafts || review ? "" : cell === 3 ? "max-xl:hidden" : cell === 5 ? "max-lg:hidden" : "";
  const widths = review
    ? ["w-40", "w-14", "w-16", "w-20", "w-6"]
    : drafts
      ? ["w-40", "w-14", "w-16", "w-24"]
      : ["w-40", "w-14", "w-8", "w-6", "w-20", "w-14", "w-8"];

  return (
    <section className={`${CARD} overflow-hidden max-md:bg-transparent max-md:shadow-none`}>
      <ResizableTable
        name={tableName}
        aria-busy={rows === null}
        aria-label={title}
        className="hidden w-full table-fixed border-collapse md:table"
      >
        <thead className="bg-surface-muted">
          <TableHead asRow />
        </thead>
        <tbody>
          {rows === null
            ? Array.from({ length: PAGE_SIZE }, (_, index) => (
                <tr key={index} className="h-[70px] border-t border-line first:border-t-0">
                  {widths.map((width, cell) => (
                    <td key={cell} className={`px-4 ${hiding(cell)}`}>
                      <Skeleton className={`h-3 rounded-full ${width}`} />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) =>
                review ? (
                  <ReviewRow key={row.id} row={row} />
                ) : drafts ? (
                  <DraftRow key={row.id} row={row} onDelete={() => onDelete(row)} />
                ) : (
                  <Row key={row.id} row={row} />
                ),
              )}
        </tbody>
      </ResizableTable>

      <ul className="flex flex-col gap-3 md:hidden" aria-busy={rows === null}>
        {rows === null
          ? Array.from({ length: 3 }, (_, index) => (
              <li key={index} className={`${CARD} flex flex-col gap-3 p-4`}>
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-3 w-1/2" />
              </li>
            ))
          : rows.map((row) =>
              review ? (
                <ReviewCard key={row.id} row={row} />
              ) : drafts ? (
                <DraftCard key={row.id} row={row} onDelete={() => onDelete(row)} />
              ) : (
                <RowCard key={row.id} row={row} />
              ),
            )}
      </ul>

      {state.status === "ready" && (
        <Pager
          page={state.page}
          pages={state.list.pages}
          total={state.list.total}
          shown={rows?.length ?? 0}
          onPage={onPage}
          locale={locale}
        />
      )}
    </section>
  );
}

/** One content item of the table. */
function Row({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  const declined = row.status === "rejected" && row.rejection;
  const line = (
    <tr className="h-[72px] border-t border-line first:border-t-0 hover:bg-background/60">
      <td className="px-4 py-3">
        <RowTitle title={row.title} />
        <CodeLine
          row={row}
          className="block truncate text-[13px] leading-5 font-medium text-ink-muted"
        />
      </td>
      <td className="px-4">
        <TypeChip name={text.kind} />
      </td>
      <td className={`${CELL} tabular-nums`}>{text.age}</td>
      <td className={`${CELL} max-xl:hidden`}>{text.level}</td>
      <td className="px-4">
        <StatusPill row={row} />
      </td>
      <td className={`${CELL} whitespace-nowrap tabular-nums max-lg:hidden`}>{text.edited}</td>
      <td className="px-4 text-end">
        <EditLink row={row} />
      </td>
    </tr>
  );
  if (!declined) return line;
  // Why it was sent back; Edit is on its row
  return (
    <>
      {line}
      <tr>
        <NoteCell row={row} />
      </tr>
    </>
  );
}

/** One content item on a phone. */
function RowCard({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  return (
    <li className="flex flex-col gap-3">
      <div className={`${CARD} flex flex-col gap-2 p-4`}>
        <span className="leading-6 font-bold text-ink">
          <bdi>{row.title}</bdi>
        </span>
        <CodeLine row={row} className="text-sm leading-5 font-medium text-ink-muted" />
        <span className="text-sm leading-5 font-medium text-ink-muted">
          {[text.kind, text.age, text.edited].join(" · ")}
        </span>
        <span className="mt-1 flex items-center justify-between gap-4">
          <StatusPill row={row} />
          <EditLink row={row} />
        </span>
      </div>
      {row.status === "rejected" && <RejectionBox row={row} phone resend={false} />}
    </li>
  );
}

const STATUS_LOOK = {
  published: [GlobeIcon, "bg-secondary text-on-secondary"],
  approved: [CircleCheckIcon, "bg-success-tint text-success"],
  pending: [ClockIcon, "bg-info-tint text-info"],
  declined: [CircleXIcon, "bg-danger-tint text-danger"],
} as const;

/** Status: Published (globe), Approved (tick), Pending (clock) or Declined (cross). */
export function StatusPill({ row }: { row: ContentRow }) {
  const { dict } = useI18n();
  const status = statusOf(row);
  const [Icon, tone] = STATUS_LOOK[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[13px] leading-5 font-medium whitespace-nowrap ${tone}`}
    >
      <Icon className="size-4 shrink-0" />
      {dict.contentAdmin.content.statuses[status]}
    </span>
  );
}

/** The pencil and "Edit" in a frame, on the content lists and on Planets Content. */
export function EditButton({ to, id, label }: { to: string; id: string; label: string }) {
  const { dict } = useI18n();
  return (
    <Link
      to={to}
      state={{ id }}
      // Its row can be dragged, not the link
      draggable={false}
      aria-label={label}
      className={`inline-flex h-10 w-[84px] shrink-0 items-center justify-center gap-1.5 rounded-control border-2 border-control bg-surface text-sm leading-5 font-bold text-primary hover:border-control-hover hover:bg-background ${FOCUS_RING}`}
    >
      <PencilIcon className="size-4 shrink-0" />
      {dict.contentAdmin.content.edit}
    </Link>
  );
}

/** Opens the item to edit; a lock once it is published. */
function EditLink({ row }: { row: ContentRow }): ReactNode {
  // What is published is changed in Planets Content, which makes a new version
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  if (row.status === "published") {
    const locked = t.locked.replace("{title}", row.title);
    return (
      <span
        title={locked}
        className="inline-grid h-10 w-[84px] place-items-center text-ink-muted max-md:w-10"
      >
        <LockIcon className="size-5" />
        <span className="sr-only">{locked}</span>
      </span>
    );
  }
  const target = openOf(row);
  if (!target) return null;
  return (
    <EditButton
      to={`/${locale}/admin/${target.page}`}
      id={target.id}
      label={t.editLabel.replace("{title}", row.title)}
    />
  );
}

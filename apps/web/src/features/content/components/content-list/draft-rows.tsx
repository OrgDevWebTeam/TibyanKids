import type { ReactNode } from "react";
import { Link } from "react-router";
import type { ContentRow } from "@/features/content/utils/content-list";
import { formOf } from "@/features/content/utils/content-target";
import { PencilIcon, TrashIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { useRowText } from "@/features/content/hooks/use-row-text";
import { CARD, CELL, CodeLine, TypeChip, RowTitle } from "./list-basics";

/** Drafts: Continue editing and the bin. */
function DraftActions({ row, onDelete }: { row: ContentRow; onDelete: () => void }) {
  const { dict } = useI18n();
  const d = dict.contentAdmin.drafts;
  return (
    <span className="flex items-center justify-end gap-2">
      <ContinueLink row={row} />
      <button
        type="button"
        aria-label={d.deleteLabel.replace("{title}", row.title)}
        onClick={onDelete}
        className={`grid size-11 shrink-0 place-items-center rounded-full text-primary hover:bg-background ${FOCUS_RING}`}
      >
        <TrashIcon className="size-5" />
      </button>
    </span>
  );
}

/** A draft as a row: its title and code, its type, when it was last edited, and the actions. */
export function DraftRow({ row, onDelete }: { row: ContentRow; onDelete: () => void }) {
  const text = useRowText(row);
  return (
    <tr className="h-[70px] border-t border-line first:border-t-0">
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
      <td className={CELL}>{text.lastEdit}</td>
      <td className="px-4">
        <DraftActions row={row} onDelete={onDelete} />
      </td>
    </tr>
  );
}

/** A draft as a card on phones (574-217276). */
export function DraftCard({ row, onDelete }: { row: ContentRow; onDelete: () => void }) {
  const text = useRowText(row);
  return (
    <li className={`${CARD} flex flex-col gap-2 p-4`}>
      <span className="leading-6 font-bold text-ink">
        <bdi>{row.title}</bdi>
      </span>
      <CodeLine row={row} className="text-sm leading-5 font-medium text-ink-muted" />
      <span className="text-sm leading-5 font-medium text-ink-muted">
        {[text.kind, text.lastEdit].join(" · ")}
      </span>
      <span className="mt-2">
        <DraftActions row={row} onDelete={onDelete} />
      </span>
    </li>
  );
}

/**
 * Continue editing: the form the draft was made in, filled in. A story and its tasks open
 * Building a Story; a task, Faith or Manners, Add content. Quran and Arabic have no form yet.
 */
function ContinueLink({ row }: { row: ContentRow }): ReactNode {
  const { dict, locale } = useI18n();
  const d = dict.contentAdmin.drafts;
  const label = d.continueLabel.replace("{title}", row.title);
  const target = formOf(row);
  // A button, as Edit is on the Content page
  const look = `inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-control border-2 border-control bg-surface px-4 text-sm leading-5 font-bold whitespace-nowrap text-primary hover:border-control-hover hover:bg-background ${FOCUS_RING}`;
  if (target) {
    return (
      <Link
        to={`/${locale}/admin/${target.page}`}
        state={{ id: target.id }}
        aria-label={label}
        className={look}
      >
        <PencilIcon className="size-4 shrink-0" />
        {d.continue}
      </Link>
    );
  }
  return (
    <button type="button" aria-disabled="true" aria-label={label} className={`${look} opacity-50`}>
      <PencilIcon className="size-4 shrink-0" />
      {d.continue}
    </button>
  );
}

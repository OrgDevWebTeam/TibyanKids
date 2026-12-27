import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Place, PLACES, movedTo, placed } from "@/features/content/utils/planet-order";
import { ChevronDownIcon, MoreIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// One planet's content on Planets Content, in the order children get it. An item is dragged to its
// new place; its ⋯ menu does the same for a keyboard or a phone, and moves it to another
// level or planet.

/** What is being dragged, and from which list. */
export type Dragged = { list: string; id: string; stays?: boolean };

export type OrderRow = {
  id: string;
  /** The item's name, for the menu and the screen reader. */
  name: string;
  title: ReactNode;
  note?: ReactNode;
  /** Shown under the item once its arrow is pressed. */
  details?: ReactNode;
  action?: ReactNode;
  /** It only changes its place in this list. */
  stays?: boolean;
};

type OrderListProps = {
  /** Names this list while dragging. */
  list: string;
  label: string;
  rows: OrderRow[];
  dragged: Dragged | null;
  onDrag: (dragged: Dragged | null) => void;
  onOrder: (ids: string[]) => void;
  /** The other levels and planet an item can move to, and what happens then. */
  moves?: { label: string; onMove: (id: string) => void }[];
};

/** A list that can be put in another order. */
export function OrderList({
  list,
  label,
  rows,
  dragged,
  onDrag,
  onOrder,
  moves = [],
}: OrderListProps) {
  const { locale } = useI18n();
  const [over, setOver] = useState<{ id: string; side: "before" | "after" } | null>(null);
  const ids = rows.map((row) => row.id);
  const mine = dragged?.list === list ? dragged.id : null;
  const order = (next: string[]) => {
    if (next !== ids) onOrder(next);
  };

  return (
    <ol aria-label={label} className="flex flex-col">
      {rows.map((row, index) => {
        const target = mine && mine !== row.id && over?.id === row.id ? over.side : null;
        return (
          <li
            key={row.id}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              // Firefox drags nothing without data
              event.dataTransfer.setData("text/plain", row.name);
              onDrag({ list, id: row.id, stays: row.stays });
            }}
            onDragEnd={() => {
              onDrag(null);
              setOver(null);
            }}
            onDragOver={(event) => {
              if (!mine) return;
              event.preventDefault();
              const box = event.currentTarget.getBoundingClientRect();
              const side = event.clientY < box.top + box.height / 2 ? "before" : "after";
              if (over?.id !== row.id || over.side !== side) setOver({ id: row.id, side });
            }}
            onDrop={(event) => {
              if (!mine) return;
              event.preventDefault();
              if (over) order(placed(ids, mine, over.id, over.side));
              onDrag(null);
              setOver(null);
            }}
            className={`relative border-b border-line last:border-b-0 ${mine === row.id ? "opacity-40" : ""}`}
          >
            {target && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 z-10 h-1 rounded-full bg-primary ${target === "before" ? "-top-0.5" : "-bottom-0.5"}`}
              />
            )}
            <Row
              row={row}
              number={formatNumber(locale, index + 1)}
              menu={
                <RowMenu
                  name={row.name}
                  first={index === 0}
                  last={index === rows.length - 1}
                  onPlace={(place) => order(movedTo(ids, index, place))}
                  moves={(row.stays ? [] : moves).map(({ label, onMove }) => ({
                    label,
                    onMove: () => onMove(row.id),
                  }))}
                />
              }
            />
          </li>
        );
      })}
    </ol>
  );
}

/** One row of the list. */
function Row({ row, number, menu }: { row: OrderRow; number: string; menu: ReactNode }) {
  const t = useI18n().dict.contentAdmin.planets;
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* On a phone, Edit and Remove go under the title */}
      <div
        className={`flex items-center gap-x-3 py-2 sm:flex-nowrap ${row.action ? "flex-wrap" : ""}`}
      >
        <span
          aria-hidden="true"
          title={t.drag}
          className="grid h-11 w-6 shrink-0 cursor-grab grid-cols-2 place-content-center gap-1 text-ink-muted active:cursor-grabbing"
        >
          {Array.from({ length: 6 }, (_, dot) => (
            <span key={dot} className="size-1 rounded-full bg-current" />
          ))}
        </span>
        <span className="w-6 shrink-0 text-center text-sm font-bold text-ink-muted">{number}</span>
        <div
          className={`flex min-w-0 flex-1 flex-col sm:basis-0 ${row.action ? "basis-[calc(100%-6rem)]" : ""}`}
        >
          <span className="leading-7 font-bold text-ink">{row.title}</span>
          {row.note && (
            <span className="text-[13px] leading-5 font-medium text-ink-muted">{row.note}</span>
          )}
        </div>
        <div className="ms-auto flex items-center gap-3">
          {row.action}
          {row.details && (
            <button
              type="button"
              aria-expanded={open}
              aria-label={t.showItem.replace("{name}", row.name)}
              onClick={() => setOpen(!open)}
              className={`grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-background ${FOCUS_RING}`}
            >
              <ChevronDownIcon className={`size-5 ${open ? "rotate-180" : ""}`} />
            </button>
          )}
          {menu}
        </div>
      </div>
      {open && <div className="ps-16 pb-4">{row.details}</div>}
    </>
  );
}

type RowMenuProps = {
  name: string;
  first: boolean;
  last: boolean;
  onPlace: (place: Place) => void;
  moves: { label: string; onMove: () => void }[];
};

/** Moves the row, or opens what can be done with it. */
function RowMenu({ name, first, last, onPlace, moves }: RowMenuProps) {
  const t = useI18n().dict.contentAdmin.planets;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const items = [
    ...PLACES.map((place) => ({
      label: t.places[place],
      disabled: place === "first" || place === "up" ? first : last,
      run: () => onPlace(place),
    })),
    ...moves.map(({ label, onMove }) => ({ label, disabled: false, run: onMove })),
  ];

  return (
    <div
      className="relative shrink-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t.moveItem.replace("{name}", name)}
        onClick={() => setOpen(!open)}
        className={`grid size-11 place-items-center rounded-full text-ink-muted hover:bg-background ${FOCUS_RING}`}
      >
        <MoreIcon className="size-5" />
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          tabIndex={-1}
          aria-label={t.moveItem.replace("{name}", name)}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            const all = [
              ...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)"),
            ];
            const now = all.indexOf(document.activeElement as HTMLElement);
            all[(now + step + all.length) % all.length]?.focus();
          }}
          className="absolute end-0 top-full z-20 flex w-60 flex-col rounded-2xl border border-line bg-surface p-2 shadow-[0_12px_24px_-4px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent)]"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                close();
                item.run();
              }}
              className={`min-h-11 rounded-xl px-3 text-start text-sm leading-5 font-bold text-ink hover:bg-background disabled:text-ink-disabled disabled:hover:bg-transparent ${FOCUS_RING}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

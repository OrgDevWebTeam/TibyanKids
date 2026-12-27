import { type KeyboardEvent, useRef } from "react";

type Props<Id extends string> = {
  label: string;
  items: readonly { id: Id; title: string; sub?: string }[];
  value: Id;
  onChange: (id: Id) => void;
  /** The panel the tabs change. Its `aria-labelledby` is `tabId(panel, value)`. */
  panel: string;
  className: string;
};

/** The id of a tab. */
export const tabId = (panel: string, id: string) => `${panel}-tab-${id}`;

/** A row of tabs: the arrow keys follow the reading direction, Home and End go to the ends. */
export function Tabs<Id extends string>({
  label,
  items,
  value,
  onChange,
  panel,
  className,
}: Props<Id>) {
  const row = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const index = items.findIndex((item) => item.id === value);
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
    let next: number;
    if (step) next = (index + step + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else return;
    event.preventDefault();
    onChange(items[next]!.id);
    row.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }

  return (
    <div ref={row} className={`lp-tabs ${className}`} role="tablist" aria-label={label}>
      {items.map(({ id, title, sub }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={tabId(panel, id)}
          className="lp-tab"
          aria-selected={id === value}
          aria-controls={panel}
          tabIndex={id === value ? 0 : -1}
          onClick={() => onChange(id)}
          onKeyDown={onKeyDown}
        >
          <b>{title}</b>
          {sub && <small>{sub}</small>}
        </button>
      ))}
    </div>
  );
}

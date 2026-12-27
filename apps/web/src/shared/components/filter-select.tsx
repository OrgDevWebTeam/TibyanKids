import { type KeyboardEvent, useId, useState } from "react";
import { CheckSmallIcon, ChevronDownIcon } from "./session-icons";

/** The field of a filter (Forms/Select): 64px, 2px border/strong, 16px from the edges. */
export const filterFieldClasses = (open: boolean) =>
  [
    "flex min-h-16 w-full items-center gap-2 rounded-control border-2 px-4 text-start leading-6 font-medium text-ink",
    "hover:border-control-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
    open ? "border-primary" : "border-control bg-surface",
  ].join(" ");

/** The design's Elevation/3, of the lists and the date picker. */
export const ELEVATION_3 =
  "shadow-[0_12px_24px_-4px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

type Props<Value extends string> = {
  label: string;
  /** What the first option, no filter, says. */
  any: string;
  options: { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value | null) => void;
  /** Greyed out, as on an empty list (the content admin's Drafts, 434-166591). */
  disabled?: boolean;
};

/**
 * One list of the filter. A select-only combobox: focus stays on the field; the arrows, Home and
 * End move, Enter or Space chooses, and Escape or Tab closes. The list (Menu: bg/raised, radius/lg,
 * 8px padding, 44px options) opens over the page.
 */
export function FilterSelect<Value extends string>({
  label,
  any,
  options,
  value,
  onChange,
  disabled = false,
}: Props<Value>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const all: { value: Value | null; label: string }[] = [{ value: null, label: any }, ...options];
  const chosen = Math.max(
    all.findIndex((option) => option.value === value),
    0,
  );
  const last = all.length - 1;

  function show() {
    setActive(chosen);
    setOpen(true);
  }

  function choose(index: number) {
    onChange(all[index]?.value ?? null);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        event.preventDefault();
        show();
      }
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "Escape"].includes(key)) return;
    event.preventDefault();
    if (key === "ArrowDown") setActive(Math.min(active + 1, last));
    else if (key === "ArrowUp") setActive(Math.max(active - 1, 0));
    else if (key === "Home") setActive(0);
    else if (key === "End") setActive(last);
    else if (key === "Escape") setOpen(false);
    else choose(active);
  }

  return (
    <div className="relative flex min-w-0 flex-col gap-2">
      <span id={`${id}-label`} className="leading-6 font-bold text-ink">
        {label}
      </span>
      <button
        type="button"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        disabled={disabled}
        className={`${filterFieldClasses(open)} ${disabled ? "border-transparent! bg-surface-muted text-ink-muted" : "bg-surface"}`}
      >
        <bdi className="min-w-0 flex-1 truncate">{all[chosen]?.label}</bdi>
        <ChevronDownIcon
          className={`size-5 shrink-0 text-ink-muted motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-labelledby={`${id}-label`}
        className={`absolute inset-x-0 top-full z-20 mt-2 max-h-80 flex-col gap-1 overflow-y-auto rounded-2xl border border-line bg-raised p-2 ${ELEVATION_3} ${open ? "flex" : "hidden"}`}
      >
        {all.map((option, index) => (
          // The focus stays on the field, whose keys work the list.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events
          <li
            key={option.value ?? ""}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === chosen}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(index)}
            className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 py-1 leading-6 font-medium ${
              index === chosen ? "bg-secondary text-on-secondary" : "text-ink"
            } ${index === active ? "outline-2 -outline-offset-2 outline-primary/40" : ""}`}
          >
            <bdi className="min-w-0 flex-1">{option.label}</bdi>
            {index === chosen && <CheckSmallIcon className="size-5 shrink-0 text-primary" />}
          </li>
        ))}
      </ul>
    </div>
  );
}

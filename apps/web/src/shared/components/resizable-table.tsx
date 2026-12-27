import {
  type ComponentProps,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  type ColumnWidths,
  MIN_COLUMN,
  readWidths,
  resized,
  totalWidth,
} from "@/shared/utils/column-widths";

/** Under this the tables scroll or become cards, and there is no room to drag. */
const WIDE = "(min-width: 640px)";
const STEP = 16;
const storageKey = (name: string) => `tibyan.columns.${name}`;

type Edge = { index: number; label: string; left: number; width: number };
type Props = ComponentProps<"table"> & {
  /** Names the table where the browser keeps its widths. One name for each set of columns. */
  name: string;
};

function load(name: string) {
  try {
    return readWidths(localStorage.getItem(storageKey(name)));
  } catch {
    return undefined;
  }
}

function save(name: string, widths: ColumnWidths | undefined) {
  try {
    if (widths) localStorage.setItem(storageKey(name), JSON.stringify(widths));
    else localStorage.removeItem(storageKey(name));
  } catch {
    // Without storage the widths last until the page is left
  }
}

const same = (a: Edge[], b: Edge[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A table whose columns can be made wider or narrower: drag the line at the end of a heading, or
 * focus it and press the left and right arrows. Double click or Enter puts the columns back. The
 * browser remembers the widths. The table keeps its own look until a column is changed, then
 * scrolls sideways when the columns need more room than the page has.
 */
export function ResizableTable({ name, className = "", children, ...rest }: Props) {
  const t = useI18n().dict.common.columns;
  const table = useRef<HTMLTableElement>(null);
  const [widths, setWidths] = useState(() => load(name));
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [headHeight, setHeadHeight] = useState(0);
  const drag = useRef<{ index: number; x: number; from: ColumnWidths; now?: ColumnWidths }>(null);

  useEffect(() => {
    const media = matchMedia(WIDE);
    const onChange = () => setWide(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const headings = () => Array.from(table.current?.tHead?.rows[0]?.cells ?? []);
  const isRtl = () => !!table.current && getComputedStyle(table.current).direction === "rtl";

  // The headings are the page's own, so their widths are set here and not in its markup.
  useLayoutEffect(() => {
    const element = table.current;
    if (!element) return;
    const cells = headings();
    const used = wide && widths?.length === cells.length ? widths : undefined;
    const shown = cells.map((cell) => getComputedStyle(cell).display !== "none");
    const last = shown.lastIndexOf(true);
    cells.forEach((cell, i) => {
      // The last column takes what is left, so the table always fills its card
      const width = used?.[i];
      cell.style.width = !used ? "" : width && i !== last ? `${width}px` : "auto";
    });
    element.toggleAttribute("data-resized", !!used);
    element.style.tableLayout = used ? "fixed" : "";
    element.style.minWidth = used ? "0" : "";
    element.style.width = used ? `max(100%, ${totalWidth(used.filter((_, i) => shown[i]))}px)` : "";

    const measure = () => {
      const rtl = isRtl();
      const visible = headings()
        .map((cell, index) => ({ cell, index }))
        .filter(({ cell }) => cell.offsetWidth > 1);
      const next = visible.slice(0, -1).map(({ cell, index }) => ({
        index,
        label: cell.textContent?.trim() ?? "",
        left: element.offsetLeft + cell.offsetLeft + (rtl ? 0 : cell.offsetWidth),
        width: cell.offsetWidth,
      }));
      setEdges((current) => (same(current, next) ? current : next));
      setHeadHeight(element.tHead?.offsetHeight ?? 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    cells.forEach((cell) => observer.observe(cell));
    return () => observer.disconnect();
  }, [widths, wide, children]);

  /** Every column as wide as it is now; one that is hidden keeps what it had. */
  const current = (): ColumnWidths =>
    headings().map((cell, i) => cell.offsetWidth || (widths?.[i] ?? null));

  function reset() {
    setWidths(undefined);
    save(name, undefined);
  }

  function start(event: PointerEvent<HTMLDivElement>, index: number) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { index, x: event.clientX, from: current() };
  }

  function move(event: PointerEvent) {
    const held = drag.current;
    if (!held) return;
    const by = (event.clientX - held.x) * (isRtl() ? -1 : 1);
    // A press that does not move, as in a double click, changes nothing
    if (!held.now && Math.abs(by) < 3) return;
    held.now = resized(held.from, held.index, (held.from[held.index] ?? 0) + by);
    setWidths(held.now);
  }

  function stop() {
    if (drag.current?.now) save(name, drag.current.now);
    drag.current = null;
  }

  function press(event: KeyboardEvent, { index, width }: Edge) {
    if (event.key === "Enter") {
      event.preventDefault();
      reset();
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const wider = (event.key === "ArrowRight") !== isRtl();
    const next = resized(current(), index, width + (wider ? STEP : -STEP));
    setWidths(next);
    save(name, next);
  }

  return (
    <div className="relative overflow-x-auto">
      <table
        ref={table}
        {...rest}
        className={
          className +
          // Sized columns decide: long words wrap inside them, and nothing covers the next one
          " data-resized:[&_td]:overflow-hidden data-resized:[&_td]:[overflow-wrap:anywhere] data-resized:[&_td_*]:max-w-full data-resized:[&_th]:overflow-hidden"
        }
      >
        {children}
      </table>
      {wide &&
        headHeight > 0 &&
        edges.map((edge) => (
          // A separator that takes the focus is a control (ARIA window splitter)
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
          <div
            key={edge.index}
            role="separator"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={t.resize.replace("{column}", edge.label)}
            aria-valuenow={edge.width}
            aria-valuemin={MIN_COLUMN}
            title={t.hint}
            onPointerDown={(event) => start(event, edge.index)}
            onPointerMove={move}
            onPointerUp={stop}
            onPointerCancel={stop}
            onDoubleClick={reset}
            onKeyDown={(event) => press(event, edge)}
            style={{ left: edge.left - 6, height: headHeight }}
            className="group absolute top-0 flex w-3 cursor-col-resize touch-none justify-center py-2 outline-none select-none"
          >
            <span className="w-0.5 rounded-full bg-ink-muted/40 group-hover:bg-primary group-focus-visible:w-1 group-focus-visible:bg-focus group-active:bg-primary" />
          </div>
        ))}
    </div>
  );
}

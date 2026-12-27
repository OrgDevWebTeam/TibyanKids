import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { axisOf, labelled, showDay, type Revenue } from "@/features/admin/utils/revenue";
import { formatAmount, minorUnit } from "@/features/admin/utils/subscriptions";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// Revenue over time: one line. In Arabic time runs from right to left, as on the Growth page. The
// picture is one control that the arrow keys move through, and a table has the same numbers.

const WIDE = 12,
  NARROW = 6;
// More points than this are too close together for a mark on each
const MARKED = 40;

export function RevenueChart({ data }: { data: Revenue }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.revenue;
  const { points, grouping, currency, lastIsOpen } = data;
  const [active, show] = useState<number>();
  const count = points.length;
  const unit = minorUnit(currency);
  const axis = axisOf(
    points.map((point) => point.amount),
    unit,
  );
  const bottom = axis[0]!,
    top = axis.at(-1)!;
  // Parts of 100, from the start of the line and from the top
  const x = (index: number) => (count === 1 ? 50 : 2 + (index / (count - 1)) * 96);
  const y = (amount: number) => ((top - amount) / (top - bottom)) * 100;
  const at = (index: number) => `${x(index)},${y(points[index]!.amount)}`;
  const solid = lastIsOpen ? count - 1 : count;

  const name = (index: number) => {
    const { from } = points[index]!;
    if (grouping === "month") return showDay(locale, from, { month: "long", year: "numeric" });
    const day = showDay(locale, from, { day: "numeric", month: "long" });
    return grouping === "week" ? t.weekOf.replace("{day}", day) : day;
  };
  const years = points[0]!.from.slice(0, 4) !== points.at(-1)!.from.slice(0, 4);
  const tick = (index: number) => {
    const { from } = points[index]!;
    if (grouping !== "month") return showDay(locale, from);
    const january = years && from.slice(5, 7) === "01";
    return showDay(locale, from, { month: "short", ...(january ? { year: "2-digit" } : {}) });
  };
  const money = (amount: number) => formatAmount(locale, amount, currency);
  const [wide, narrow] = [labelled(count, WIDE), labelled(count, NARROW)];

  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const part = ((event.clientX - box.left) / box.width) * 100;
    const along = locale === "ar" ? 100 - part : part;
    const index = count === 1 ? 0 : Math.round(((along - 2) / 96) * (count - 1));
    show(Math.min(count - 1, Math.max(0, index)));
  }
  function key(event: KeyboardEvent) {
    const now = active ?? count - 1;
    const [next, before] =
      locale === "ar" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
    const to =
      event.key === next || event.key === "ArrowUp"
        ? now + 1
        : event.key === before || event.key === "ArrowDown"
          ? now - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? count - 1
              : undefined;
    if (event.key === "Escape") show(undefined);
    if (to === undefined) return;
    event.preventDefault();
    show(Math.min(count - 1, Math.max(0, to)));
  }
  const shown = active !== undefined && active < count ? active : undefined;

  return (
    <>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-xs text-ink-muted">
        <ol aria-hidden className="relative h-64 text-end lg:h-72">
          {/* Keeps the column as wide as the longest label */}
          <li className="invisible">
            {axis
              .map((line) => formatNumber(locale, line / unit))
              .reduce((a, b) => (b.length > a.length ? b : a))}
          </li>
          {axis.map((line) => (
            <li
              key={line}
              dir="ltr"
              className="absolute end-0 -translate-y-1/2"
              style={{ top: `${y(line)}%` }}
            >
              {formatNumber(locale, line / unit)}
            </li>
          ))}
        </ol>
        <div
          role="slider"
          tabIndex={0}
          aria-label={t.chartLabel}
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={(shown ?? count - 1) + 1}
          aria-valuetext={
            name(shown ?? count - 1) + ": " + money(points[shown ?? count - 1]!.amount)
          }
          className={"relative h-64 touch-pan-y rounded-control lg:h-72 " + FOCUS_RING}
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={(event) => {
            // A touch leaves at once; what it opened stays until the next one
            if (event.pointerType === "mouse") show(undefined);
          }}
          onFocus={() => show((index) => index ?? count - 1)}
          onBlur={() => show(undefined)}
          onKeyDown={key}
        >
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible rtl:-scale-x-100"
          >
            {axis.map((line) => (
              <line
                key={line}
                x1={0}
                x2={100}
                y1={y(line)}
                y2={y(line)}
                className={line === 0 && bottom < 0 ? "stroke-ink-muted" : "stroke-line"}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {shown !== undefined && (
              <line
                x1={x(shown)}
                x2={x(shown)}
                y1={0}
                y2={100}
                className="stroke-ink-muted"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )}
            <polyline
              points={Array.from({ length: solid }, (_, index) => at(index)).join(" ")}
              className="stroke-primary"
              fill="none"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {lastIsOpen && count > 1 && (
              <polyline
                data-testid="open-period"
                points={`${at(count - 2)} ${at(count - 1)}`}
                className="stroke-primary"
                fill="none"
                strokeWidth={2}
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {points.map((item, index) =>
            count <= MARKED || index === shown ? (
              <span
                key={item.from}
                aria-hidden
                className={
                  "absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface rtl:translate-x-1/2 " +
                  (index === shown ? "size-3 " : "size-2 ") +
                  (lastIsOpen && index === count - 1
                    ? "border-2 border-primary bg-surface"
                    : "bg-primary")
                }
                style={{ insetInlineStart: `${x(index)}%`, top: `${y(item.amount)}%` }}
              />
            ) : null,
          )}
          {shown !== undefined && (
            <div
              data-testid="chart-tooltip"
              aria-hidden
              className={
                "pointer-events-none absolute bottom-4 z-10 rounded-control border border-line bg-raised px-3 py-2 whitespace-nowrap shadow-lg " +
                // Beside the line, on the side with room
                (x(shown) > 50 ? "-translate-x-full rtl:translate-x-full" : "")
              }
              style={{
                insetInlineStart: `${x(shown)}%`,
                marginInlineStart: x(shown) > 50 ? -10 : 10,
              }}
            >
              <span className="block">{name(shown)}</span>
              <bdi className="block text-sm font-bold text-ink">{money(points[shown]!.amount)}</bdi>
            </div>
          )}
        </div>
        <span />
        <ol aria-hidden className="relative mt-3 h-5">
          {[...new Set([...wide, ...narrow])].map((index) => (
            <li
              key={index}
              className={
                "absolute -translate-x-1/2 whitespace-nowrap rtl:translate-x-1/2 " +
                (wide.includes(index) ? "" : "lg:hidden ") +
                (narrow.includes(index) ? "" : "max-lg:hidden")
              }
              style={{ insetInlineStart: `${x(index)}%` }}
            >
              {tick(index)}
            </li>
          ))}
        </ol>
      </div>
      <table className="sr-only">
        <caption>{t.chart}</caption>
        <thead>
          <tr>
            <th scope="col">{t.when}</th>
            <th scope="col">{t.revenue}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((item, index) => (
            <tr key={item.from}>
              <th scope="row">{name(index)}</th>
              <td>{money(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

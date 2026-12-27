import { type ReactNode } from "react";

// The cards of the dashboard home (Figma "Parent Dashboard", section 1).

/** Card: card/radius (28px), border/subtle, 24px padding, 16px gap, Elevation/1. */
export const HOME_CARD =
  "flex flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

/** The design's Link at the end of a card's header ("All tasks", "Full report"). */
export const HOME_LINK =
  "inline-flex min-h-11 items-center rounded-sm px-1 leading-6 font-bold text-link underline decoration-2 underline-offset-[3px] hover:bg-background active:bg-secondary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * A card's header: the icon bubble, the title (H5) and its line, and an optional end item. The
 * bubble is violet, or a domain's tint (`bubble`).
 */
export function HomeCardHeader({
  id,
  icon,
  title,
  sub,
  end,
  bubble = "bg-secondary text-link",
}: {
  id: string;
  icon: ReactNode;
  title: string;
  sub?: string;
  end?: ReactNode;
  bubble?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className={`grid size-10 shrink-0 place-items-center rounded-full ${bubble}`}>
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 id={id} className="text-lg leading-6 font-bold text-ink">
          {title}
        </h3>
        {sub && <p className="text-caption text-ink-muted">{sub}</p>}
      </div>
      {end}
    </div>
  );
}

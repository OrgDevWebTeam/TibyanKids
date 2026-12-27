import { type ComponentType, type ReactNode, useId } from "react";

// Quran progress (SCR-P05): Figma "Parent Dashboard", section 5 "Quran Progress", with its "No
// memorized surahs yet" and "Not started" frames. From GET /children/:id/quran-progress (#173, #184):
// how much of all the surahs is memorized and where the child is now, how practice works, the
// recordings waiting for the teacher, which the parent can play, the surahs the child knows by heart,
// and what the teacher said about each recording: text, a voice or both, only what was sent. The
// reviews card shows even before any review, so the parent knows what it is for (Osama, 15/12).

/** The design's cards: card/radius, the surface, Elevation/1, border/subtle. */
export const CARD =
  "flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] dark:border-line";

/** Icon bubble: the brand at 12% behind a brand icon. */
export const BUBBLE =
  "grid shrink-0 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary";

/** The dashed boxes: the teacher's step, and the empty memorized surahs. */
export const DASHED = "rounded-2xl border border-dashed border-line";

/** The rows of Pending review and Teacher reviews, and where the child is: the raised tint. */
export const TINT = "rounded-2xl bg-raised";

export function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm leading-5 font-bold text-ink-muted">{label}</p>
      {children}
    </div>
  );
}

/** A card of the tab: its icon bubble, its title (H5) and hint (Caption), a badge at the end. */
export function Card({
  icon: Icon,
  title,
  hint,
  badge,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint: string;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={CARD}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`${BUBBLE} size-10`}>
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 id={id} className="text-lg leading-6 font-bold text-ink">
            {title}
          </h3>
          <p className="text-sm leading-5 font-medium text-ink-muted">{hint}</p>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

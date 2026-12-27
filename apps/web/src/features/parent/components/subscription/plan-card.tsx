import { useId, type ReactNode } from "react";
import {
  type AwardIcon,
  CalendarIcon,
  CheckIcon,
  GraduationCapIcon,
  RocketIcon,
  SparklesIcon,
  SproutIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { fill } from "@/shared/utils/auth-rules";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CARD, RAISED } from "@/shared/components/settings-look";

// A plan as a parent sees it. The platform admin's page shows the same cards (admin/plans-page.tsx).

export const PLAN_ICONS: Record<string, typeof AwardIcon | undefined> = {
  starter: RocketIcon,
  family: UsersIcon,
  family_plus: GraduationCapIcon,
};

export const FREE_ICON = SproutIcon;

/** Up to four plans are in one row on a wide screen. More of them fill rows of three or four. */
export const columnsFor = (cards: number) => (cards === 5 || cards === 6 ? 3 : Math.min(cards, 4));

export type CardLook = {
  Icon: ({ className }: { className?: string }) => ReactNode;
  marked?: boolean;
  recommended?: boolean;
  /** Another word over the card, such as that it is hidden. */
  tag?: string;
};

type FrameProps = CardLook & {
  /** The plan the family has. */
  mine?: boolean;
  labelledBy?: string;
  /** The admin's editor: six parts, and the icon is the first. */
  stacked?: boolean;
  children: ReactNode;
};

/** The plan's icon. */
function CardIcon({
  Icon,
  marked = false,
  className = "",
}: Pick<CardLook, "Icon"> & { marked?: boolean | undefined; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-12 place-items-center rounded-2xl ${className} ${
        marked ? "bg-primary text-on-primary" : "bg-secondary text-primary"
      }`}
    >
      <Icon className="size-6" />
    </span>
  );
}

/** The box of a plan, with its icon and the word over it. */
export function CardFrame({
  Icon,
  mine = false,
  marked = mine,
  recommended = false,
  tag,
  labelledBy,
  stacked = false,
  children,
}: FrameProps) {
  const p = useI18n().dict.subscription.plans;
  const badge = tag ?? (mine ? p.current : recommended ? p.recommended : undefined);
  return (
    <li
      aria-labelledby={labelledBy}
      className={`relative rounded-card border-2 ${
        // The parts of a card share their rows with the cards beside it, so they line up
        stacked
          ? "row-span-6 grid min-w-0 grid-rows-subgrid gap-y-4 p-5"
          : "row-span-4 grid grid-rows-subgrid gap-y-5 p-6"
      } ${
        marked
          ? "border-primary bg-[color-mix(in_srgb,var(--tibyan-primary)_6%,var(--tibyan-surface))] shadow-[0_12px_32px_-8px_color-mix(in_srgb,var(--tibyan-primary)_35%,transparent)]"
          : `border-line bg-surface ${RAISED}`
      }`}
    >
      {badge && (
        <p
          className={`absolute inset-x-0 -top-3.5 mx-auto inline-flex min-h-7 w-fit items-center gap-1.5 rounded-full px-3 text-xs leading-5 font-bold whitespace-nowrap ${
            marked ? "bg-primary text-on-primary" : "bg-secondary text-on-secondary"
          }`}
        >
          {!tag && recommended && <SparklesIcon className="size-3.5 shrink-0" />}
          {badge}
        </p>
      )}
      {stacked && <CardIcon Icon={Icon} marked={marked} />}
      {children}
    </li>
  );
}

type CardProps = Omit<FrameProps, "children" | "labelledBy" | "stacked"> & {
  name: string;
  tagline?: string;
  price: string;
  /** The price without the plan's discount, crossed out, and the percent that is off. */
  full?: string;
  discount?: number;
  per: string;
  note?: ReactNode;
  lines: string[];
  /** The button. */
  children?: ReactNode;
};

/** One plan: its name, price, what it includes and its button. */
export function Card({
  name,
  tagline,
  price,
  full,
  discount,
  per,
  note,
  lines,
  children,
  ...frame
}: CardProps) {
  const { dict, locale } = useI18n();
  const p = dict.subscription.plans;
  const { Icon, mine, marked = mine } = frame;
  return (
    <CardFrame {...frame}>
      <div className="flex flex-col gap-1 pt-2">
        <CardIcon Icon={Icon} marked={marked} className="mb-3" />
        <h2 className="text-2xl leading-8 font-extrabold [overflow-wrap:anywhere] text-ink rtl:leading-9">
          {name}
        </h2>
        {tagline && (
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {tagline}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1">
        {full && discount && (
          <p className="flex flex-wrap items-center gap-2 text-base leading-6 font-bold text-ink-muted">
            <s>
              <span className="sr-only">{p.before} </span>
              {full}
            </s>
            <span className="rounded-full bg-success-tint px-2.5 py-0.5 text-xs leading-5 text-success">
              {fill(p.save, { percent: formatNumber(locale, discount) })}
            </span>
          </p>
        )}
        <p className="flex flex-wrap items-baseline gap-x-1">
          <span className="text-[2.5rem] leading-12 font-extrabold text-ink">{price}</span>
          <span className="text-sm leading-6 font-medium text-ink-muted">{per}</span>
        </p>
        <p className="text-xs leading-5 font-medium text-ink-muted">{note}</p>
      </div>
      <ul className="flex flex-col gap-3 border-t border-line pt-5">
        {lines.map((line) => (
          <li
            key={line}
            className="flex items-start gap-2 text-sm leading-[22px] font-medium text-ink rtl:leading-6"
          >
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{line}</span>
          </li>
        ))}
      </ul>
      <div className="self-end pt-2 *:px-2! *:text-sm! *:leading-5!">{children}</div>
    </CardFrame>
  );
}

type CustomCardProps = {
  title: string;
  tag?: string | undefined;
  marked?: boolean;
  /** What the family picked; without it, what there is to pick. */
  lines?: string[] | undefined;
  from: boolean;
  price: string;
  per: string;
  /** The way to change it. */
  children?: ReactNode;
};

/** The plan a family builds itself: what it picks, the lowest price, and the way there. */
export function CustomCard({
  title,
  tag,
  marked = false,
  lines,
  from,
  price,
  per,
  children,
}: CustomCardProps) {
  const t = useI18n().dict.subscription;
  const id = useId();
  const parts = [
    { Icon: UsersIcon, label: t.custom.childrenLabel },
    { Icon: RocketIcon, label: t.custom.tracksLabel },
    { Icon: CalendarIcon, label: t.custom.oneToOneLabel },
    { Icon: GraduationCapIcon, label: t.custom.groupLabel },
  ];
  return (
    <section
      aria-labelledby={id}
      className={`flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:p-8 ${CARD} ${RAISED} ${
        marked ? "border-2 border-primary" : ""
      }`}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={id} className="text-xl leading-7 font-extrabold text-ink rtl:leading-8">
              {title}
            </h2>
            {tag && (
              <span className="rounded-full bg-primary px-3 py-1 text-xs leading-5 font-bold text-on-primary">
                {tag}
              </span>
            )}
          </div>
          <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{t.plans.customBody}</p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {(lines?.map((label) => ({ Icon: CheckIcon, label })) ?? parts).map(({ Icon, label }) => (
            <li
              key={label}
              className="inline-flex min-h-9 items-center gap-2 rounded-full bg-surface-muted px-3 text-sm leading-5 font-bold text-ink"
            >
              <Icon className="size-4 shrink-0 text-primary" />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex shrink-0 flex-col gap-3 lg:items-end">
        <p className="flex items-baseline gap-1.5">
          {from && (
            <span className="text-sm leading-6 font-medium text-ink-muted">{t.plans.from}</span>
          )}
          <span className="text-[2rem] leading-10 font-extrabold text-ink">{price}</span>
          <span className="text-sm leading-6 font-medium text-ink-muted">{per}</span>
        </p>
        {children}
      </div>
    </section>
  );
}

import { Button } from "@tibyan/ui";
import { type ReactNode, useId } from "react";
import { AwardIcon, BookOpenIcon, PlusIcon } from "@/shared/components/dashboard-icons";
import { fill } from "@/shared/utils/session-format";
import {
  type ExperienceDraft,
  type QualificationDraft,
  type Subject,
  byRecent,
  postLength,
  yearsText,
} from "@/features/teacher/utils/profile-edit";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { experienceDates } from "@/shared/i18n/profile-format";
import {
  type Experience,
  type ProfileFields,
  type Qualification,
  type TeacherProfile,
  editableFields,
} from "@/shared/api/teacher-profile";

/** Card: radius/2xl, border/subtle, 24px padding (16px on phones), Elevation/1, no gap. */
export const CARD =
  "flex min-w-0 flex-col rounded-card border border-line bg-surface p-4 lg:p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

/** The details fields, so Save changes can move the focus to a problem. */
export const FIELD_IDS = {
  name: "profile-full-name",
  years: "profile-years",
  ages: "profile-ages",
} as const;

/** The Edit form: the profile's fields, with the years as typed. */
export type Draft = Omit<ProfileFields, "yearsOfExperience"> & { years: string };

export function toDraft(profile: TeacherProfile): Draft {
  const { yearsOfExperience, ...fields } = editableFields(profile);
  return {
    ...fields,
    experiences: byRecent(fields.experiences),
    years: yearsText(yearsOfExperience),
  };
}

/** The item form that is open: one at a time, for a new item (index null) or an existing one. */
export type OpenForm =
  | { kind: "experience"; index: number | null; draft: ExperienceDraft }
  | { kind: "qualification"; index: number | null; draft: QualificationDraft };

/**
 * Subject tags: Quran on action/secondary, Arabic on the Arabic tint with amber words, as the design
 * has them (the dark values are the growth cards' Arabic pair).
 */
export function SubjectTags({ subjects }: { subjects: readonly Subject[] }) {
  const { dict } = useI18n();
  const colour: Record<Subject, string> = {
    quran: "bg-secondary text-on-secondary",
    arabic:
      "bg-[#fff4de] text-[#e5a300] in-data-[theme=dark]:bg-[#604607] in-data-[theme=dark]:text-[#ffdd99]",
  };
  return (
    <ul className="flex flex-wrap gap-2">
      {subjects.map((subject) => (
        <li
          key={subject}
          className={`inline-flex rounded-full px-4 py-2 text-sm leading-5 font-bold ${colour[subject]}`}
        >
          {dict.teacher.profile.subjects[subject]}
        </li>
      ))}
    </ul>
  );
}

/** A list card: the H5 title (8px under it), then its items or its empty state. */
export function ListCard({
  title,
  action,
  className = "",
  children,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`${CARD} ${className}`}>
      <div className="flex flex-wrap items-center gap-4 pb-2">
        <h2 id={id} className="min-w-0 flex-1 text-lg leading-6 font-bold text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The items of a list, with a subtle 1px line between them. */
export function Items({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col divide-y divide-line">{children}</ul>;
}

/** An item row: the 40px icon bubble, 16px, the text, then its actions in Edit. */
function ItemRow({
  icon,
  children,
  actions,
}: {
  icon: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <li className="flex items-start gap-4 py-4">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,#5b2eff_12%,transparent)] text-primary"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {actions && <div className="flex shrink-0 gap-1 sm:gap-2">{actions}</div>}
    </li>
  );
}

const ITEM_TITLE = "leading-[22px] font-bold text-ink";

const ITEM_LINE = "text-sm leading-[22px] font-medium";

/** Experience: the job title, the organisation, the dates with how long it lasted, the place and
 * what was taught. */
export function ExperienceItem({ item, actions }: { item: Experience; actions?: ReactNode }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.profile;
  const { years, months } = postLength(item, new Date());
  // "Sep 2018 – Dec 2023 · 5 yrs 4 mos", as the design counts it.
  const yearsText = years > 0 ? plural(locale, years, t.years) : "";
  const monthsText = months > 0 ? plural(locale, months, t.months) : "";
  const length =
    yearsText && monthsText
      ? fill(t.length, { years: yearsText, months: monthsText })
      : yearsText || monthsText;
  const dates = experienceDates(locale, item, t.present);
  return (
    <ItemRow icon={<BookOpenIcon />} actions={actions}>
      <p className={ITEM_TITLE}>
        <bdi>{item.title}</bdi>
      </p>
      <p className={`${ITEM_LINE} text-ink`}>
        <bdi>{item.organization}</bdi>
      </p>
      <p className={`${ITEM_LINE} text-ink-muted`}>
        {length ? `${dates} · ` : dates}
        {length && <span className="whitespace-nowrap">{length}</span>}
      </p>
      {item.location && (
        <p className={`${ITEM_LINE} text-ink-muted`}>
          <bdi>{item.location}</bdi>
        </p>
      )}
      {item.taught && (
        <p className={`${ITEM_LINE} text-ink`}>
          <bdi>{item.taught}</bdi>
        </p>
      )}
    </ItemRow>
  );
}

/** Qualification: its name, the institution and the year. */
export function QualificationItem({ item, actions }: { item: Qualification; actions?: ReactNode }) {
  return (
    <ItemRow icon={<AwardIcon />} actions={actions}>
      <p className={ITEM_TITLE}>
        <bdi>{item.name}</bdi>
      </p>
      <p className={`${ITEM_LINE} text-ink`}>
        <bdi>{item.institution}</bdi>
      </p>
      <p className={`${ITEM_LINE} text-ink-muted`}>{item.year}</p>
    </ItemRow>
  );
}

/** Empty state: the icon in a 96px tint circle, the H3 title, one sentence and one action. */
export function EmptyList({
  icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-6 text-center">
      <span
        aria-hidden="true"
        className="grid size-24 place-items-center rounded-full bg-secondary text-on-secondary [&_svg]:size-12"
      >
        {icon}
      </span>
      <h3 className="text-2xl leading-8 font-bold text-ink">{title}</h3>
      <p className="max-w-[478px] leading-6 font-medium text-ink-muted">{body}</p>
      <Button onClick={onAction}>
        <PlusIcon />
        {action}
      </Button>
    </div>
  );
}

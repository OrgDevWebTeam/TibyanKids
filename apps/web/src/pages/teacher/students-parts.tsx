import { type ReactNode } from "react";
import { fill } from "@/features/sessions/session-format";
import { levelOf } from "@/features/teacher/student-format";
import { type MyStudent } from "@/features/teacher/teacher-api";
import { formatDate } from "@/i18n/format";
import { type useI18n } from "@/i18n/locale-data";

// What "My students" and a student's details say about a child (Figma "Teacher dashboard",
// 12 · My students).

type Strings = ReturnType<typeof useI18n>["dict"]["teacher"]["students"];
type Locale = ReturnType<typeof useI18n>["locale"];

/** "Juz’ Amma · Level 2", "Letters · Stage 3", or "None yet". */
export function levelLine(t: Strings, child: MyStudent): string {
  const level = levelOf(child);
  return level ? fill(t.levels[level.kind], { level: String(level.level) }) : t.noneYet;
}

/** "Needs practice · 30 Nov", or "None yet". */
export function reviewLine(t: Strings, locale: Locale, child: MyStudent): string {
  if (!child.lastReview) return t.noneYet;
  // "30 Nov", day first in both languages, as the design writes it
  const date = new Date(child.lastReview.reviewedAt);
  const day = `${formatDate(locale, date, { day: "numeric" })} ${formatDate(locale, date, { month: "short" })}`;
  return fill(t.reviews[child.lastReview.decision], { day });
}

/** The child's initial in a lilac circle (Avatar/Initial). */
export function Initial({ name, large = false }: { name: string; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-secondary font-bold text-on-secondary ${large ? "size-12 text-lg lg:size-14" : "size-12"}`}
    >
      {name.charAt(0)}
    </span>
  );
}

/** One label and its value, as in the cards. */
export function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-sm leading-5 font-medium text-ink-muted">{label}</dt>
      <dd className="text-sm leading-5 font-bold text-ink">{value}</dd>
    </div>
  );
}

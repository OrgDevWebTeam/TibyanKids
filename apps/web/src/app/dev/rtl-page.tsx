import { TextField } from "@tibyan/ui";
import { type ReactNode } from "react";
import { PageTitle } from "@/shared/components/page-title";
import { formatDate, formatNumber, plural, type PluralForms } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// Sample text for checking direction only; real screens take their text from the dictionaries.
const SAMPLES: Record<
  "ar" | "en",
  {
    title: string;
    mixed: string;
    name: string;
    mixedEnd: string;
    startEdge: string;
    next: string;
    play: string;
    typeHere: string;
    missions: PluralForms;
  }
> = {
  ar: {
    title: "فحص الاتجاه",
    mixed: "أكمل",
    name: "Adam Smith",
    mixedEnd: "مهمة اليوم بنجاح.",
    startEdge: "هذا الخط على بداية السطر: يمين بالعربي.",
    next: "التالي (السهم ينقلب)",
    play: "تشغيل (لا ينقلب)",
    typeHere: "اكتب بالعربي أو بالإنجليزي",
    missions: {
      zero: "لا مهمات",
      one: "مهمة واحدة",
      two: "مهمتان",
      few: "{count} مهمات",
      many: "{count} مهمة",
      other: "{count} مهمة",
    },
  },
  en: {
    title: "Direction check",
    mixed: "",
    name: "آدم",
    mixedEnd: "finished today's task.",
    startEdge: "This line is on the start edge: left in English.",
    next: "Next (the arrow flips)",
    play: "Play (never flips)",
    typeHere: "Type in Arabic or English",
    missions: { one: "{count} task", other: "{count} tasks" },
  },
};

/** A titled part of the test page. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="border-b border-line pb-2 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

// Developer page for checking Arabic and English layout. Only routed in development (see router.tsx).
export function Component() {
  const { locale } = useI18n();
  const s = SAMPLES[locale];
  const date = new Date(Date.UTC(2026, 10, 4));

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6">
      <PageTitle title="RTL check" />
      <h1 className="text-2xl font-semibold">{s.title}</h1>

      <Section title="Mixed text · <bdi>">
        <p>
          {s.mixed} <bdi>{s.name}</bdi> {s.mixedEnd}
        </p>
      </Section>

      <Section title="Numbers · dates · plurals (Intl)">
        <ul className="flex flex-col gap-1">
          <li>{formatNumber(locale, 1234567.89)}</li>
          <li>{formatDate(locale, date, { dateStyle: "full", timeZone: "UTC" })}</li>
          {[0, 1, 2, 3, 11, 100].map((count) => (
            <li key={count}>{plural(locale, count, s.missions)}</li>
          ))}
        </ul>
      </Section>

      <Section title="Logical spacing · mirroring">
        <p className="border-s-4 border-primary ps-4">{s.startEdge}</p>
        <p className="flex items-center gap-2">
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            aria-hidden="true"
            className="rtl:-scale-x-100"
          >
            <path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          {s.next}
        </p>
        <p className="flex items-center gap-2">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M6 4l10 6-10 6z" fill="currentColor" />
          </svg>
          {s.play}
        </p>
      </Section>

      <Section title="Typing · dir=auto">
        <TextField id="rtl-free-text" label={s.typeHere} />
      </Section>
    </main>
  );
}

import type { ReactNode } from "react";
import { fill } from "@/shared/utils/auth-rules";
import type { Practice, SurahName, Waiting } from "@/features/parent/utils/quran-progress";
import { isolate } from "@/shared/utils/session-format";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { CHIP } from "@/features/parent/components/domain-bars";
import { RecordingClip } from "@/features/parent/components/review-clips";
import { TINT } from "./quran-look";

/** "Recorded today", "Recorded yesterday", or the day it was recorded. */
function useRecordedOn() {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  return (recordedAt: string) => {
    const date = new Date(recordedAt);
    const days = calendarDaysAgo(date, new Date());
    if (days <= 0) return t.recordedToday;
    if (days === 1) return t.recordedYesterday;
    return fill(t.recordedOn, {
      date: formatDate(locale, date, { day: "numeric", month: "short" }),
    });
  };
}

/** Whole calendar days between two dates, in the parent's time zone. */
function calendarDaysAgo(date: Date, now: Date): number {
  const day = (value: Date) =>
    Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / (24 * 60 * 60 * 1000);
  return day(now) - day(date);
}

/** "Surah Al-Ikhlas, Ayah 4", or "Ayah 4" when the surah has no name. */
export function usePlace() {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  return (name: SurahName | null | undefined, ayah: number) => {
    const values = { ayah: formatNumber(locale, ayah) };
    return name ? fill(t.place, { ...values, surah: name[locale] }) : fill(t.ayahOnly, values);
  };
}

/** A waiting recitation: the ayah and when, why it went to the teacher, and its recording. */
export function WaitingRow({ item, teacher }: { item: Waiting; teacher?: string | null }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const why =
    item.reason === "not_checked"
      ? t.notChecked
      : item.about
        ? fill(t.unsureAbout, { about: item.about[locale] })
        : t.unsure;
  return (
    <AttemptRow
      item={item}
      hint={why}
      chip={
        <span className={`${CHIP} bg-warning-tint text-warning`}>
          {teacher ? fill(t.withNamed, { teacher: isolate(teacher) }) : t.withTeacher}
        </span>
      }
    />
  );
}

/** An attempt to practise more: the ayah and when, the tries left, and its recording. */
export function PracticeRow({ item, name }: { item: Practice; name: SurahName | undefined }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  return (
    <AttemptRow
      item={{ ...item, name: name ?? null }}
      hint={plural(locale, item.triesLeft, t.polish)}
      chip={<span className={`${CHIP} bg-secondary text-on-secondary`}>{t.practiseMore}</span>}
    />
  );
}

/** One recitation of the child. */
function AttemptRow({
  item,
  hint,
  chip,
}: {
  item: Pick<Waiting, "attemptId" | "name" | "ayah" | "recordedAt">;
  hint: string;
  chip: ReactNode;
}) {
  const child = useSelectedChild();
  const place = usePlace();
  const recordedOn = useRecordedOn();
  return (
    <li className={`${TINT} flex flex-col gap-3 p-4`}>
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="leading-6 font-bold text-ink">{place(item.name, item.ayah)}</p>
          <p className="text-sm leading-5 font-medium text-ink-muted">
            {recordedOn(item.recordedAt)}
          </p>
          <p className="text-sm leading-5 font-medium text-ink-muted">{hint}</p>
        </div>
        <span className="shrink-0">{chip}</span>
      </div>
      <RecordingClip childId={child.id} attemptId={item.attemptId} ayah={item.ayah} />
    </li>
  );
}

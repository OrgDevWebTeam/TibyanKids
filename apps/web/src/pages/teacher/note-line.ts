import { type Ayah } from "@/features/quran/quran-api";
import { fill, isolate } from "@/features/sessions/session-format";
import { surahName } from "@/features/teacher/review-format";
import { type TeacherNote } from "@/features/teacher/teacher-api";
import { type Locale } from "@/i18n/config";
import { type Dictionary } from "@/i18n/locale-data";

/** What a recording is of: "Surah Al-Ikhlas · Ayah 3", or the Arabic word or sentence read. */
export function noteLine(
  t: Dictionary["teacher"]["reviews"],
  locale: Locale,
  ayat: Ayah[],
  { surah, ayah, reading }: Pick<TeacherNote, "surah" | "ayah" | "reading">,
): string {
  if (reading) {
    const text = isolate(reading.text ?? "");
    return fill(reading.stage === "words" ? t.word : t.sentence, { text });
  }
  if (surah === null) return "";
  return fill(t.ayah, { surah: surahName(locale, ayat, surah), ayah: String(ayah) });
}

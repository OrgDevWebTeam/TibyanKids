import { type Ayah } from "@/shared/api/quran-api";
import { fill, isolate } from "@/shared/utils/session-format";
import { surahName } from "./review-format";
import { type TeacherNote } from "@/features/teacher/api/teacher-api";
import { type Locale } from "@/shared/i18n/config";
import { type Dictionary } from "@/shared/i18n/locale-data";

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

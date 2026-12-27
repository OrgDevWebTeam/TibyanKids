import type { Ayah } from "@/shared/api/quran-api";
import { fill } from "@/shared/utils/session-format";
import { type FocusArea, lastAyahOf, surahName } from "@/features/teacher/utils/review-format";
import { useI18n } from "@/shared/i18n/locale-data";
import { FlagContentCard } from "./flag-content-card";
import { LearningContextCard } from "./recitation-history";

/** What only a recitation has: the learning context, and flagging the Quran content. */
export function QuranCards({
  surah,
  ayah,
  ayat,
  level,
  focus,
  canFlag,
  onReported,
}: {
  surah: number;
  ayah: number;
  ayat: Ayah[];
  level: string | undefined;
  focus: FocusArea[];
  canFlag: boolean;
  onReported: () => void;
}) {
  const { dict, locale } = useI18n();
  const name = surahName(locale, ayat, surah);
  const last = lastAyahOf(ayat, surah);
  return (
    <>
      <LearningContextCard
        level={level}
        focus={focus}
        surahLine={
          last
            ? fill(dict.teacher.recitation.surahRange, { surah: name, last: String(last) })
            : name
        }
      />
      <FlagContentCard
        surah={surah}
        surahLabel={name}
        ayah={ayah}
        canFlag={canFlag}
        onSent={onReported}
      />
    </>
  );
}

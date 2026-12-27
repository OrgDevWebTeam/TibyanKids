import { CheckIcon } from "@/shared/components/dashboard-icons";
import type { PlacementAyah, PlacementQuestion } from "@/shared/api/placement-api";
import { formatTemplate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

const CHOICE_FOCUS =
  "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus";

// The design's font for Quran words (Quran/Verse): only Arabic letters are in it.
const VERSE_FONT = "font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif]";

const BOX =
  "mx-auto max-w-full rounded-3xl border-[1.71px] border-[rgb(255_255_255/0.16)] bg-[#120c2b] px-4 py-1.5 text-center text-[#f3f0ff] tablet:rounded-[34px] tablet:px-7 tablet:py-3 desktop:py-4";

/**
 * "Verse": an ayah, on bg/reading in a glass border, centred. Its surah and number are over it when
 * the child reads it (`named`). On tablets and desktops it is larger than the design's 28/32px, so a
 * child sees the harakat and the dagger alif well.
 */
export function Verse({ ayah, named }: { ayah: PlacementAyah; named: boolean }) {
  const { dict, locale } = useI18n();
  return (
    <div className="flex flex-col items-center gap-2">
      {named && (
        <p className="text-sm font-medium text-ink-muted">
          {formatTemplate(locale, dict.placement.ayah, { ayah: ayah.ayah }).replace(
            "{surah}",
            ayah.surahName[locale],
          )}
        </p>
      )}
      <p
        dir="rtl"
        lang="ar"
        className={`${BOX} text-2xl leading-12 tablet:text-5xl tablet:leading-[1.9] desktop:text-[60px] desktop:leading-[1.9] ${VERSE_FONT}`}
      >
        {ayah.text}
      </p>
    </div>
  );
}

/** A word, or the letters to join: the same box, larger, in the Arabic planet's letters. */
export function Letters({ text }: { text: string }) {
  return (
    <p
      dir="rtl"
      lang="ar"
      className={`${BOX} text-[34px] leading-[1.6] font-bold tablet:text-5xl tablet:leading-[1.6] desktop:text-[56px] desktop:leading-[1.6]`}
    >
      {text}
    </p>
  );
}

const isArabic = (text: string) => /[\u0620-\u064a]/.test(text);

type ChoicesProps = {
  question: PlacementQuestion;
  choice: string | undefined;
  onSelect: (id: string) => void;
};

/**
 * Learning/Letter tile (the Arabic test): a chunky tile with a darker bottom edge. Selected is the
 * violet face, border and edge with a check badge in the corner. The tile has no RTL variant, so
 * it is laid out left to right (the badge stays on the right) and the word keeps its own
 * direction. Sizes: Phone landscape, Tablet, Desktop.
 */
export function LetterTiles({ question, choice, onSelect }: ChoicesProps) {
  const { locale } = useI18n();
  // Four choices keep to one row, down to a tablet held upright (768px): the tiles follow its width.
  // Whole words are smaller than letters, and follow it too.
  const size = question.choices.some((option) => option[locale].length > 2)
    ? "min-w-[80px] text-[28px] tablet:min-w-[min(15vw,160px)] tablet:text-[min(5.8vw,60px)] desktop:min-w-[192px] desktop:text-[72px]"
    : "min-w-[93px] text-[41px] tablet:min-w-[min(18vw,179px)] tablet:text-[78px] desktop:min-w-[192px] desktop:text-[84px]";
  return (
    <div className="flex flex-wrap justify-center gap-3 tablet:gap-4 desktop:gap-5">
      {question.choices.map((option) => {
        const selected = option.id === choice;
        return (
          <label
            key={option.id}
            dir="ltr"
            className={`relative mb-[4px] flex min-h-[113px] cursor-pointer items-center justify-center rounded-[20px] px-1 text-center ${size} leading-[61px] font-extrabold text-ink tablet:mb-[8px] tablet:min-h-[218px] tablet:rounded-[39px] tablet:px-2 tablet:leading-[118px] desktop:mb-[9px] desktop:min-h-[234px] desktop:rounded-[42px] desktop:leading-[126px] ${CHOICE_FOCUS} ${
              selected
                ? "border-[2.2px] border-control-hover bg-secondary shadow-[0_4px_0_var(--tibyan-control-hover)] tablet:border-[4.2px] tablet:shadow-[0_8px_0_var(--tibyan-control-hover)] desktop:border-[4.5px] desktop:shadow-[0_9px_0_var(--tibyan-control-hover)]"
                : "border-[1.45px] border-control bg-surface shadow-[0_4px_0_var(--tibyan-secondary-edge)] tablet:border-[2.8px] tablet:shadow-[0_8px_0_var(--tibyan-secondary-edge)] desktop:border-[3px] desktop:shadow-[0_9px_0_var(--tibyan-secondary-edge)]"
            }`}
          >
            <input
              type="radio"
              name={question.code}
              value={option.id}
              checked={selected}
              onChange={() => onSelect(option.id)}
              className="sr-only"
            />
            <bdi lang={isArabic(option[locale]) ? "ar" : undefined}>{option[locale]}</bdi>
            {selected && (
              <span
                aria-hidden="true"
                className="absolute end-1 top-1 grid size-5 place-items-center rounded-full bg-primary text-on-primary tablet:end-2 tablet:top-2 tablet:size-[39px] desktop:size-[42px]"
              >
                <CheckIcon className="size-3 tablet:size-[22px] desktop:size-6" />
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}

/**
 * The word choices of "Placement · Quran" (Learning/Word tile): the letter tile's look, a face with
 * a 6px darker edge under it, side by side and centred, each up to 130 (phone), 220 (tablet) or
 * 280px (desktop) wide. Selected is the violet face, border and edge with a check badge 8px from
 * the top end corner. Its 3px border is the 2px one and a 1px inset ring, so selecting never
 * changes a tile's width. Amiri Quran is the design's font for these Arabic words; a number keeps
 * the interface's. The design's words are short; a longer one wraps inside its tile, so the line height is tighter than the design's 41/54/68px, which
 * is for one line: the tile keeps the design's height from its min-height. Sizes: Phone
 * landscape, Tablet, Desktop.
 */
export function WordChoices({ question, choice, onSelect }: ChoicesProps) {
  const { locale } = useI18n();
  return (
    <div className="flex justify-center gap-2.5 tablet:gap-4 desktop:gap-5">
      {question.choices.map((option) => {
        const selected = option.id === choice;
        return (
          <label
            key={option.id}
            className={`relative mb-[6px] flex min-h-[91px] max-w-[130px] min-w-0 flex-1 cursor-pointer items-center justify-center rounded-[28px] border-2 px-4 py-2 text-center text-2xl font-normal text-ink tablet:min-h-[122px] tablet:max-w-[220px] tablet:px-6 tablet:py-3 tablet:text-[32px] desktop:min-h-[156px] desktop:max-w-[280px] desktop:py-4 desktop:text-[40px] ${locale === "ar" ? "desktop:px-8" : "desktop:px-2"} ${isArabic(option[locale]) ? VERSE_FONT : ""} ${CHOICE_FOCUS} ${
              selected
                ? "border-control-hover bg-secondary shadow-[inset_0_0_0_1px_var(--tibyan-control-hover),0_6px_0_var(--tibyan-control-hover)]"
                : "border-control bg-surface shadow-[0_6px_0_var(--tibyan-secondary-edge)]"
            }`}
          >
            <input
              type="radio"
              name={question.code}
              value={option.id}
              checked={selected}
              onChange={() => onSelect(option.id)}
              className="sr-only"
            />
            <bdi
              lang={isArabic(option[locale]) ? "ar" : undefined}
              className="min-w-0 leading-[1.2] break-words"
            >
              {option[locale]}
            </bdi>
            {selected && (
              <span
                aria-hidden="true"
                className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-primary text-on-primary tablet:size-6 desktop:size-7"
              >
                <CheckIcon className="size-[11.43px] tablet:size-[13.71px] desktop:size-4" />
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}

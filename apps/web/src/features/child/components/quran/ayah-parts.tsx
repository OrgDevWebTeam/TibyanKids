import type { AiFinding } from "@tibyan/contracts/ai";
import type { ReactNode } from "react";
import { ayahWords } from "@/features/child/utils/session-state";
import { useI18n } from "@/shared/i18n/locale-data";

export type Playback = "idle" | "loading" | "playing" | "paused";

type AyahTextProps = {
  text: string;
  practise: AiFinding[];
  /** The word being said in the recitation (from 0), or -1 while it does not play. */
  lit: number;
  /** Plays a word to practise; without it the word is only marked. */
  onPractise?: (index: number) => void;
};

/** The ayah, word by word, with the words to practise. */
export function AyahText({ text, practise, lit, onPractise }: AyahTextProps) {
  const { dict } = useI18n();
  const words = ayahWords(text, practise);
  return (
    // The text the API serves (docs/data), never typed here. Amiri Quran is the design's font;
    // it is not in the app, so the browser's Arabic font shows until it is added.
    <p lang="ar" dir="rtl" className={lit >= 0 ? "qp-ayah is-playing" : "qp-ayah"}>
      {words.map(({ word, practise: mark }, index) => (
        <span key={index}>
          {index > 0 ? " " : null}
          {mark && onPractise ? (
            <button
              type="button"
              className={["qp-practise", index === lit ? "is-lit" : ""].filter(Boolean).join(" ")}
              aria-label={dict.quran.hearWord.replace("{word}", word)}
              onClick={() => onPractise(index)}
            >
              {word}
            </button>
          ) : mark ? (
            <mark className="qp-practise">{word}</mark>
          ) : (
            <span className={index === lit ? "qp-word is-lit" : "qp-word"}>{word}</span>
          )}
        </span>
      ))}
    </p>
  );
}

/** 6: three stars over the Ayah card, and the XP when the ayah gave some (the first time only). */
export function AyahStars({ xp }: { xp: number }) {
  const { dict } = useI18n();
  return (
    <p className="qp-stars">
      {[0, 1, 2].map((star) => (
        <svg key={star} aria-hidden="true" viewBox="0 0 36 36" className="qp-star">
          <path d="M18 1c1.2 0 2 .9 2.300 2.300 1.500 7.700 3.700 10.600 12.400 12.400C34.100 16 35 16.800 35 18s-.9 2-2.300 2.300c-8.700 1.800-10.900 4.700-12.400 12.400C20 34.100 19.200 35 18 35s-2-.9-2.300-2.300C14.200 25 12 22.100 3.300 20.300 1.900 20 1 19.200 1 18s.9-2 2.300-2.300C12 13.900 14.200 11 15.700 3.300 16 1.900 16.800 1 18 1z" />
        </svg>
      ))}
      {xp > 0 && <span dir="ltr">{dict.quran.ayahXp.replace("{xp}", String(xp))}</span>}
    </p>
  );
}

type AyahControlProps = {
  caption: string;
  icon: ReactNode;
  /** Playing, or recording: the button sits flat in violet/700. */
  active: boolean;
  pressed?: boolean;
  disabled: boolean;
  onClick: () => void;
};

/** CW/Ayah control: a round violet button with its grey caption under it, in the console. */
export function AyahControl({
  caption,
  icon,
  active,
  pressed,
  disabled,
  onClick,
}: AyahControlProps) {
  return (
    <button
      type="button"
      className={active ? "qp-control is-active" : "qp-control"}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      <span aria-hidden="true" className="qp-control-button">
        {icon}
      </span>
      <span className="qp-control-caption">{caption}</span>
    </button>
  );
}

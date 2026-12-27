import { useCallback, useEffect, useRef, useState } from "react";
import { type Locale } from "@/shared/i18n/config";
import { apiUrl } from "@/shared/api/client";
import LINES from "./pet-lines.json";
import { type AyahEnd, type SessionScreen } from "./session-state";

// The pet's voice on the Quran planet (stage 3 of the voiced loop). Each line of pet-lines.json is
// said in English, or in Arabic to a boy or to a girl, and its bubble shows the same words without
// the vowel marks. The clips (<version>-<key>.mp3, made by services/ai/scripts/make_pet_voice.py)
// are not in the repository (the public repo keeps no audio), so a clip that is missing is skipped:
// the bubble alone says it. The pet is quiet while the recitation plays and while the child records.
// "welcome-name" is the one clip made for each child, with their name (the API's name clip).

export type VoiceVersion = "en" | "ar-m" | "ar-f";
type Line = { key: string; en: string; ar_m: string; ar_f: string };

const BY_KEY = new Map<string, Line>(LINES.lines.map((line) => [line.key, line]));

const CLIPS = import.meta.glob<string>("../../../assets/quran-voice/*.mp3", {
  eager: true,
  query: "?url",
  import: "default",
});

/** The Arabic planet's words and sentences, said from one clip for everyone (word-W-BAYT). */
const SHARED_CLIP = /^(word-W|sentence-S)-[A-Z]+$/;

/**
 * A line's clip: the version's (also the Quran planet's "word-2", the second word to practise), or
 * the one clip of an Arabic word or sentence for everyone.
 */
export const clipName = (version: VoiceVersion, key: string) =>
  SHARED_CLIP.test(key) ? key : `${version}-${key}`;

/** Which version the child hears: English, or Arabic for a boy or a girl (a boy's without one). */
export function voiceVersion(locale: Locale, gender: "male" | "female" | undefined): VoiceVersion {
  if (locale === "en") return "en";
  return gender === "female" ? "ar-f" : "ar-m";
}

/** The words of a line in this version, without the vowel marks the voice model needs. */
export function lineText(version: VoiceVersion, key: string, name = ""): string {
  const line = BY_KEY.get(key);
  if (!line) return "";
  const text = version === "en" ? line.en : version === "ar-f" ? line.ar_f : line.ar_m;
  return text.replace(/[\u064B-\u0652\u0670]/g, "").replace("{name}", name);
}

/** The welcome: with the child's name first when their clip came. */
export function welcomeLines(surah: number, hasNameClip: boolean): string[] {
  return hasNameClip ? ["welcome-name", `welcome-${surah}`] : [`welcome-${surah}`];
}

/** A bubble's title and body: the first sentence, and the rest. */
export function bubbleParts(text: string): { title: string; body?: string } {
  const end = text.search(/[.!?؟…»”](\s|$)/);
  if (end < 0 || end + 1 >= text.length) return { title: text };
  return { title: text.slice(0, end + 1), body: text.slice(end + 2) };
}

/** What the screen's lines depend on, besides the screen. */
export type LineContext = {
  /** The last recording could not be sent. */
  failed: boolean;
  /** The recitation could not play by itself: the child taps Listen. */
  tapToListen?: boolean;
  /** "incorrect": the words to practise, by index from 0; "read-again": the words suspected. */
  words?: number[];
  /** "incorrect" and "record-again": the child's next try of the ayah is the last. */
  lastTry?: boolean;
  /** "incorrect": a word missed its qalqala (the advanced level, policy v2). */
  qalqala?: boolean;
  /** "incorrect": a word's haraka was not read right (policy v4). */
  haraka?: boolean;
  /** "incorrect": a word missed its ghunna (the advanced level, 2026-12-20). */
  ghunna?: boolean;
  /** "correct": a madd was held too short, a hint only (the advanced level, 2026-12-20). */
  madd?: boolean;
  /** "moved-on": how the ayah's last try ended. */
  endedAs?: AyahEnd;
  /** "not-sure" and "moved-on": the family's plan has no teacher review, so none is promised. */
  noTeacher?: boolean;
};

/** The pet's last word on an ayah the child moves on from: wrong, unsure, or not heard. */
const MOVED_ON: Record<AyahEnd, string> = {
  error: "moved-on-wrong",
  uncertain: "moved-on-unsure",
  unclear: "moved-on",
};

/** The line, or the one that promises no teacher on a plan without teacher review. */
const lastWord = (key: string, { noTeacher }: LineContext) =>
  noTeacher ? `no-teacher-${key}` : key;

/** The code of a missing qalqala: the pet adds its reminder (FEEDBACK_QALQALA_REMINDER). */
export const QALQALA = "ERR_TAJ_QALQALA_OMIT";
/** The code of a missing ghunna: the pet adds its reminder (FEEDBACK_GHUNNA_REMINDER). */
export const GHUNNA = "ERR_TAJ_GHONNA_OMIT";

/** The tajweed and haraka reminders the pet adds on "incorrect". */
export type Reminders = { qalqala?: boolean; haraka?: boolean; ghunna?: boolean };

/** The line naming a word to practise (by index from 0): "The second word needs practice." */
export const wordLine = (index: number) => `word-${index + 1}`;

/**
 * After the words to practise: the qalqala, ghunna and haraka reminders, try again, and before the
 * last try, that it is the last.
 */
export function tryAgainLines(
  lastTry: boolean,
  { qalqala, haraka, ghunna }: Reminders = {},
): string[] {
  const reminder = [
    ...(qalqala ? ["qalqala-reminder"] : []),
    ...(ghunna ? ["ghunna-reminder"] : []),
    ...(haraka ? ["haraka-reminder"] : []),
  ];
  return [...reminder, ...(lastTry ? ["one-more-try", "incorrect-after"] : ["incorrect-after"])];
}

/**
 * What the pet says when a screen opens. On "listen-first" the recitation then plays by itself,
 * unless the browser blocked that: then the pet asks the child to tap Listen. On "incorrect" it
 * names each word to practise; the page plays each word after its line.
 */
export function linesFor(screen: SessionScreen, context: LineContext): string[] {
  switch (screen) {
    case "notice":
      return ["notice-intro", "notice-text", "notice-done"];
    case "listen-first":
      return [context.tapToListen ? "listen-first" : "listen-auto"];
    case "ayah":
      return [context.failed ? "send-failed" : "your-turn"];
    case "incorrect":
      return [
        "almost-there",
        ...(context.words ?? []).map(wordLine),
        ...tryAgainLines(context.lastTry ?? false, context),
      ];
    case "read-again": {
      // "I'm not sure about the coloured word(s)", then each one by its place, as on "incorrect"
      const words = context.words ?? [];
      const named =
        words.length === 0 ? [] : [words.length > 1 ? "read-again-words" : "read-again-word"];
      return [
        ...named,
        ...words.map(wordLine),
        screen,
        ...(context.lastTry ? ["one-more-try"] : []),
      ];
    }
    case "record-again":
      return context.lastTry ? [screen, "one-more-try"] : [screen];
    case "moved-on":
      return [lastWord(MOVED_ON[context.endedAs ?? "unclear"], context)];
    case "not-sure":
      return [lastWord(screen, context)];
    case "correct":
      return context.madd ? [screen, "madd-hint"] : [screen];
    case "ended":
      return ["finished"];
    case "recording":
      return [];
    default:
      return [screen];
  }
}

/**
 * Says lines one after the other. `then` runs once they are said, also when the voice is muted or a
 * clip is missing or blocked, so whatever follows (the word to practise) never waits on the voice.
 * `speaking` is true from say() until its lines are said or hush() cuts them.
 */
export function usePetVoice(
  version: VoiceVersion,
  muted: boolean,
  /** Clips of this child only, by key: the name clip. Read when a line starts, like `muted`. */
  own: Record<string, Blob> = {},
  /** Clips the API serves, by key: the content admin's own Arabic words and sentences. */
  served: Record<string, string> = {},
) {
  const playing = useRef<HTMLAudioElement | null>(null);
  const ownClips = useRef(own);
  ownClips.current = own;
  const servedClips = useRef(served);
  servedClips.current = served;
  /** The address made for an own clip while it plays, given back when it ends. */
  const ownUrl = useRef<string | null>(null);
  // Read when a line starts, so muting does not make a new say() (and say the screen again).
  const quiet = useRef(muted);
  quiet.current = muted;
  // Each new say() or hush() moves this on, so the lines of an older one stop following.
  const turn = useRef(0);
  const [speaking, setSpeaking] = useState(false);

  const hush = useCallback(() => {
    turn.current += 1;
    setSpeaking(false);
    playing.current?.pause();
    playing.current = null;
    if (ownUrl.current) URL.revokeObjectURL(ownUrl.current);
    ownUrl.current = null;
  }, []);

  const say = useCallback(
    (keys: string[], then?: () => void) => {
      hush();
      setSpeaking(true);
      const mine = turn.current;
      const sayFrom = (index: number) => {
        if (mine !== turn.current) return;
        const key = keys[index];
        if (key === undefined) {
          setSpeaking(false);
          then?.();
          return;
        }
        const blob = ownClips.current[key];
        if (blob && !quiet.current) ownUrl.current = URL.createObjectURL(blob);
        const fromApi = servedClips.current[key];
        const clip = quiet.current
          ? undefined
          : blob
            ? ownUrl.current
            : fromApi
              ? apiUrl(fromApi)
              : CLIPS[`../../../assets/quran-voice/${clipName(version, key)}.mp3`];
        if (!clip) {
          sayFrom(index + 1);
          return;
        }
        const next = () => {
          // Cut by a newer say() or hush(): the own clip's address is the newer one's by now.
          if (mine !== turn.current) return;
          if (blob && ownUrl.current) URL.revokeObjectURL(ownUrl.current);
          if (blob) ownUrl.current = null;
          sayFrom(index + 1);
        };
        const audio = new Audio(clip);
        playing.current = audio;
        audio.onended = next;
        audio.onerror = next;
        // Blocked (no tap on this page yet): the bubble carries the line.
        audio.play().catch(next);
      };
      sayFrom(0);
    },
    [version, hush],
  );

  // Leaving the planet stops the voice.
  useEffect(() => hush, [hush]);

  return { say, hush, speaking };
}

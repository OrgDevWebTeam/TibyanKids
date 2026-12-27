import { type Locale } from "@/shared/i18n/config";

/** Which greeting the character says: after logging in, or after signing up. */
export type GreetingKind = "login" | "signup";

// The designer's recordings ("As-salamu alaykum, welcome..."), one per language and moment, named
// greeting-<locale>-<kind>.mp3. They are not in the repository (the public repo keeps no audio), so
// each one is used only if it is in the folder: without it the speech bubble alone greets, and the
// build still works. The mute button stays, ready for when the voice is published.
const RECORDINGS = import.meta.glob<string>("../../../assets/auth/greeting-*.mp3", {
  eager: true,
  query: "?url",
  import: "default",
});

function recording(locale: Locale, kind: GreetingKind): string | undefined {
  return RECORDINGS[`../../../assets/auth/greeting-${locale}-${kind}.mp3`];
}

/** A sound that does not start, or does not end, this long after it should have is given up. */
const STUCK_MS = 3000;

let playing: { audio: HTMLAudioElement; finish: (heard: boolean) => void } | undefined;

/** Stops the greeting if one is playing. */
export function stopGreeting() {
  playing?.audio.pause();
  playing?.finish(false);
}

/**
 * Plays the character's greeting. True once it was heard to its end; false if it was stopped, the
 * recording is missing, or the browser blocks or cannot play the sound: then the speech bubble alone
 * carries the greeting.
 */
export function playGreeting(locale: Locale, kind: GreetingKind): Promise<boolean> {
  stopGreeting();
  const url = recording(locale, kind);
  if (!url) return Promise.resolve(false);
  return new Promise((resolve) => {
    const audio = new Audio(url);
    const giveUp = () => {
      audio.pause();
      finish(false);
    };
    let stuck = window.setTimeout(giveUp, STUCK_MS);
    const finish = (heard: boolean) => {
      window.clearTimeout(stuck);
      if (playing?.audio === audio) playing = undefined;
      resolve(heard);
    };
    playing = { audio, finish };
    audio.addEventListener("playing", () => {
      window.clearTimeout(stuck);
      const left = Number.isFinite(audio.duration) ? audio.duration - audio.currentTime : 0;
      stuck = window.setTimeout(giveUp, left * 1000 + STUCK_MS);
    });
    audio.addEventListener("ended", () => finish(true));
    audio.addEventListener("error", () => finish(false));
    audio.play().catch(() => finish(false));
  });
}

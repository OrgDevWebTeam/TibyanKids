// The microphone check before the placement test's first reading: is there real sound, not only a
// microphone the browser lets the page open? The page measures the level of short frames and asks
// these functions. The numbers are the AI service's quality gate's (services/ai/app/audio.py), so a
// check that passes means a reading could pass too. Nothing is recorded or sent.

/** Sound below this is not speech (MIN_SPEECH_DBFS). */
export const SPEECH_DBFS = -50;
/** Speech is this much louder than the sound around it (MIN_SNR_DB). */
export const ABOVE_AROUND_DB = 10;
/** This much speech in all is enough (MIN_SPEECH_SECONDS). */
export const SPEECH_SECONDS = 0.3;
/** The length of one measured frame. */
export const FRAME_SECONDS = 0.05;
/** The check listens this long at most. */
export const CHECK_SECONDS = 4;
/** No sound at all: what a microphone gives while it starts, before any sound comes through. */
const NOTHING_DBFS = -100;
/** The sound around is known only after this much sound: speech is not judged before. */
const AROUND_SECONDS = 1;

/** What the check heard: speech, nothing, or only the noise around. */
export type MicVerdict = "heard" | "silent" | "noisy";

/** The level of one frame of samples (-1 to 1), in dB below full scale; -120 for silence. */
export function frameDbfs(samples: ArrayLike<number>): number {
  if (!samples.length) return -120;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i]! * samples[i]!;
  const rms = Math.sqrt(sum / samples.length);
  return rms > 0 ? Math.max(20 * Math.log10(rms), -120) : -120;
}

/**
 * The frames after the first sound. The frames before it are only the microphone starting, and the
 * first one with sound is only partly full: kept, they would make steady noise look like speech.
 */
function afterFirstSound(levels: readonly number[]): readonly number[] {
  const first = levels.findIndex((level) => level > NOTHING_DBFS);
  return first === -1 ? [] : levels.slice(first + 1);
}

/** The sound around: the quietest tenth of the frames. */
function around(levels: readonly number[]): number {
  const sorted = [...levels].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.1)]!;
}

/** Speech was heard in these frame levels: loud enough, above the sound around, long enough. */
export function heardSpeech(all: readonly number[], frameSeconds = FRAME_SECONDS): boolean {
  const levels = afterFirstSound(all);
  if (levels.length * frameSeconds < AROUND_SECONDS) return false;
  const floor = around(levels);
  const speech = levels.filter((level) => level >= SPEECH_DBFS && level >= floor + ABOVE_AROUND_DB);
  return speech.length * frameSeconds >= SPEECH_SECONDS;
}

/**
 * What the whole check says. Without speech, sound around as loud as speech is noise ("too much
 * noise"); anything quieter is "no sound".
 */
export function judgeLevels(levels: readonly number[], frameSeconds = FRAME_SECONDS): MicVerdict {
  if (heardSpeech(levels, frameSeconds)) return "heard";
  const heard = afterFirstSound(levels);
  return heard.length && around(heard) >= SPEECH_DBFS ? "noisy" : "silent";
}

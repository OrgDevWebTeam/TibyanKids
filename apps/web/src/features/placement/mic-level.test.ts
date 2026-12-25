import { describe, expect, it } from "vitest";
import { frameDbfs, heardSpeech, judgeLevels } from "./mic-level";

// Frames of 50 ms: `quiet` frames of the sound around, then `loud` frames of speech
const frames = (quiet: number, around: number, loud: number, speech: number) => [
  ...Array.from({ length: quiet }, () => around),
  ...Array.from({ length: loud }, () => speech),
];

describe("frameDbfs", () => {
  it("measures full scale as 0 dB and silence as -120", () => {
    expect(frameDbfs([1, -1, 1, -1])).toBeCloseTo(0);
    expect(frameDbfs([0.1, -0.1])).toBeCloseTo(-20);
    expect(frameDbfs([0, 0, 0])).toBe(-120);
    expect(frameDbfs([])).toBe(-120);
  });
});

describe("the microphone check", () => {
  it("hears 0.3 s of speech above a quiet room", () => {
    expect(judgeLevels(frames(30, -70, 6, -30))).toBe("heard");
    // Speech in short bursts counts in all, as the AI service counts it
    const bursts = Array.from({ length: 12 }, (_, i) => (i % 2 ? -30 : -70));
    expect(judgeLevels([...frames(10, -70, 0, 0), ...bursts])).toBe("heard");
  });

  it("needs speech for 0.3 s in all", () => {
    expect(heardSpeech(frames(30, -70, 5, -30))).toBe(false);
    expect(judgeLevels(frames(30, -70, 5, -30))).toBe("silent");
  });

  it("needs speech louder than -50 dBFS, even in a very quiet room", () => {
    expect(judgeLevels(frames(30, -90, 20, -55))).toBe("silent");
  });

  it("needs speech 10 dB above the sound around, the AI service's margin", () => {
    expect(judgeLevels(frames(30, -45, 20, -36))).toBe("noisy");
    expect(judgeLevels(frames(30, -45, 20, -35))).toBe("heard");
  });

  it("tells no sound apart from too much noise", () => {
    // A microphone the browser opened, but that gives nothing
    expect(judgeLevels(frames(80, -120, 0, 0))).toBe("silent");
    // A quiet room where nobody spoke
    expect(judgeLevels(frames(80, -65, 0, 0))).toBe("silent");
    // Loud sound around all the time: a fan, a television
    expect(judgeLevels(frames(80, -30, 0, 0))).toBe("noisy");
    expect(judgeLevels([])).toBe("silent");
  });

  it("does not take the microphone starting up for a quiet room", () => {
    // Nothing at all while it starts, then steady noise: noise, not speech
    expect(heardSpeech(frames(4, -120, 76, -28))).toBe(false);
    expect(judgeLevels(frames(4, -120, 76, -28))).toBe("noisy");
    // ...also when the first frame with sound is only partly full
    expect(judgeLevels([...frames(4, -120, 1, -45), ...frames(0, 0, 76, -25)])).toBe("noisy");
    // ...and speech after the start is still heard
    expect(judgeLevels([...frames(4, -120, 20, -70), ...frames(0, 0, 6, -30)])).toBe("heard");
  });

  it("knows the sound around before it says speech was heard", () => {
    // Loud from the start: not judged before a second of sound
    expect(heardSpeech(frames(0, 0, 19, -30))).toBe(false);
    expect(heardSpeech([...frames(0, 0, 1, -70), ...frames(10, -70, 10, -30)])).toBe(true);
  });
});

/** "0:42", or "--:--" while the length is not known. */
export function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "--:--";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** The loudest sample of each of `bars` equal parts, from 0 to 1. Pure, so it is easy to test. */
export function peaksOf(samples: Float32Array, bars: number): number[] {
  const size = Math.max(1, Math.floor(samples.length / bars));
  const peaks = Array.from({ length: bars }, (_, bar) => {
    let peak = 0;
    for (let i = bar * size; i < Math.min(samples.length, (bar + 1) * size); i += 1) {
      peak = Math.max(peak, Math.abs(samples[i] ?? 0));
    }
    return peak;
  });
  const top = Math.max(...peaks, 0.0001);
  return peaks.map((peak) => peak / top);
}

/**
 * The waveform and the length of a recording, or null when Web Audio cannot decode it (the browser
 * may still play it). What a browser records does not say its own length, so it is read here.
 */
export async function readWaveform(
  blob: Blob,
  bars: number,
): Promise<{ peaks: number[]; seconds: number } | null> {
  try {
    const context = new OfflineAudioContext(1, 1, 44100);
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    return { peaks: peaksOf(decoded.getChannelData(0), bars), seconds: decoded.duration };
  } catch {
    return null;
  }
}

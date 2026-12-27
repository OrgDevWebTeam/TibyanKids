// HTTP client for the internal AI service (services/ai). Owner: Qussai.
// Contract: docs/contracts/ai-result.md. The result is checked with the one shared zod schema
// (packages/contracts, aiResultSchema).
//
// Only the attempt id, surah, ayah, level (or the expected word or sentence) and the audio are sent: no child
// id, family id or name crosses this boundary. For an ayah of a surah the content admin uploaded, the
// word timings of its recitation go too: the AI service has the bundled ayat's only.
//
// Every call ends in one of three outcomes, so the caller never has to handle an exception:
//   { kind: "result", result }              the AI service answered with a valid result
//   { kind: "fallback", result, failure }   it was down, slow or wrong: an "uncertain" result to
//                                           save, so the session goes on and the teacher sees it
//   { kind: "record_again", code }          the audio cannot be read: not an attempt (VAL-014)
import { aiFallbackResult, aiResultSchema } from "@tibyan/contracts";
import { z } from "zod";
import { findAyah, isBundled } from "../../features/quran/services/referenceAyat.js";

// The AI service's codes for audio it cannot read (docs/contracts/ai-result.md, "Errors")
export const AUDIO_ERROR_CODES = ["EMPTY_AUDIO", "DECODE_FAILED", "DECODE_TIMEOUT"];

// A reciter's file is checked with both models on its whole length: longer than a child's try
const REFERENCE_TIMEOUT_MS = 120 * 1000;

const referenceCheckSchema = z.object({
  problem: z.enum(["TOO_LONG", "WORDS_DIFFER", "NOT_UNDERSTOOD", "ALIGN_FAILED"]).nullable(),
  durationMs: z.number().int().min(0),
  words: z.array(
    z.object({
      position: z.number().int().min(1),
      startMs: z.number().int().min(0),
      endMs: z.number().int().min(0),
    }),
  ),
  wordsDiffer: z.array(z.number().int().min(1)).default([]),
});

/**
 * baseUrl: AI_SERVICE_URL. timeoutMs: AI_TIMEOUT_MS. fetchFn replaces fetch in tests.
 */
export function createAiClient({ baseUrl, timeoutMs, fetchFn = fetch }) {
  const recitationUrl = new URL("/v1/recitation/analyze", baseUrl).toString();
  const wordUrl = new URL("/v1/arabic/word", baseUrl).toString();
  const sentenceUrl = new URL("/v1/arabic/sentence", baseUrl).toString();
  const referenceUrl = new URL("/v1/reference/check", baseUrl).toString();

  // Sends one form and turns every answer into one of the three outcomes
  async function send(url, attemptId, fields, audio) {
    const started = Date.now();
    const fallback = (failure) => ({
      kind: "fallback",
      result: aiFallbackResult(attemptId, Date.now() - started),
      failure,
    });

    const form = new FormData();
    form.set("attemptId", attemptId);
    for (const [name, value] of Object.entries(fields)) form.set(name, String(value));
    form.set("audio", new Blob([audio.buffer], { type: audio.mimeType }), "recording");

    let response;
    try {
      response = await fetchFn(url, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
      return fallback(timedOut ? "timeout" : "unreachable");
    }

    let body;
    try {
      body = await response.json();
    } catch {
      return fallback("invalid_result");
    }

    if (!response.ok) {
      const code = body?.error?.code;
      // The child records again; the models never saw this audio
      if (response.status === 400 && AUDIO_ERROR_CODES.includes(code)) {
        return { kind: "record_again", code };
      }
      // Any other error (a model crash, or a request the API should never have sent)
      return fallback(response.status >= 500 ? "ai_error" : "bad_request");
    }

    const parsed = aiResultSchema.safeParse(body);
    // A result for another attempt is as bad as a malformed one
    if (!parsed.success || parsed.data.attemptId !== attemptId) {
      return fallback("invalid_result");
    }
    return { kind: "result", result: parsed.data };
  }

  /** One recited ayah (FR-QUR-003), with its word timings when it is an uploaded one. */
  function analyzeRecitation({ attemptId, surah, ayah, level, audio }) {
    const fields = { surah, ayah, level };
    const found = !isBundled(surah) && findAyah(surah, ayah);
    if (found) {
      fields.wordTimings = JSON.stringify(
        found.words.map(({ position, startMs, endMs }) => ({ position, startMs, endMs })),
      );
    }
    return send(recitationUrl, attemptId, fields, audio);
  }

  /**
   * One read word of the Arabic words stage (FR-ARB-002). Same outcomes and the same result
   * format; the decision is "accepted" or "uncertain", never "error" (ADR-0010 §4).
   */
  const checkWord = ({ attemptId, expectedWord, audio }) =>
    send(wordUrl, attemptId, { expectedWord }, audio);

  /**
   * One read sentence of the Arabic planet's sentences level: the same outcomes and result format,
   * "accepted" only when every word was read with its letters, else "uncertain".
   */
  const checkSentence = ({ attemptId, expectedSentence, audio }) =>
    send(sentenceUrl, attemptId, { expectedSentence }, audio);

  /**
   * A reciter's recording of one ayah, uploaded by the content admin: `{ kind: "result", check }`
   * (docs/contracts/reference-recitations.md), or `{ kind: "failed", reason }` when the AI service
   * is down, slow, or answers something else. Nothing is saved on a failure.
   */
  async function checkReference({ surah, ayah, audio }) {
    const form = new FormData();
    form.set("surah", String(surah));
    form.set("ayah", String(ayah));
    form.set("audio", new Blob([audio.buffer], { type: audio.mimeType }), "recitation.mp3");
    try {
      const response = await fetchFn(referenceUrl, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(REFERENCE_TIMEOUT_MS),
      });
      const body = await response.json();
      const code = body?.error?.code;
      if (response.status === 400 && AUDIO_ERROR_CODES.includes(code)) {
        return { kind: "result", check: { problem: "UNREADABLE", durationMs: 0, words: [] } };
      }
      const parsed = referenceCheckSchema.safeParse(body);
      if (!response.ok || !parsed.success) return { kind: "failed", reason: "invalid_result" };
      return { kind: "result", check: parsed.data };
    } catch (error) {
      const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
      return { kind: "failed", reason: timedOut ? "timeout" : "unreachable" };
    }
  }

  return { analyzeRecitation, checkWord, checkSentence, checkReference };
}

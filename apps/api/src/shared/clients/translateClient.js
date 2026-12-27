// HTTP client for the internal translation service (services/translate). It sends what a content admin
// wrote for children and gets it back in the other language. Only content crosses this boundary:
// never a name, an id or anything about a family.
import { z } from "zod";

const answer = z.object({ texts: z.array(z.string()) });

/**
 * baseUrl: TRANSLATE_SERVICE_URL. timeoutMs: TRANSLATE_TIMEOUT_MS. fetchFn replaces fetch in tests.
 */
export function createTranslateClient({ baseUrl, timeoutMs, fetchFn = fetch }) {
  const url = new URL("/v1/translate", baseUrl).toString();

  return {
    /** The texts in the other language, in order, or null when the service is down, slow or wrong. */
    async translate({ from, to, texts }) {
      try {
        const response = await fetchFn(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ source: from, target: to, texts }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          console.error(`Translation service answered ${response.status}`);
          return null;
        }
        const parsed = answer.safeParse(await response.json());
        const whole =
          parsed.success &&
          parsed.data.texts.length === texts.length &&
          parsed.data.texts.every((text) => text.trim() !== "");
        if (!whole) {
          console.error("Translation service gave an unexpected answer");
          return null;
        }
        return parsed.data.texts;
      } catch (error) {
        console.error(`Translation service failed: ${error.name}`);
        return null;
      }
    },
  };
}

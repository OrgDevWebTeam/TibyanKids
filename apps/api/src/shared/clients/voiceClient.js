// The voice service. Only the name crosses this boundary: no child id or family id.

/** Asks the voice service; tests give their own fetch. */
export function createVoiceClient({ baseUrl, timeoutMs, fetchFn = fetch }) {
  const welcomeUrl = new URL("/v1/welcome", baseUrl).toString();
  const takeUrl = new URL("/v1/take", baseUrl).toString();

  return {
    /** One take (WAV) of an Arabic text with this seed (1–40), or null when the service failed. */
    async take(text, seed) {
      const form = new FormData();
      form.set("text", text);
      form.set("seed", String(seed));
      try {
        const response = await fetchFn(takeUrl, {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok || response.headers.get("content-type") !== "audio/wav") {
          console.error(`Voice service answered ${response.status}`);
          return null;
        }
        return Buffer.from(await response.arrayBuffer());
      } catch (error) {
        console.error(`Voice service failed: ${error.name}`);
        return null;
      }
    },

    /** The welcome clip (WAV) for this name, or null when the service is down, slow or wrong. */
    async welcome(name, language) {
      const form = new FormData();
      form.set("name", name);
      form.set("language", language);

      try {
        const response = await fetchFn(welcomeUrl, {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok || response.headers.get("content-type") !== "audio/wav") {
          // The status only: the answer could repeat the name
          console.error(`Voice service answered ${response.status}`);
          return null;
        }
        return Buffer.from(await response.arrayBuffer());
      } catch (error) {
        console.error(`Voice service failed: ${error.name}`);
        return null;
      }
    },
  };
}

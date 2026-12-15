// HTTP client for the internal voice service (services/voice). Owner: Qussai.
// It sends a child's name and a language, and gets back the pet's welcome with that name as a WAV
// clip. Only the name crosses this boundary: no child id or family id.

/**
 * baseUrl: VOICE_SERVICE_URL. timeoutMs: VOICE_TIMEOUT_MS. fetchFn replaces fetch in tests.
 */
export function createVoiceClient({ baseUrl, timeoutMs, fetchFn = fetch }) {
  const welcomeUrl = new URL("/v1/welcome", baseUrl).toString();

  return {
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

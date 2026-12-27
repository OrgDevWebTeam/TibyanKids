// The voice service client (src/shared/clients/voiceClient.js) with a fake fetch. Owner: Qussai.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createVoiceClient } from "../../src/shared/clients/voiceClient.js";

// A fake fetch that answers with this status, type and body, and remembers what it was sent
function answering(status, type, body) {
  const calls = [];
  const fetchFn = async (url, options) => {
    calls.push({ url, options });
    return new Response(body, { status, headers: { "content-type": type } });
  };
  return { fetchFn, calls };
}

const client = (fetchFn) =>
  createVoiceClient({ baseUrl: "http://voice:8100", timeoutMs: 1000, fetchFn });

describe("voice client", () => {
  it("sends the name and the language, and gives back the clip", async () => {
    const { fetchFn, calls } = answering(200, "audio/wav", "RIFF");
    const audio = await client(fetchFn).welcome("ليلى", "ar");

    assert.equal(audio.toString(), "RIFF");
    assert.equal(calls[0].url, "http://voice:8100/v1/welcome");
    assert.equal(calls[0].options.body.get("name"), "ليلى");
    assert.equal(calls[0].options.body.get("language"), "ar");
  });

  it("gives null when the service fails, answers something else, or is down", async () => {
    assert.equal(
      await client(answering(500, "application/json", "{}").fetchFn).welcome("A", "en"),
      null,
    );
    assert.equal(await client(answering(200, "text/html", "<p>").fetchFn).welcome("A", "en"), null);
    const down = async () => {
      throw new TypeError("fetch failed");
    };
    assert.equal(await client(down).welcome("A", "en"), null);
  });
});

describe("voice client takes", () => {
  it("sends the text and the seed, and gives back the take", async () => {
    const { fetchFn, calls } = answering(200, "audio/wav", "RIFF take");
    const audio = await client(fetchFn).take("سَمَك", 3);
    assert.equal(audio.toString(), "RIFF take");
    assert.equal(calls[0].url, "http://voice:8100/v1/take");
    assert.equal(calls[0].options.body.get("text"), "سَمَك");
    assert.equal(calls[0].options.body.get("seed"), "3");
  });

  it("gives null when the service fails", async () => {
    assert.equal(
      await client(answering(400, "application/json", "{}").fetchFn).take("سمك", 1),
      null,
    );
  });
});

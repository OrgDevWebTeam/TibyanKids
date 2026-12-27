// Which names the voice service can say (src/shared/clients/nameLetters.js)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canSay } from "../../src/shared/clients/nameLetters.js";

describe("which names a voice can say", () => {
  it("Arabic letters for Arabic, Latin letters for English", () => {
    assert.ok(canSay("عبد الرحمن", "ar"));
    assert.ok(canSay("أَحْمَد", "ar"));
    assert.ok(!canSay("Layla", "ar"));
    assert.ok(canSay("Mary-Ann O'Neil", "en"));
    assert.ok(!canSay("ليلى", "en"));
    assert.ok(!canSay("Layla 2", "en"));
    assert.ok(!canSay("Layla ليلى", "ar"));
  });
});

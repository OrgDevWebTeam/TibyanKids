import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createAudioCipher } from "../../src/shared/storage/audioCipher.js";

describe("audio encryption (SEC-003)", () => {
  const newKey = () => randomBytes(32).toString("hex");
  const cipher = createAudioCipher(newKey());
  const audio = Buffer.from("a child's voice");

  it("gives the same audio back", () => {
    const file = cipher.encrypt(audio, "one.bin");

    assert.deepEqual(cipher.decrypt(file, "one.bin"), audio);
  });

  it("hides the audio, and never in the same way twice", () => {
    const first = cipher.encrypt(audio, "one.bin");
    const second = cipher.encrypt(audio, "one.bin");

    assert.equal(first.includes(audio), false);
    assert.notDeepEqual(first, second);
  });

  it("refuses a file that was changed anywhere", () => {
    const file = cipher.encrypt(audio, "one.bin");

    for (let i = 0; i < file.length; i += 1) {
      const changed = Buffer.from(file);
      changed[i] ^= 1;
      assert.throws(() => cipher.decrypt(changed, "one.bin"), `byte ${i}`);
    }
  });

  it("refuses a file that is cut short", () => {
    const file = cipher.encrypt(audio, "one.bin");

    for (const length of [0, 10, 28, file.length - 1]) {
      assert.throws(() => cipher.decrypt(file.subarray(0, length), "one.bin"), `${length}`);
    }
  });

  it("refuses another key and another file name", () => {
    const file = cipher.encrypt(audio, "one.bin");

    assert.throws(() => createAudioCipher(newKey()).decrypt(file, "one.bin"));
    assert.throws(() => cipher.decrypt(file, "two.bin"));
  });

  it("refuses a key of the wrong length", () => {
    assert.throws(() => createAudioCipher("abcd"), /32 bytes/);
  });
});

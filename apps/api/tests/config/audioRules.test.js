import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { audioSettingProblems } from "../../src/config/audioRules.js";

describe("audio settings (SEC-003, SEC-006)", () => {
  const complete = {
    AUDIO_RETENTION_DAYS: 30,
    AUDIO_ENCRYPTION_KEY: "a".repeat(64),
    AUDIO_TOKEN_SECRET: "b".repeat(32),
    JWT_SECRET: "c".repeat(32),
  };
  const settingsWithProblems = (changes) =>
    audioSettingProblems({ ...complete, ...changes }).map((problem) => problem.setting);

  it("accepts complete settings", () => {
    assert.deepEqual(settingsWithProblems({}), []);
  });

  it("needs no keys when nothing is stored", () => {
    assert.deepEqual(audioSettingProblems({ AUDIO_RETENTION_DAYS: 0 }), []);
  });

  it("needs both keys when recordings are stored", () => {
    assert.deepEqual(settingsWithProblems({ AUDIO_ENCRYPTION_KEY: undefined }), [
      "AUDIO_ENCRYPTION_KEY",
    ]);
    assert.deepEqual(settingsWithProblems({ AUDIO_TOKEN_SECRET: undefined }), [
      "AUDIO_TOKEN_SECRET",
    ]);
  });

  it("refuses the login secret as the audio secret", () => {
    assert.deepEqual(settingsWithProblems({ AUDIO_TOKEN_SECRET: complete.JWT_SECRET }), [
      "AUDIO_TOKEN_SECRET",
    ]);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { audioSettingProblems, withAudioDecision } from "../../src/shared/settings/audioRules.js";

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

  it("needs a bucket and a region for s3, even when nothing new is stored", () => {
    for (const days of [30, 0]) {
      const problems = settingsWithProblems({ AUDIO_STORE: "s3", AUDIO_RETENTION_DAYS: days });
      assert.deepEqual(problems, ["AUDIO_S3_BUCKET", "AUDIO_S3_REGION"]);
    }

    const bucket = { AUDIO_S3_BUCKET: "recordings", AUDIO_S3_REGION: "eu-central-1" };
    assert.deepEqual(settingsWithProblems({ AUDIO_STORE: "s3", ...bucket }), []);
  });

  it("refuses the server's own folder in production", () => {
    assert.deepEqual(settingsWithProblems({ NODE_ENV: "production", AUDIO_STORE: "local" }), [
      "AUDIO_STORE",
    ]);
    const nothingStored = { NODE_ENV: "production", AUDIO_RETENTION_DAYS: 0 };
    assert.deepEqual(settingsWithProblems(nothingStored), []);
  });

  it("refuses the login secret as the audio secret", () => {
    assert.deepEqual(settingsWithProblems({ AUDIO_TOKEN_SECRET: complete.JWT_SECRET }), [
      "AUDIO_TOKEN_SECRET",
    ]);
  });
});

describe("the decision on recordings: 14 days, and the reviewing teacher may listen", () => {
  const decided = (env) => {
    const { AUDIO_RETENTION_DAYS, TEACHER_RECORDING_ACCESS } = withAudioDecision(env);
    return [AUDIO_RETENTION_DAYS, TEACHER_RECORDING_ACCESS];
  };
  const key = "a".repeat(64);

  it("applies once the server has the key", () => {
    assert.deepEqual(decided({ AUDIO_ENCRYPTION_KEY: key }), [14, "on"]);
  });

  it("stores nothing without the key", () => {
    assert.deepEqual(decided({}), [0, "off"]);
  });

  it("gives way to what the server sets", () => {
    assert.deepEqual(decided({ AUDIO_ENCRYPTION_KEY: key, AUDIO_RETENTION_DAYS: 0 }), [0, "off"]);
    assert.deepEqual(decided({ AUDIO_ENCRYPTION_KEY: key, TEACHER_RECORDING_ACCESS: "off" }), [
      14,
      "off",
    ]);
  });

  it("still needs the other protections", () => {
    const env = withAudioDecision({ AUDIO_ENCRYPTION_KEY: key, NODE_ENV: "production" });
    assert.deepEqual(
      audioSettingProblems(env).map((problem) => problem.setting),
      ["AUDIO_STORE", "AUDIO_TOKEN_SECRET"],
    );
  });
});

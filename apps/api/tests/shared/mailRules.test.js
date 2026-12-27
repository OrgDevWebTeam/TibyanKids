// The email settings (BE-20). The keys here are made up.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mailSettingProblems } from "../../src/shared/settings/mailRules.js";

const KEY = "re_synthetic";
const FROM = "sender@example.com";

describe("email settings (BE-20)", () => {
  const problems = (env) => mailSettingProblems(env).map((problem) => problem.setting);

  it("accepts both settings or none, everywhere", () => {
    for (const NODE_ENV of ["development", "staging", "production"]) {
      assert.deepEqual(problems({ NODE_ENV, RESEND_API_KEY: KEY, MAIL_FROM: FROM }), []);
      // A platform admin can enter them in Settings instead
      assert.deepEqual(problems({ NODE_ENV }), []);
    }
  });

  it("needs the other one when one is set", () => {
    for (const NODE_ENV of ["development", "staging", "production"]) {
      assert.deepEqual(problems({ NODE_ENV, RESEND_API_KEY: KEY }), ["MAIL_FROM"]);
      assert.deepEqual(problems({ NODE_ENV, MAIL_FROM: FROM }), ["RESEND_API_KEY"]);
    }
  });
});

describe("starting with the email settings", () => {
  const settingsFile = fileURLToPath(new URL("../../src/shared/settings/env.js", import.meta.url));
  // Only these settings: nothing of the computer that runs the tests can change the answer
  const start = (mail) =>
    spawnSync(process.execPath, [settingsFile], {
      encoding: "utf8",
      env: {
        SystemRoot: process.env.SystemRoot,
        NODE_ENV: "staging",
        DATABASE: "mongodb+srv://x:<PASSWORD>@cluster.example.net/x",
        DATABASE_PASSWORD: "x",
        JWT_SECRET: "x".repeat(32),
        ...mail,
      },
    });

  it("starts with good ones", () => {
    const run = start({ RESEND_API_KEY: KEY, MAIL_FROM: FROM });
    assert.equal(run.status, 0, run.stderr);
  });

  it("starts in staging without them, and not with half of them", () => {
    assert.equal(start({}).status, 0);
    const run = start({ RESEND_API_KEY: KEY });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /MAIL_FROM: is required/);
  });

  it("refuses a wrong value without printing it", () => {
    const run = start({ RESEND_API_KEY: "wrong-private-value", MAIL_FROM: "private-sender" });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /RESEND_API_KEY: must start with re_/);
    assert.match(run.stderr, /MAIL_FROM: must be an email address/);
    assert.doesNotMatch(run.stderr + run.stdout, /wrong-private-value|private-sender/);
  });
});

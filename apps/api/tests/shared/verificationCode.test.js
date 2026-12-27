import "../helpers/api.js"; // sets the settings env.js needs
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const { createVerificationCode, codeMatches, hashCode, MAX_CODE_ATTEMPTS, CODE_LIFETIME_MINUTES } =
  await import("../../src/shared/security/verificationCode.js");

describe("verification codes", () => {
  const userId = new mongoose.Types.ObjectId();

  it("are 4 digits, including ones that start with 0", () => {
    const codes = new Set();
    for (let i = 0; i < 2000; i += 1) {
      const { code } = createVerificationCode(userId);
      assert.match(code, /^\d{4}$/);
      codes.add(code);
    }
    // Random, not one fixed code
    assert.ok(codes.size > 1000);
    assert.ok([...codes].some((code) => code.startsWith("0")));
  });

  it("store a keyed hash, the expiry and 0 attempts, never the code", () => {
    const before = Date.now();
    const { fields } = createVerificationCode(userId);

    assert.deepEqual(Object.keys(fields).sort(), [
      "verificationAttempts",
      "verificationCodeExpiresAt",
      "verificationCodeHash",
    ]);
    assert.equal(fields.verificationAttempts, 0);
    assert.match(fields.verificationCodeHash, /^[a-f0-9]{64}$/);
    const ms = fields.verificationCodeExpiresAt - before;
    assert.ok(ms >= CODE_LIFETIME_MINUTES * 60000 && ms < CODE_LIFETIME_MINUTES * 60000 + 1000);
    assert.equal(MAX_CODE_ATTEMPTS, 5);
  });

  it("match only the right code for the right user", () => {
    const { code, fields } = createVerificationCode(userId);
    const other = String((Number(code) + 1) % 10000).padStart(4, "0");

    assert.equal(codeMatches(userId, code, fields.verificationCodeHash), true);
    assert.equal(codeMatches(userId, other, fields.verificationCodeHash), false);
    assert.equal(
      codeMatches(new mongoose.Types.ObjectId(), code, fields.verificationCodeHash),
      false,
    );
    assert.equal(codeMatches(userId, code, undefined), false);
    assert.equal(codeMatches(userId, code, "not-hex"), false);
  });

  it("cannot be found from the hash without the secret key", async () => {
    const { createHash } = await import("node:crypto");
    const { code, fields } = createVerificationCode(userId);

    // Trying all 10,000 codes with a plain hash finds nothing
    for (let n = 0; n < 10000; n += 1) {
      const guess = String(n).padStart(4, "0");
      for (const input of [guess, `${userId}:${guess}`]) {
        assert.notEqual(
          createHash("sha256").update(input).digest("hex"),
          fields.verificationCodeHash,
        );
      }
    }
    assert.equal(hashCode(userId, code), fields.verificationCodeHash);
  });
});

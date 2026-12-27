import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { createAudioTokens } from "../../src/shared/security/audioToken.js";

describe("audio tokens (SEC-003)", () => {
  const secret = randomBytes(32).toString("hex");
  const tokens = createAudioTokens({ secret, lifetimeSeconds: 300 });
  const permission = { recordingId: "recording-1", userId: "user-1" };

  it("says who may listen to which recording", () => {
    assert.deepEqual(tokens.check(tokens.create(permission)), permission);
  });

  it("stops working after its lifetime", (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T10:00:00Z") });
    const token = tokens.create(permission);

    t.mock.timers.tick(299 * 1000);
    assert.deepEqual(tokens.check(token), permission);
    t.mock.timers.tick(1000);
    assert.equal(tokens.check(token), null);
  });

  it("refuses a token whose content was changed", () => {
    const [header, , signature] = tokens.create(permission).split(".");
    const changed = { ...jwt.decode(tokens.create(permission)), recordingId: "recording-2" };
    const payload = Buffer.from(JSON.stringify(changed)).toString("base64url");

    assert.equal(tokens.check(`${header}.${payload}.${signature}`), null);
  });

  it("refuses a token signed with another secret", () => {
    const other = createAudioTokens({
      secret: randomBytes(32).toString("hex"),
      lifetimeSeconds: 300,
    });

    assert.equal(tokens.check(other.create(permission)), null);
  });

  it("refuses a token made for something else, even with the same secret", () => {
    for (const audience of [undefined, "something-else"]) {
      const token = jwt.sign(permission, secret, { expiresIn: 300, ...(audience && { audience }) });

      assert.equal(tokens.check(token), null);
    }
  });

  it("refuses a token without a signature, or signed in another way", () => {
    for (const algorithm of ["none", "HS512"]) {
      const key = algorithm === "none" ? "" : secret;
      const token = jwt.sign(permission, key, { algorithm, audience: "audio-recording" });

      assert.equal(tokens.check(token), null, algorithm);
    }
  });

  it("refuses text that is not a token", () => {
    for (const text of [undefined, null, "", "abc", "a.b.c", ["x"], {}]) {
      assert.equal(tokens.check(text), null);
    }
  });
});

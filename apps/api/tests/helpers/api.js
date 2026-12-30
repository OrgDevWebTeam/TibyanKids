import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

// Settings must exist BEFORE the app is imported, because shared/settings/env.js checks them on import.
// The JWT secret is random on every run, so no secret-looking value is written in this file.
process.env.NODE_ENV = "development";
process.env.DATABASE = "mongodb://x:<PASSWORD>@localhost/x";
process.env.DATABASE_PASSWORD = "x";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.MAIL_LOG = "off";
// No test may send a real email, even on a computer that has the key
delete process.env.RESEND_API_KEY;
delete process.env.MAIL_FROM;
process.env.AUTH_RATE_LIMIT = "1000";
// Tests write to the database directly, so the read cache is off unless a test turns it on
process.env.CACHE_TTL_SECONDS = "0";
// The older lesson tests were written for 30-minute lessons on a 30-minute grid. The app's default
// is a 45-minute lesson in an hour's slot (tests/features/teaching/booking-requests.test.js sets it back).
process.env.BOOKING_MINUTES = "30";
process.env.LESSON_MINUTES = "30";

let replset;
let server;
let base;
let counter = 0;

export async function startTestApp() {
  const { default: app } = await import("../../src/app.js");
  // Most tests are about families that can use everything. The free plan's own limits are tested in
  // tests/features/billing/plan-limits.test.js.
  const { DEFAULT_PLAN_VALUES, onEachPlanet } =
    await import("../../src/features/billing/services/planLines.js");
  DEFAULT_PLAN_VALUES.free.limits = {
    children: null,
    oneToOne: null,
    groupSessions: null,
    minutes: onEachPlanet(null),
    levelUp: true,
    teacherReview: true,
    placementTest: true,
  };
  // Registration and consent use transactions, so a replica set is needed.
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  server = app.listen(0); // port 0 = pick any free port
  base = `http://127.0.0.1:${server.address().port}`;
}

export async function stopTestApp() {
  server.close();
  await mongoose.disconnect();
  await replset.stop();
}

const BOOKING_PATH = /^\/children\/[^/]+\/bookings$/;

/**
 * A parent's booking is a request until the teacher accepts it. The tests of lessons (rooms,
 * reminders, cancelling ...) are about lessons, so a booking made here is accepted at once, as the
 * teacher would; `keepPending` leaves it a request (tests/features/teaching/booking-requests.test.js).
 */
export async function api(path, { method = "GET", token, body, keepPending = false } = {}) {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const answer = { status: res.status, json: await res.json().catch(() => ({})) };
  if (method === "POST" && BOOKING_PATH.test(path) && res.status === 201 && !keepPending) {
    const id = new mongoose.Types.ObjectId(String(answer.json.booking.id));
    await mongoose.connection
      .collection("bookings")
      .updateOne({ _id: id }, { $set: { approval: "accepted", acceptedAt: new Date() } });
    answer.json.booking.approval = "accepted";
  }
  return answer;
}

/** The address of the test server, for requests api() cannot make, such as a file upload. */
export const apiUrl = (path) => `${base}/api/v1${path}`;

/** Like api(), but returns the raw text and the headers, for answers that are not JSON (a CSV). */
export async function apiRaw(path, { method = "GET", token } = {}) {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: res.status, text: await res.text(), headers: res.headers };
}

/** Verifies a parent's email with the code the placeholder mailer recorded. */
export async function verifyEmailFor(email, token) {
  const { outbox } = await import("../../src/shared/email/mailer.js");
  const mail = outbox.findLast((m) => m.to === email);
  const res = await api("/auth/verify-email-code", {
    method: "POST",
    token,
    body: { code: mail.code },
  });
  if (res.status !== 200) throw new Error(`could not verify ${email}: ${res.status}`);
}

/** Registers a new parent (and their family). Verified by default; pass { verified: false } to skip. */
export async function registerParent({ verified = true } = {}) {
  counter += 1;
  const email = `parent${counter}@test.com`;
  const res = await api("/auth/register", {
    method: "POST",
    body: {
      name: `Parent ${counter}`,
      email,
      password: "Password123!",
      policyVersion: "v1",
    },
  });
  if (verified) await verifyEmailFor(email, res.json.token);
  return {
    token: res.json.token,
    userId: res.json.user.id,
    familyId: res.json.family.id,
    email,
  };
}

/** A staff account that is ready to use, without the emailed code for its first password. */
export async function makeStaff(role) {
  const { default: User } = await import("../../src/features/accounts/models/User.js");
  const { signToken } = await import("../../src/shared/security/token.js");
  counter += 1;
  const user = await User.create({
    name: role,
    email: `${role}${counter}@test.com`,
    passwordHash: "not-a-real-hash",
    role,
    emailVerifiedAt: new Date(),
  });
  return { id: String(user._id), token: signToken(user) };
}

/** Creates a child for the given parent and returns the child. */
export async function createChild(token, overrides = {}) {
  const year = new Date().getFullYear() - 9; // 9 years old, inside the allowed ages (6 and over)
  const res = await api("/children", {
    method: "POST",
    token,
    body: { name: "Sara", dateOfBirth: `${year}-03-15`, pin: "1234", ...overrides },
  });
  return res.json.child;
}

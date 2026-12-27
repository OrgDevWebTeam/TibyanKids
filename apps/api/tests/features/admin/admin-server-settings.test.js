// What used to be only in the server's .env and a platform admin can set now (docs/contracts/admin-settings.md)
import { it, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  makeStaff,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import PlatformSettings from "../../../src/shared/models/PlatformSettings.js";
import User from "../../../src/features/accounts/models/User.js";

await startTestApp();
after(stopTestApp);
const { mailer } = await import("../../../src/shared/email/mailer.js");
const { mailAccount } = await import("../../../src/shared/settings/mailAccount.js");
const { refreshSettings, settings } =
  await import("../../../src/shared/settings/platformSettings.js");
const PASSWORD = "Password123!";
const passwordHash = await bcrypt.hash(PASSWORD, 4);
const KEY = "re_synthetic_key_1";
const FROM = "noreply@our-domain.io";
let admin;

async function send(path, values, who = admin) {
  const post = (to, body) => api(to, { method: "POST", token: who.token, body });
  const { confirmationId } = (await post("/admin/reauthentication", { path, values })).json;
  return post("/admin" + path, { ...values, confirmationId, password: PASSWORD });
}
async function change(to) {
  const { version, settings: now } = (await api("/admin/settings", { token: admin.token })).json;
  const changes = Object.fromEntries(
    Object.entries(to).map(([key, next]) => [key, { from: now[key].value, to: next }]),
  );
  return send("/settings", { version, changes });
}
const mail = (values) =>
  send("/settings/email", { version: 0, from: FROM, apiKey: KEY, ...values });
const readMail = async () => (await api("/admin/settings/email", { token: admin.token })).json;

beforeEach(async (t) => {
  await PlatformSettings.deleteMany({});
  await AuditEvent.collection.deleteMany({});
  admin = await makeStaff("platform_admin");
  await User.updateOne({ _id: admin.id }, { passwordHash });
  t.mock?.restoreAll();
});

it("uses a saved value at once, over the server's own", async () => {
  const res = await change({
    siteAddress: "https://staging.tibyan.io/",
    googleClientId: "123-abc.apps.googleusercontent.com",
    trialDays: 7,
    lessonMinutes: 20,
    childSessionMinutes: 90,
  });
  assert.equal(res.status, 200);
  assert.equal(settings.siteAddress, "https://staging.tibyan.io");
  const parent = await registerParent();
  const billing = await api("/families/me/subscription", { token: parent.token });
  assert.match(JSON.stringify(billing.json), /"trialDays":7/);
  const platform = (await api("/platform")).json;
  assert.equal(platform.googleClientId, "123-abc.apps.googleusercontent.com");

  const allowed = async (origin) =>
    (await fetch(apiUrl("/health"), { headers: { origin } })).headers.get(
      "access-control-allow-origin",
    );
  assert.equal(await allowed("https://staging.tibyan.io"), "https://staging.tibyan.io");
  // The server's own address still works, and nobody else's
  assert.equal(await allowed("http://localhost:5173"), "http://localhost:5173");
  assert.equal(await allowed("https://evil.io"), "http://localhost:5173");
});

it("turns Google sign-in off without a client id", async () => {
  await change({ googleClientId: "123-abc.apps.googleusercontent.com" });
  assert.equal((await change({ googleClientId: null })).status, 200);
  const res = await api("/auth/google", { method: "POST", body: { credential: "a.b.c" } });
  assert.deepEqual([res.status, res.json.error], [503, "google_off"]);
});

it("saves the email account encrypted, and never shows the key", async (t) => {
  const tried = t.mock.method(mailer, "tryMailAccount", async () => {});
  assert.deepEqual(
    [(await readMail()).source, (await mail({ apiKey: null })).json.error],
    ["none", "key_missing"],
  );
  const res = await mail();
  assert.equal(res.status, 200);
  assert.deepEqual(tried.mock.calls[0].arguments, [{ apiKey: KEY, from: FROM }]);
  assert.deepEqual(
    [res.json.source, res.json.from, res.json.hasKey, res.json.version],
    ["saved", FROM, true, 1],
  );
  assert.deepEqual(mailAccount(), { apiKey: KEY, from: FROM });
  const everything = JSON.stringify([
    res.json,
    await readMail(),
    (await api("/admin/settings", { token: admin.token })).json,
    await PlatformSettings.find().lean(),
    await AuditEvent.find().lean(),
  ]);
  assert.ok(!everything.includes(KEY));
  assert.deepEqual(
    (await AuditEvent.find({ action: "settings.updated" }).sort({ _id: 1 }).lean()).map(
      ({ meta }) => [meta.field, meta.newValue],
    ),
    [
      ["mailFrom", FROM],
      ["resendApiKey", "changed"],
    ],
  );

  // Another address with the same key, and the other settings keep it
  assert.equal((await mail({ version: 1, apiKey: null, from: "hello@our-domain.io" })).status, 200);
  assert.equal((await mail({ version: 1 })).status, 409);
  assert.equal((await change({ trialDays: 3 })).status, 200);
  assert.deepEqual(mailAccount(), { apiKey: KEY, from: "hello@our-domain.io" });
  await PlatformSettings.deleteMany({});
  await PlatformSettings.create({ version: 9 });
  await refreshSettings();
  assert.equal(mailAccount(), null);
  await PlatformSettings.updateOne({}, { version: 100 });
});

it("saves nothing that Resend refuses, or without the password", async (t) => {
  await PlatformSettings.create({ version: 100 });
  t.mock.method(console, "error", () => {});
  let status = 401;
  t.mock.method(mailer, "tryMailAccount", async () => {
    throw Object.assign(new Error("Resend refused the email"), { status });
  });
  const refused = await mail({ version: 100 });
  assert.deepEqual([refused.status, refused.json.error], [400, "email_refused"]);
  status = undefined;
  const silent = await mail({ version: 100 });
  assert.deepEqual([silent.status, silent.json.error], [502, "email_unavailable"]);
  const direct = await api("/admin/settings/email", {
    method: "POST",
    token: admin.token,
    body: { version: 100, from: FROM, apiKey: KEY, password: PASSWORD },
  });
  assert.equal(direct.json.error, "confirmation_expired");
  assert.equal((await readMail()).source, "none");
});

it("lists what a real site still needs, without a value, for platform admins only", async () => {
  const { json } = await api("/admin/settings/readiness", { token: admin.token });
  assert.equal(json.environment, "development");
  const ok = Object.fromEntries(json.checks.map((check) => [check.key, check.ok]));
  assert.deepEqual(
    [ok.payments, ok.email, ok.environment, ok.siteAddress],
    [false, false, false, false],
  );
  assert.ok(!JSON.stringify(json).includes(process.env.JWT_SECRET));
  const other = await makeStaff("content_admin");
  for (const path of ["/admin/settings/readiness", "/admin/settings/email"])
    assert.equal((await api(path, { token: other.token })).status, 403);
});

it("shows what a parent agreed to, and that staff were not asked", async () => {
  const parent = await registerParent();
  const get = async (id) => (await api(`/admin/users/${id}`, { token: admin.token })).json.user;
  const { terms, childConsentAt } = await get(parent.userId);
  assert.equal(terms.version, "v1");
  assert.ok(Date.now() - new Date(terms.at) < 60000);
  assert.equal(childConsentAt, null);
  await User.updateOne({ _id: parent.userId }, { $unset: { termsAcceptedAt: 1 } });
  assert.equal((await get(parent.userId)).terms, null);
  assert.ok(!("terms" in (await get(admin.id))));
});

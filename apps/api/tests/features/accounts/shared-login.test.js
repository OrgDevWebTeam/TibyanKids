// The automatic support flag for an account used in two countries or time zones in one day
// (docs/contracts/admin-support-flags.md, "Shared login")
import { it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  makeStaff,
} from "../../helpers/api.js";
import app from "../../../src/app.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import SupportFlag from "../../../src/features/children/models/SupportFlag.js";
import User from "../../../src/features/accounts/models/User.js";
import { countryOf } from "../../../src/shared/security/ipCountry.js";

const JORDAN = "212.118.0.1";
const GERMANY = "193.99.144.85";
const HOUR = 60 * 60 * 1000;

before(async () => {
  await startTestApp();
  // As behind the platform's own proxy, so a test can choose the address
  app.set("trust proxy", 1);
});
after(stopTestApp);

let parent;
beforeEach(async () => {
  await SupportFlag.deleteMany({});
  parent = await registerParent();
});

const use = (ip, timeZone, who = parent) =>
  fetch(apiUrl("/notifications"), {
    headers: {
      authorization: `Bearer ${who.token}`,
      "x-forwarded-for": ip,
      ...(timeZone ? { "x-time-zone": timeZone } : {}),
    },
  }).then((res) => assert.equal(res.status, 200));
const flags = (id = parent.userId) =>
  SupportFlag.find({ targetId: id }).select("+places +description +history").lean();
const placesOf = async () =>
  (await User.findById(parent.userId).select("recentPlaces").lean()).recentPlaces;
/** Moves what is known about the account into the past. */
const later = (hours) =>
  User.updateOne(
    { _id: parent.userId },
    [
      {
        $set: {
          recentPlaces: {
            $map: {
              input: "$recentPlaces",
              as: "place",
              in: {
                $mergeObjects: ["$$place", { at: { $subtract: ["$$place.at", hours * HOUR] } }],
              },
            },
          },
          sharedLoginAt: { $subtract: ["$sharedLoginAt", hours * HOUR] },
        },
      },
    ],
    { updatePipeline: true },
  );

it("knows countries, and no country for an address inside a network", () => {
  assert.equal(countryOf(JORDAN), "JO");
  assert.equal(countryOf("::ffff:" + GERMANY), "DE");
  assert.equal(countryOf("2a02:2e0:3fe:1001:302::"), "DE");
  for (const address of ["127.0.0.1", "::1", "192.168.1.1", "10.0.0.8", "172.20.0.1", "fd00::1"])
    assert.equal(countryOf(address), null, address);
  for (const address of ["", null, undefined, "nonsense"]) assert.equal(countryOf(address), null);
});

it("raises one flag for two countries, without an address, a creator or an owner", async () => {
  await use(JORDAN);
  assert.equal((await flags()).length, 0);
  await use(GERMANY);
  await use(JORDAN);
  const [flag, ...more] = await flags();
  assert.equal(more.length, 0);
  assert.deepEqual(
    [flag.automatic, flag.status, flag.priority, flag.owner, flag.creator],
    ["shared_login", "open", "medium", null, undefined],
  );
  assert.deepEqual(
    flag.places.map((place) => place.country),
    ["JO", "DE"],
  );
  const event = await AuditEvent.findOne({ targetId: flag._id }).lean();
  assert.deepEqual([event.action, event.actorId], ["support_flag.created", undefined]);
  const saved = JSON.stringify([
    flag,
    event,
    await User.collection.findOne({ email: parent.email }),
  ]);
  assert.doesNotMatch(saved, /212\.118|193\.99/);

  const admin = await makeStaff("platform_admin");
  const read = (path) => api("/admin/support-flags" + path, { token: admin.token });
  const { json } = await read("/" + flag._id);
  assert.deepEqual([json.flag.automatic, json.flag.creator], ["shared_login", null]);
  assert.equal(json.flag.places.length, 2);
  const [row] = (await read("")).json.items;
  assert.equal(row.automatic, "shared_login");
  assert.equal(row.places, undefined);
});

it("raises one for two time zones, but not for two names of the same time", async () => {
  await use(JORDAN, "Asia/Amman");
  await use(JORDAN, "Asia/Riyadh");
  await use(JORDAN, "Not/AZone");
  await use("10.0.0.8");
  assert.equal((await flags()).length, 0);
  await use(JORDAN, "America/Toronto");
  const [flag] = await flags();
  assert.equal(flag.places[1].timeZone, "America/Toronto");
});

it("covers staff, and never a second flag for requests at the same moment", async () => {
  const teacher = await makeStaff("teacher");
  await Promise.all([JORDAN, GERMANY, "8.8.8.8", JORDAN].map((ip) => use(ip, null, teacher)));
  await use(GERMANY, null, teacher);
  await use("8.8.8.8", null, teacher);
  assert.equal((await flags(teacher.id)).length, 1);
});

it("forgets a place after a day, so an ordinary journey raises nothing", async () => {
  await use(JORDAN);
  await later(25);
  await use(GERMANY);
  assert.equal((await flags()).length, 0);
  assert.deepEqual(
    (await placesOf()).map((place) => place.country),
    ["DE"],
  );
});

it("raises another one only after 30 days, and only when the last one is resolved", async () => {
  await use(JORDAN);
  await use(GERMANY);
  const resolve = () => SupportFlag.collection.updateMany({}, { $set: { status: "resolved" } });
  await resolve();
  await later(1);
  await use(JORDAN);
  assert.equal((await flags()).length, 1);
  await later(31 * 24);
  await use(JORDAN);
  await use(GERMANY);
  assert.equal((await flags()).length, 2);
  await later(31 * 24);
  await use(JORDAN);
  await use(GERMANY);
  assert.equal((await flags()).length, 2);
});

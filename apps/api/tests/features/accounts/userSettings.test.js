// The account settings kept on the user: the password date, the login token version and the
// notification switches (parent settings, FE-08)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import User from "../../../src/features/accounts/models/User.js";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../../helpers/db.js";

const DEFAULT_SWITCHES = {
  dailyReminder: true,
  weeklyReport: true,
  teacherNotes: true,
  productNews: false,
  // The content admin's (Admin profile)
  reviewDecisions: true,
  contentReports: true,
};

/** The settings of a user as plain data. */
function settingsOf(user) {
  const { passwordChangedAt, tokenVersion, preferences } = user.toObject();
  const { notifications, productNewsConsentAt } = preferences;
  return { passwordChangedAt, tokenVersion, notifications, productNewsConsentAt };
}

const DEFAULTS = {
  passwordChangedAt: null,
  tokenVersion: 0,
  notifications: DEFAULT_SWITCHES,
  productNewsConsentAt: null,
};

describe("the settings of a user", () => {
  before(connectTestDb);
  after(disconnectTestDb);
  beforeEach(clearTestDb);

  const newUser = () => User.create({ email: "parent@example.com", passwordHash: "hash" });

  it("starts with every notice on except product news, which needs the parent's consent", async () => {
    const user = await newUser();
    assert.deepEqual(settingsOf(await User.findById(user._id)), DEFAULTS);
  });

  it("reads an account from before these settings with the same defaults", async () => {
    const { insertedId } = await User.collection.insertOne({
      email: "old@example.com",
      passwordHash: "hash",
      role: "parent",
      status: "active",
    });
    assert.deepEqual(settingsOf(await User.findById(insertedId)), DEFAULTS);
  });

  it("changes one switch and leaves the others", async () => {
    const user = await newUser();
    await User.updateOne(
      { _id: user._id },
      { $set: { "preferences.notifications.weeklyReport": false } },
      { runValidators: true },
    );
    const saved = settingsOf(await User.findById(user._id));
    assert.deepEqual(saved.notifications, { ...DEFAULT_SWITCHES, weeklyReport: false });
  });

  it("refuses a switch that is not on or off, and a negative token version", async () => {
    const user = await newUser();
    user.set("preferences.notifications.dailyReminder", "sometimes");
    user.tokenVersion = -1;
    await assert.rejects(user.validate(), (error) => {
      assert.deepEqual(Object.keys(error.errors).sort(), [
        "preferences.notifications.dailyReminder",
        "tokenVersion",
      ]);
      return true;
    });
  });

  it("never shows the token version", async () => {
    assert.equal("tokenVersion" in (await newUser()).toJSON(), false);
  });
});

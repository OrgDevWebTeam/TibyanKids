// The Quran session engine (BE-02): a surah completed through the API with saved AI results
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranLesson from "../../../src/features/quran/models/QuranLesson.js";
import QuranPlan from "../../../src/features/quran/models/QuranPlan.js";
import QuranSession from "../../../src/features/quran/models/QuranSession.js";
import { DEFAULT_PLAN_VALUES } from "../../../src/features/billing/services/planLines.js";
import { endTimedOutSessions } from "../../../src/features/quran/services/quranSessions.js";
import { RECITATION_LEVELS } from "../../../src/features/quran/services/quranPlan.js";
import { ayatInSurah } from "../../../src/features/quran/services/sessionRules.js";

describe("Quran sessions (BE-02)", () => {
  let parent;
  let other;
  let child;

  before(async () => {
    await startTestApp();
    await QuranSession.init();
    await QuranLesson.init();
    await Notification.init();
    parent = await registerParent();
    other = await registerParent();
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [QuranSession, QuranAttempt, Notification, QuranLesson, QuranPlan]) {
      await Model.deleteMany({});
    }
    child = await activeChild(parent);
  });

  async function activeChild(owner) {
    const made = await createChild(owner.token);
    const res = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(res.status, 201);
    return Child.findById(made.id);
  }

  // A saved attempt with its saved AI result, as the upload endpoint leaves it
  async function saved(
    surah,
    ayah,
    decision,
    { owner = child, createdAt = new Date(), aiFailure = null, findings = [] } = {},
  ) {
    const { insertedId } = await QuranAttempt.collection.insertOne({
      familyId: owner.familyId,
      childId: owner._id,
      clientAttemptId: randomUUID(),
      surah,
      ayah,
      level: "beginner",
      result: { decision, findings },
      aiFailure,
      createdAt,
    });
    return String(insertedId);
  }

  // The lesson decides the surah: a plan of the whole surah, as one lesson, at every level
  const planWhole = (surah) =>
    Promise.all(
      RECITATION_LEVELS.map((level) =>
        QuranPlan.updateOne(
          { level },
          {
            $set: {
              days: [{ surah, fromAyah: 1, toAyah: ayatInSurah(surah) }],
              updatedBy: child.familyId,
            },
          },
          { upsert: true },
        ),
      ),
    );
  // As if the lessons so far were on an earlier day
  const dayLater = () =>
    QuranLesson.updateMany({ day: { $ne: null } }, { $set: { day: "2000-01-01" } });
  const base = (c = child) => `/children/${c._id}/quran-sessions`;
  const start = async (surah = 112, owner = parent, c = child) => {
    await planWhole(surah);
    return api(base(c), { method: "POST", token: owner.token, body: { surah } });
  };
  const count = (sessionId, attemptId, owner = parent, c = child) =>
    api(`${base(c)}/${sessionId}/attempts`, {
      method: "POST",
      token: owner.token,
      body: { attemptId },
    });
  const current = (owner = parent, c = child) => api(`${base(c)}/current`, { token: owner.token });
  // Moves the session's clock back, as if it had started this many minutes ago
  const startedAgo = (id, minutes) => {
    const startedAt = new Date(Date.now() - minutes * 60 * 1000);
    return QuranSession.collection.updateOne(
      { _id: QuranSession.castObject({ _id: id })._id },
      { $set: { startedAt, deadlineAt: new Date(startedAt.getTime() + 10 * 60 * 1000) } },
    );
  };

  it("completes a surah ayah by ayah with saved results", async () => {
    const started = await start(112);
    assert.equal(started.status, 201);
    const { session } = started.json;
    assert.equal(session.status, "active");
    assert.equal(session.currentAyah, 1);
    assert.equal(session.ayatInSurah, 4);

    let last;
    for (const [ayah, decision] of [
      [1, "accepted"],
      [2, "error"], // stays
      [2, "accepted"],
      [3, "uncertain"], // stays: read it once more
      [3, "error"], // stays
      [3, "uncertain"], // the third try: moves on, for the teacher
      [4, "accepted"],
    ]) {
      last = await count(session.id, await saved(112, ayah, decision));
      assert.equal(last.status, 200);
    }
    assert.equal(last.json.session.status, "completed");
    assert.ok(last.json.session.endedAt);
    assert.equal(last.json.session.tries.length, 7);
    assert.deepEqual(last.json.session.forTeacher, [3]);
    assert.equal((await current()).json.session, null);
  });

  it("gives the next ayat as soon as a lesson is done, and an unfinished one goes on", async () => {
    const goOn = () => api(`${base()}/continue`, { method: "POST", token: parent.token });
    // No plan: five ayat a lesson, from the first surah
    const first = await goOn();
    assert.equal(first.status, 201);
    const { session } = first.json;
    assert.deepEqual([session.surah, session.firstAyah, session.lastAyah], [1, 1, 5]);
    // Asked again while it runs: the same session
    assert.equal((await goOn()).json.session.id, session.id);

    // The lesson done, the next ayat open the same day, never past the end of the surah
    for (const ayah of [1, 2, 3, 4, 5]) await count(session.id, await saved(1, ayah, "accepted"));
    const next = (await goOn()).json.session;
    assert.deepEqual([next.surah, next.firstAyah, next.lastAyah, next.currentAyah], [1, 6, 7, 6]);

    // Time ran out on its second ayah: the same day, it goes on there
    await count(next.id, await saved(1, 6, "accepted"));
    await startedAgo(next.id, 11);
    const resumed = (await goOn()).json.session;
    assert.deepEqual([resumed.surah, resumed.currentAyah], [1, 7]);
    await count(resumed.id, await saved(1, 7, "accepted"));

    // The next lesson is the next surah's
    const kawthar = (await goOn()).json.session;
    assert.deepEqual([kawthar.surah, kawthar.firstAyah, kawthar.lastAyah], [108, 1, 3]);
  });

  it("does not let another family continue a child's sessions", async () => {
    const res = await api(`${base()}/continue`, { method: "POST", token: other.token });
    assert.equal(res.status, 404);
  });

  it("does not move on after an error", async () => {
    const { session } = (await start()).json;
    const res = await count(session.id, await saved(112, 1, "error"));
    assert.equal(res.json.decision, "error");
    assert.equal(res.json.session.currentAyah, 1);
    assert.equal(res.json.session.status, "active");
  });

  it("asks for the ayah again when the model is unsure, but moves on when the AI failed", async () => {
    const { session } = (await start()).json;
    const unsure = await count(session.id, await saved(112, 1, "uncertain"));
    assert.equal(unsure.json.session.currentAyah, 1);
    assert.deepEqual(unsure.json.session.forTeacher, []);
    assert.equal(unsure.json.session.tries[0].aiFailed, false);

    const failed = await count(
      session.id,
      await saved(112, 1, "uncertain", { aiFailure: "timeout" }),
    );
    assert.equal(failed.json.session.currentAyah, 2);
    assert.deepEqual(failed.json.session.forTeacher, [1]);
    assert.equal(failed.json.session.tries[1].aiFailed, true);
  });

  it("moves on after an accepted try, and sends it to the teacher when the AI asks", async () => {
    const { session } = (await start()).json;
    const teacher = {
      wordIndex: 2,
      code: "ERR_PRON_HARAKA",
      messageKey: "FEEDBACK_TEACHER_REVIEW",
    };
    const res = await count(session.id, await saved(112, 1, "accepted", { findings: [teacher] }));
    assert.equal(res.json.session.currentAyah, 2);
    assert.deepEqual(res.json.session.forTeacher, [1]);
  });

  it("says whether the family's plan has a teacher to check the ayat", async () => {
    const { limits } = DEFAULT_PLAN_VALUES.free;
    const { session } = (await start(112)).json;
    assert.equal(session.teacherReview, true);
    limits.teacherReview = false;
    try {
      const attemptId = await saved(112, 1, "error");
      const res = await count(session.id, attemptId);
      assert.equal(res.status, 200);
      assert.equal(res.json.session.teacherReview, false);
    } finally {
      limits.teacherReview = true;
    }
  });

  it("moves on after the third wrong try of an ayah, and sends it to the teacher", async () => {
    const { session } = (await start()).json;
    let res;
    for (let i = 0; i < 3; i += 1) res = await count(session.id, await saved(112, 1, "error"));
    assert.equal(res.json.decision, "error");
    assert.equal(res.json.session.currentAyah, 2);
    assert.equal(res.json.session.status, "active");
    assert.deepEqual(res.json.session.forTeacher, [1]);
  });

  it("refuses an attempt for another ayah, from before the session, or counted twice", async () => {
    const before = await saved(112, 1, "accepted", { createdAt: new Date(Date.now() - 60000) });
    const { session } = (await start()).json;

    assert.equal((await count(session.id, await saved(112, 2, "accepted"))).status, 409);
    assert.equal((await count(session.id, await saved(113, 1, "accepted"))).status, 409);
    assert.equal((await count(session.id, before)).json.error, "before_session");

    const once = await saved(112, 1, "error");
    assert.equal((await count(session.id, once)).status, 200);
    assert.equal((await count(session.id, once)).json.error, "already_counted");
  });

  it("counts one of two attempts sent at the same moment", async () => {
    const { session } = (await start()).json;
    const [a, b] = [await saved(112, 1, "accepted"), await saved(112, 1, "accepted")];
    const answers = await Promise.all([count(session.id, a), count(session.id, b)]);
    assert.deepEqual(answers.map((r) => r.status).sort(), [200, 409]);
    const stored = await QuranSession.findById(session.id);
    assert.equal(stored.currentAyah, 2);
    assert.equal(stored.tries.length, 1);
  });

  it("counts the same error attempt once, even sent twice at the same moment", async () => {
    const { session } = (await start()).json;
    const wrong = await saved(112, 1, "error");
    const answers = await Promise.all([count(session.id, wrong), count(session.id, wrong)]);
    assert.deepEqual(answers.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await QuranSession.findById(session.id)).tries.length, 1);
  });

  it("is incomplete 10 minutes after the child left, tells the parent once, and resumes there", async () => {
    const { session } = (await start()).json;
    await count(session.id, await saved(112, 1, "accepted"));
    await startedAgo(session.id, 11);

    // Nothing counts any more
    const late = await count(session.id, await saved(112, 2, "accepted"));
    assert.equal(late.json.error, "session_ended");
    const stored = await QuranSession.findById(session.id);
    assert.equal(stored.status, "incomplete");
    assert.equal(stored.currentAyah, 2);

    const notices = await Notification.find({ sessionId: session.id }).lean();
    assert.equal(notices.length, 1);
    assert.equal(notices[0].type, "quran_session_incomplete");
    assert.equal(String(notices[0].userId), parent.userId);
    assert.equal(await endTimedOutSessions(), 0);

    // The next session of this surah resumes from ayah 2
    const resumed = await start();
    assert.equal(resumed.status, 201);
    assert.equal(resumed.json.session.currentAyah, 2);
    assert.equal(resumed.json.session.resumedFrom, session.id);
  });

  it("the timer job ends sessions nobody touches", async () => {
    const { session } = (await start()).json;
    const second = await activeChild(parent);
    const another = (await start(113, parent, second)).json.session;
    await startedAgo(session.id, 10);

    assert.equal(await endTimedOutSessions(), 1);
    assert.equal((await QuranSession.findById(session.id)).status, "incomplete");
    assert.equal((await QuranSession.findById(another.id)).status, "active");
    assert.equal((await current()).json.session, null);
  });

  it("reading the current session after the deadline ends it", async () => {
    const { session } = (await start()).json;
    await startedAgo(session.id, 12);
    assert.equal((await current()).json.session, null);
    assert.equal((await QuranSession.findById(session.id)).status, "incomplete");
  });

  it("after the plan's last lesson, waits for the teacher, also the next day", async () => {
    const { session } = (await start(112)).json;
    for (const ayah of [1, 2, 3, 4]) await count(session.id, await saved(112, ayah, "accepted"));
    await dayLater();
    const again = await start(112);
    assert.deepEqual([again.status, again.json.error], [409, "plan_done"]);
  });

  it("one active session per child", async () => {
    const answers = await Promise.all([start(112), start(112), start(112)]);
    assert.ok(answers.every((r) => [200, 201].includes(r.status)));
    assert.equal(new Set(answers.map((r) => r.json.session.id)).size, 1);
    // Another surah asked for: the lesson decides, so the same session
    const other = await api(base(), { method: "POST", token: parent.token, body: { surah: 113 } });
    assert.equal(other.json.session.id, answers[0].json.session.id);
    assert.equal(await QuranSession.countDocuments({ childId: child._id }), 1);
  });

  it("checks the surah, the consent and the family", async () => {
    assert.equal((await start(2)).status, 400);
    assert.equal((await start("112")).status, 400);

    const waiting = await createChild(parent.token);
    const res = await api(`/children/${waiting.id}/quran-sessions`, {
      method: "POST",
      token: parent.token,
      body: { surah: 112 },
    });
    assert.equal(res.status, 403);

    const { session } = (await start()).json;
    assert.equal((await start(112, other)).status, 404);
    assert.equal((await current(other)).status, 404);
    // Another family's attempt cannot be counted, even in a session of theirs
    const theirChild = await activeChild(other);
    const theirs = await saved(112, 1, "accepted", { owner: theirChild });
    assert.equal((await count(session.id, theirs)).status, 404);
    assert.equal((await count(session.id, await saved(112, 1, "accepted"), other)).status, 404);
  });
});

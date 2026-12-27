// The content team's placement items (docs/contracts/placement-items.md): the seed, the review, the
// versions, the bank's checks, and the tests already open, which keep the release they started with.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  makeStaff,
  registerParent,
  createChild,
} from "../../helpers/api.js";
import { answerItem, startTrack } from "../../helpers/placement.js";
import Assessment from "../../../src/features/placement/models/Assessment.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import PlacementBank from "../../../src/features/placement/models/PlacementBank.js";
import PlacementItem from "../../../src/features/placement/models/PlacementItem.js";
import {
  currentBank,
  forgetBank,
  seedPlacementBank,
} from "../../../src/features/placement/services/placementBank.js";
import { PLACEMENT, findItem } from "../../../src/features/placement/services/placementItems.js";
import { AYAT } from "../../../src/features/quran/services/referenceAyat.js";

const SIGN_OFF = {
  by: "O-04 (religious reviewer)",
  method: "verbal, outside the app",
  recordedBy: "Ismail",
  date: "2026-12-22",
};

// A new letters question, as the content team writes it
const lettersBody = (overrides = {}) => ({
  track: "arabic",
  ageBands: ["6-8", "9-11", "12-14"],
  kind: "choice",
  step: "letters",
  difficulty: "easy",
  prompt: { ar: "أيُّ كلمةٍ تبدأ بالحرف نفسه؟", en: "Which word starts with the same letter?" },
  text: "قَلَم",
  choices: [
    { id: "a", ar: "قَمَر", en: "قَمَر" },
    { id: "b", ar: "فِيل", en: "فِيل" },
  ],
  answer: "a",
  ...overrides,
});

describe("placement items (content team)", () => {
  let author;
  let otherAuthor;
  let reviewer;
  let platformAdmin;
  let parent;
  let teacher;

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
    otherAuthor = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    platformAdmin = await makeStaff("platform_admin");
    teacher = await makeStaff("teacher");
    parent = await registerParent();
  });
  after(stopTestApp);

  const call = (path, who, method = "GET", body) =>
    api(`/placement-items${path}`, { method, token: who.token, body });
  const live = async (code) => PlacementItem.findOne({ code, status: "published" }).lean();
  const releases = () => PlacementBank.countDocuments();

  /** Writes, sends, approves and publishes an item: the whole review, as the team does it. */
  async function throughReview(id, { by = author, approver = reviewer } = {}) {
    assert.equal((await call(`/${id}/submit-review`, by, "PATCH")).status, 200);
    assert.equal((await call(`/${id}/approve`, approver, "PATCH", {})).status, 200);
    return call(`/${id}/publish`, by, "PATCH");
  }

  /** A new draft version of the published item of this code, with this body. */
  async function newVersion(code, change) {
    const published = await live(code);
    const made = await call(`/${published._id}/versions`, author, "POST");
    assert.equal(made.status, 201, JSON.stringify(made.json));
    const body = structuredClone(made.json.item.body);
    change(body);
    const saved = await call(`/${made.json.item.id}`, author, "PATCH", { body });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    return saved.json.item;
  }

  describe("the seed", () => {
    it("is made once, even by two API instances at the same moment", async () => {
      const made = await Promise.all([seedPlacementBank(), seedPlacementBank()]);
      assert.equal(made.filter(({ created }) => created).length, 1);
      assert.deepEqual(await seedPlacementBank(), { created: false });
      assert.equal(await releases(), 1);
      const count = PLACEMENT.items.length + PLACEMENT.passages.length + 1;
      assert.equal(await PlacementItem.countDocuments(), count);
    });

    it("is placement_items.json, published, approved outside the app by O-04", async () => {
      const [release] = await PlacementBank.find().lean();
      assert.equal(release.number, 1);
      assert.equal(release.reason, "seed");
      assert.deepEqual(release.signOff, SIGN_OFF);

      const { json } = await call("", author);
      assert.equal(json.items.length, PLACEMENT.items.length + PLACEMENT.passages.length + 1);
      for (const item of json.items) {
        assert.equal(item.status, "published", item.code);
        assert.deepEqual(item.signOff, SIGN_OFF);
        // Never an in-app review by someone's account
        assert.equal(item.approval, null);
        assert.equal(item.createdBy, null);
      }
      const ar = json.items.find(({ code }) => code === "AR-L-1");
      const { code, ...body } = PLACEMENT.items[0];
      assert.equal(ar.code, code);
      assert.deepEqual(ar.body, body);
      const prompt = json.items.find(({ type }) => type === "reading_prompt");
      assert.deepEqual(prompt.body, PLACEMENT.readingPrompt);
    });

    it("is a healthy bank", async () => {
      const { status, json } = await call("/health", reviewer);
      assert.equal(status, 200);
      assert.equal(json.release.number, 1);
      assert.deepEqual(json.problems, []);
      assert.equal(json.counts.published, PLACEMENT.items.length + PLACEMENT.passages.length + 1);
    });
  });

  describe("who may do what", () => {
    it("is for the content team only", async () => {
      for (const who of [parent, teacher]) {
        assert.equal((await call("", who)).status, 403);
        assert.equal((await call("/health", who)).status, 403);
      }
      assert.equal((await api("/placement-items")).status, 401);
    });

    it("lets only content admins write, and only reviewers decide", async () => {
      const made = await call("", reviewer, "POST", {
        type: "question",
        code: "AR-L-90",
        body: lettersBody(),
      });
      assert.equal(made.status, 403);

      const draft = await call("", author, "POST", {
        type: "question",
        code: "AR-L-91",
        body: lettersBody(),
      });
      assert.equal(draft.status, 201);
      const { id } = draft.json.item;
      assert.equal((await call(`/${id}/submit-review`, author, "PATCH")).status, 200);
      assert.equal((await call(`/${id}/approve`, otherAuthor, "PATCH", {})).status, 403);
      assert.equal(
        (await call(`/${id}/reject`, otherAuthor, "PATCH", { notes: ["No"] })).status,
        403,
      );
      assert.equal((await call(`/${id}`, author, "DELETE")).status, 200);
    });

    it("never lets anyone approve what they wrote", async () => {
      const draft = await call("", platformAdmin, "POST", {
        type: "question",
        code: "AR-L-92",
        body: lettersBody(),
      });
      const { id } = draft.json.item;
      await call(`/${id}/submit-review`, platformAdmin, "PATCH");
      const own = await call(`/${id}/approve`, platformAdmin, "PATCH", {});
      assert.equal(own.status, 403);
      const denied = await AuditEvent.findOne({ action: "access.denied", targetId: id }).lean();
      assert.equal(denied.meta.reason, "Self-approval");

      // Nor someone who edited it
      const other = await call("", author, "POST", {
        type: "question",
        code: "AR-L-93",
        body: lettersBody(),
      });
      const otherId = other.json.item.id;
      const edited = await call(`/${otherId}`, platformAdmin, "PATCH", {
        body: lettersBody({ text: "قِطّ" }),
      });
      assert.equal(edited.status, 200);
      await call(`/${otherId}/submit-review`, author, "PATCH");
      assert.equal((await call(`/${otherId}/approve`, platformAdmin, "PATCH", {})).status, 403);
      for (const each of [id, otherId]) await call(`/${each}`, author, "DELETE");
    });
  });

  describe("saving an item", () => {
    it("runs the item's checks and says which field is wrong", async () => {
      const bad = await call("", author, "POST", {
        type: "question",
        code: "AR-L-94",
        body: lettersBody({ answer: "z" }),
      });
      assert.equal(bad.status, 400);
      assert.deepEqual(
        bad.json.errors.map(({ field }) => field),
        ["body.answer"],
      );

      const ayahText = await call("", author, "POST", {
        type: "question",
        code: "QC-E-94",
        body: { ...structuredClone(PLACEMENT.items[10]), code: undefined, text: "قُلْ" },
      });
      assert.equal(ayahText.status, 400);

      const listen = structuredClone(PLACEMENT.items.find(({ code }) => code === "AR-L-2"));
      delete listen.code;
      listen.letterAudio.code = "L-NONE";
      const noLetter = await call("", author, "POST", {
        type: "question",
        code: "AR-L-95",
        body: listen,
      });
      assert.equal(noLetter.status, 400);
      assert.deepEqual(
        noLetter.json.errors.map(({ field }) => field),
        ["body.letterAudio.code"],
      );
    });

    it("never gives a code twice, even one archived", async () => {
      const again = await call("", author, "POST", {
        type: "question",
        code: "AR-L-1",
        body: lettersBody(),
      });
      assert.equal(again.status, 409);
      const archived = await call("", author, "POST", {
        type: "question",
        code: "AR-L-91",
        body: lettersBody(),
      });
      assert.equal(archived.status, 409);
    });

    it("keeps READING-PROMPT for the reading prompt", async () => {
      const wrong = await call("", author, "POST", {
        type: "question",
        code: "READING-PROMPT",
        body: lettersBody(),
      });
      assert.equal(wrong.status, 400);
      const second = await call("", author, "POST", {
        type: "reading_prompt",
        code: "READING-PROMPT",
        body: { ar: "اقرأ", en: "Read" },
      });
      assert.equal(second.status, 409);
    });
  });

  describe("the review", () => {
    it("takes a new item from draft to children, with its history", async () => {
      const made = await call("", author, "POST", {
        type: "question",
        code: "AR-L-5",
        body: lettersBody(),
      });
      assert.equal(made.status, 201);
      const { id } = made.json.item;
      assert.equal(made.json.item.status, "draft");
      assert.equal(made.json.item.version, 1);

      // Not published without a reviewer, Arabic too
      const early = await call(`/${id}/publish`, author, "PATCH");
      assert.equal(early.status, 409);
      assert.deepEqual(
        early.json.problems.map(({ code }) => code),
        ["approval_missing"],
      );

      await call(`/${id}`, author, "PATCH", { body: lettersBody({ text: "قَارِب" }) });
      assert.equal((await call(`/${id}/submit-review`, author, "PATCH")).status, 200);
      assert.equal((await call(`/${id}`, author, "PATCH", { body: lettersBody() })).status, 409);

      const rejected = await call(`/${id}/reject`, reviewer, "PATCH", {
        notes: ["The prompt is too long"],
      });
      assert.equal(rejected.json.item.status, "rejected");
      assert.deepEqual(rejected.json.item.rejection.notes, ["The prompt is too long"]);

      await call(`/${id}`, author, "PATCH", { body: lettersBody({ text: "قَلَم" }) });
      const published = await throughReview(id);
      assert.equal(published.status, 200, JSON.stringify(published.json));
      assert.equal(published.json.item.status, "published");
      assert.equal(published.json.item.approval.by.id, reviewer.id);
      assert.equal(published.json.item.rejection, null);
      assert.equal(published.json.item.signOff, null);

      assert.equal(await releases(), 2);
      const bank = await currentBank();
      assert.equal(bank.number, 2);
      assert.equal(findItem(bank, "AR-L-5").text, "قَلَم");

      const { json } = await call(`/${id}/history`, author);
      assert.deepEqual(json.events.map(({ action }) => action).reverse(), [
        "content.created",
        "content.updated",
        "content.submitted",
        "content.rejected",
        "content.updated",
        "content.submitted",
        "content.approved",
        "content.published",
      ]);
      assert.deepEqual(json.events.at(-2).fields, ["text"]);
      // The notes are never in the audit log
      const events = await AuditEvent.find({ targetId: id }).lean();
      assert.doesNotMatch(JSON.stringify(events), /too long/);
      assert.ok(events.every(({ targetType }) => targetType === "PlacementItem"));
    });

    it("can take back what is in review, which loses its approval", async () => {
      const made = await call("", author, "POST", {
        type: "question",
        code: "AR-L-6",
        body: lettersBody(),
      });
      const { id } = made.json.item;
      await call(`/${id}/submit-review`, author, "PATCH");
      await call(`/${id}/approve`, reviewer, "PATCH", { note: "Fine" });
      const back = await call(`/${id}/withdraw`, author, "PATCH");
      assert.equal(back.json.item.status, "draft");
      assert.equal(back.json.item.approval, null);
      assert.equal((await call(`/${id}/publish`, author, "PATCH")).status, 409);
      await call(`/${id}`, author, "DELETE");
    });
  });

  describe("versions", () => {
    it("never changes a published version: an edit is a new draft", async () => {
      const published = await live("AR-W-1");
      const edit = await call(`/${published._id}`, author, "PATCH", { body: published.body });
      assert.equal(edit.status, 409);

      const draft = await newVersion("AR-W-1", (body) => (body.prompt.en = "Join the letters."));
      assert.equal(draft.version, 2);
      assert.equal(draft.status, "draft");
      assert.equal(String(draft.previousVersion), String(published._id));

      // One version worked on at a time
      const second = await call(`/${published._id}/versions`, author, "POST");
      assert.equal(second.status, 409);
      assert.equal(second.json.working.id, draft.id);

      const before = await releases();
      assert.equal((await throughReview(draft.id)).status, 200);
      assert.equal(await releases(), before + 1);
      assert.equal((await PlacementItem.findById(published._id)).status, "archived");
      assert.equal((await live("AR-W-1")).version, 2);
      // The old version is as it was
      assert.deepEqual((await PlacementItem.findById(published._id).lean()).body, published.body);
    });
  });

  describe("the whole bank", () => {
    it("refuses to publish what would break the test, and changes nothing", async () => {
      // The only spare word becomes a second hard one: a word that stayed unreadable has no spare
      const draft = await newVersion("AR-R-3", (body) => (body.difficulty = "hard"));
      const before = await releases();
      const refused = await throughReview(draft.id);
      assert.equal(refused.status, 409);
      assert.ok(refused.json.problems.length >= 1);
      for (const problem of refused.json.problems) {
        assert.equal(problem.code, "too_few");
        assert.equal(problem.difficulty, "spare");
      }
      assert.equal(await releases(), before);
      assert.equal((await PlacementItem.findById(draft.id)).status, "approved");
      assert.equal((await live("AR-R-3")).version, 1);

      const problems = await call(`/${draft.id}/problems`, author);
      assert.deepEqual(problems.json.submit, []);
      assert.equal(problems.json.publish[0].code, "too_few");
      await call(`/${draft.id}`, author, "DELETE");
    });

    it("refuses an ayah a passage reads", async () => {
      const draft = await newVersion("QC-E-1", (body) => {
        body.ayah = { surah: 113, ayah: 1 };
        // A word of 113:1
        const word = AYAT.find(({ surah, ayah }) => surah === 113 && ayah === 1).words[1].text;
        const right = body.choices.find(({ id }) => id === body.answer);
        right.ar = word;
        right.en = word;
      });
      const refused = await throughReview(draft.id);
      assert.equal(refused.status, 409);
      assert.deepEqual(
        refused.json.problems.map(({ code, codes }) => [code, codes]),
        [["shared_ayah", ["QC-E-1", "QP-FALAQ"]]],
      );
      await call(`/${draft.id}`, author, "DELETE");
    });

    it("archives a published item only when the test still works without it", async () => {
      // Three words questions, two needed: one can go, with the version being worked on
      const w2 = await live("AR-W-2");
      const working = await newVersion("AR-W-2", (body) => (body.prompt.en = "Join them."));
      const before = await releases();
      const gone = await call(`/${w2._id}`, author, "DELETE");
      assert.equal(gone.status, 200);
      assert.equal(gone.json.item.status, "archived");
      assert.equal((await PlacementItem.findById(working.id)).status, "archived");
      assert.equal(await releases(), before + 1);

      const w3 = await live("AR-W-3");
      const kept = await call(`/${w3._id}`, author, "DELETE");
      assert.equal(kept.status, 409);
      assert.equal(kept.json.problems[0].code, "too_few");
      assert.equal((await live("AR-W-3")).status, "published");
      assert.equal(await releases(), before + 1);

      const health = await call("/health", author);
      assert.deepEqual(health.json.problems, []);
    });

    it("lists the ayat to choose from, and never saves an ayah's text", async () => {
      const { json } = await call("/ayat", author);
      assert.equal(json.ayat.length, AYAT.length);
      const falaq = json.ayat.find(({ surah, ayah }) => surah === 113 && ayah === 1);
      assert.ok(falaq.words.length > 0);
      assert.deepEqual(
        falaq.usedBy.map(({ code }) => code),
        ["QP-FALAQ"],
      );
      const saved = JSON.stringify(await PlacementItem.find().lean());
      for (const { text } of AYAT) assert.ok(!saved.includes(text));
    });

    it("lists the letters a listening question can play", async () => {
      const { json } = await call("/letters", author);
      assert.equal(json.letters.length, 28);
      assert.ok(json.letters.every(({ hasAudio }) => hasAudio));
    });

    it("previews an item as the child's app gets it", async () => {
      const circle = await live("QC-E-1");
      const { json } = await call(`/${circle._id}/preview`, reviewer);
      const [shown] = json.preview;
      assert.equal(shown.code, "QC-E-1");
      assert.ok(shown.ayah.text);
      assert.ok(!("answer" in shown) && !("difficulty" in shown));

      const passage = await live("QP-IKHLAS");
      const read = await call(`/${passage._id}/preview`, reviewer);
      assert.deepEqual(
        read.json.preview.map(({ code, kind, seconds }) => [code, kind, seconds]),
        [1, 2, 3, 4].map((n) => [`QP-IKHLAS-${n}`, "read_ayah", 55]),
      );
    });
  });

  describe("a test already open", () => {
    let child;

    before(async () => {
      child = await createChild(parent.token);
      const consent = await api("/consents", {
        method: "POST",
        token: parent.token,
        body: { childId: child.id, status: "granted", policyVersion: "v1" },
      });
      assert.equal(consent.status, 201);
    });

    it("keeps the release it started with, whatever is published or archived", async () => {
      const started = await startTrack(child.id, "arabic", parent.token);
      assert.equal(started.status, 201);
      const { id, item } = started.json.placement;
      const assessment = await Assessment.findById(id).lean();
      const release = await PlacementBank.findById(assessment.placementBank).lean();
      assert.equal(release.number, await releases());

      // The open question gets another prompt and another right answer
      const pinned = await live(item.code);
      const oldAnswer = pinned.body.answer;
      const draft = await newVersion(item.code, (body) => {
        body.prompt.en = "A new prompt";
        body.answer = body.choices.find(({ id: choice }) => choice !== oldAnswer).id;
      });
      assert.equal((await throughReview(draft.id)).status, 200);

      const again = await startTrack(child.id, "arabic", parent.token);
      assert.equal(again.status, 200);
      assert.deepEqual(again.json.placement, started.json.placement);

      // Marked against the version it showed
      await answerItem(child.id, id, item.code, oldAnswer, parent.token);
      const saved = await Assessment.findById(id).lean();
      assert.equal(saved.items[0].correct, true);
      assert.equal(String(saved.placementBank), String(release._id));
    });

    it("goes on from placement_items.json when it is older than the bank's releases", async () => {
      const other = await createChild(parent.token);
      await api("/consents", {
        method: "POST",
        token: parent.token,
        body: { childId: other.id, status: "granted", policyVersion: "v1" },
      });
      const seeded = PLACEMENT.items.find(({ code }) => code === "AR-L-1");
      const order = seeded.choices.map(({ id }) => id);
      const familyId = (await mongoose.model("Child").findById(other.id)).familyId;
      const open = await Assessment.create({
        familyId,
        childId: other.id,
        domain: "arabic",
        items: [{ itemCode: "AR-L-1", answeredAt: null, choiceOrder: order }],
      });
      forgetBank();
      const resumed = await startTrack(other.id, "arabic", parent.token);
      assert.equal(resumed.status, 200);
      assert.equal(resumed.json.placement.id, String(open._id));
      assert.deepEqual(resumed.json.placement.item.prompt, seeded.prompt);
    });
  });
});

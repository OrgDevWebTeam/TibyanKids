import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Content from "../../../src/features/content/models/Content.js";
import StoryTask, { STORY_TASK_LIMITS } from "../../../src/features/tasks/models/StoryTask.js";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../../helpers/db.js";

const newId = () => new mongoose.Types.ObjectId();

const makeContent = (type, overrides = {}) =>
  Content.create({
    title: `A ${type}`,
    type,
    ageBand: "9-11",
    language: "ar",
    domain: "character",
    level: 1,
    estimatedMinutes: 10,
    createdBy: newId(),
    ...overrides,
  });

// The fields of a valid package. A test changes only what it is about.
const packageFor = (story, task, overrides = {}) => ({
  storyId: story._id,
  taskId: task._id,
  outcomes: ["The child can explain why telling the truth matters"],
  createdBy: newId(),
  ...overrides,
});

const rejectsWith = (promise, path) =>
  assert.rejects(
    promise,
    (err) => err.name === "ValidationError" && Boolean(err.errors[path]),
    `expected a validation error on ${path}`,
  );

describe("story task packages (FR-STORY-001)", () => {
  let story;
  let task;

  before(async () => {
    await connectTestDb();
    await StoryTask.init(); // the unique index must exist before the tests
  });
  after(disconnectTestDb);
  beforeEach(async () => {
    await clearTestDb();
    story = await makeContent("story");
    task = await makeContent("task");
  });

  it("saves a package as a draft, with its outcomes, vocabulary and challenge", async () => {
    const created = await StoryTask.create(
      packageFor(story, task, {
        vocabulary: [{ word: "truthful", meaning: "someone who says what is real" }],
        challenge: {
          prompt: "Your friend broke the cup. What do you do?",
          options: [{ text: "Say it was me" }, { text: "Say nothing" }],
        },
      }),
    );

    assert.equal(created.status, "draft");
    assert.equal(created.outcomes.length, 1);
    assert.equal(created.vocabulary[0].word, "truthful");
    assert.equal(created.challenge.options.length, 2);
    assert.equal(created.publishedAt, undefined);
  });

  it("a package may have no vocabulary and no challenge yet", async () => {
    const created = await StoryTask.create(packageFor(story, task));
    assert.equal(created.vocabulary.length, 0);
    assert.equal(created.challenge.options.length, 0);
  });

  it("trims the text of the outcomes", async () => {
    const created = await StoryTask.create(
      packageFor(story, task, { outcomes: ["  Be honest  "] }),
    );
    assert.equal(created.outcomes[0], "Be honest");
  });

  describe("the story and the task", () => {
    it("refuses a story that is not content of type story", async () => {
      const lesson = await makeContent("lesson");
      await rejectsWith(StoryTask.create(packageFor(lesson, task)), "storyId");
    });

    it("refuses a task that is not content of type task", async () => {
      const activity = await makeContent("activity");
      await rejectsWith(StoryTask.create(packageFor(story, activity)), "taskId");
    });

    it("refuses a story or a task that does not exist", async () => {
      await rejectsWith(StoryTask.create(packageFor({ _id: newId() }, task)), "storyId");
      await rejectsWith(StoryTask.create(packageFor(story, { _id: newId() })), "taskId");
    });

    it("always needs a story, but not a task", async () => {
      const data = packageFor(story, task);
      delete data.storyId;
      await rejectsWith(StoryTask.create(data), "storyId");

      const noTask = packageFor(story, task);
      delete noTask.taskId;
      noTask.outcomes = [];
      noTask.outcomeCompetencies = [];
      const draft = await StoryTask.create(noTask);
      assert.equal(draft.taskId, null);
      draft.status = "published";
      await draft.save();
      // With a task, it needs its outcomes too
      draft.taskId = task._id;
      await rejectsWith(draft.save(), "outcomes");
    });

    it("one story has only one package", async () => {
      await StoryTask.create(packageFor(story, task));
      const another = await makeContent("task");
      await assert.rejects(
        StoryTask.create(packageFor(story, another)),
        (err) => err.code === 11000,
      );
    });

    it("one task can serve several stories", async () => {
      const secondStory = await makeContent("story");
      await StoryTask.create(packageFor(story, task));
      await StoryTask.create(packageFor(secondStory, task));
      assert.equal(await StoryTask.countDocuments({ taskId: task._id }), 2);
    });

    it("the story cannot be changed afterwards, but the task can", async () => {
      const created = await StoryTask.create(packageFor(story, task));
      const otherStory = await makeContent("story");
      const otherTask = await makeContent("task");

      created.storyId = otherStory._id;
      created.taskId = otherTask._id;
      await created.save();

      const saved = await StoryTask.findById(created._id);
      assert.equal(String(saved.storyId), String(story._id));
      assert.equal(String(saved.taskId), String(otherTask._id));
    });

    it("a changed task must still be a task", async () => {
      const created = await StoryTask.create(packageFor(story, task));
      const lesson = await makeContent("lesson");
      created.taskId = lesson._id;
      await rejectsWith(created.save(), "taskId");
    });
  });

  describe("outcomes, vocabulary and challenge", () => {
    it("refuses too many outcomes, or an outcome that is too long", async () => {
      const many = Array.from({ length: STORY_TASK_LIMITS.outcomes + 1 }, (_, i) => `Outcome ${i}`);
      await rejectsWith(StoryTask.create(packageFor(story, task, { outcomes: many })), "outcomes");

      const long = "x".repeat(STORY_TASK_LIMITS.outcomeLength + 1);
      await rejectsWith(
        StoryTask.create(packageFor(story, task, { outcomes: [long] })),
        "outcomes.0",
      );
    });

    it("a vocabulary entry needs a word and a meaning", async () => {
      await rejectsWith(
        StoryTask.create(packageFor(story, task, { vocabulary: [{ word: "truthful" }] })),
        "vocabulary.0.meaning",
      );
      await rejectsWith(
        StoryTask.create(packageFor(story, task, { vocabulary: [{ meaning: "real" }] })),
        "vocabulary.0.word",
      );
    });

    it("refuses too much vocabulary", async () => {
      const words = Array.from({ length: STORY_TASK_LIMITS.vocabulary + 1 }, (_, i) => ({
        word: `w${i}`,
        meaning: "m",
      }));
      await rejectsWith(
        StoryTask.create(packageFor(story, task, { vocabulary: words })),
        "vocabulary",
      );
    });

    it("a challenge is a question with two to four choices", async () => {
      const challenge = (prompt, count) => ({
        prompt,
        options: Array.from({ length: count }, (_, i) => ({ text: `Choice ${i}` })),
      });

      await rejectsWith(
        StoryTask.create(packageFor(story, task, { challenge: challenge("Question?", 1) })),
        "challenge.options",
      );
      await rejectsWith(
        StoryTask.create(packageFor(story, task, { challenge: challenge("Question?", 5) })),
        "challenge.options",
      );
      await rejectsWith(
        StoryTask.create(packageFor(story, task, { challenge: challenge(undefined, 2) })),
        "challenge.prompt",
      );
      await StoryTask.create(packageFor(story, task, { challenge: challenge("Question?", 4) }));
    });
  });

  describe("status", () => {
    it("refuses a status that does not exist", async () => {
      await rejectsWith(StoryTask.create(packageFor(story, task, { status: "live" })), "status");
    });

    it("a published package gets its publication date", async () => {
      const created = await StoryTask.create(packageFor(story, task, { status: "published" }));
      assert.ok(created.publishedAt instanceof Date);
    });

    it("a published package cannot have empty outcomes", async () => {
      for (const outcomes of [[], ["   "]]) {
        await rejectsWith(
          StoryTask.create(packageFor(story, task, { status: "published", outcomes })),
          "outcomes",
        );
      }
    });

    it("needs to know who created it", async () => {
      const data = packageFor(story, task);
      delete data.createdBy;
      await rejectsWith(StoryTask.create(data), "createdBy");
    });
  });
});

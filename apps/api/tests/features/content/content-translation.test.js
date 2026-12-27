import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
// First: it sets the environment the app reads
import { startTestApp, stopTestApp, api, makeStaff } from "../../helpers/api.js";
import Content from "../../../src/features/content/models/Content.js";
import app from "../../../src/app.js";
import StoryTask from "../../../src/features/tasks/models/StoryTask.js";
import { createTranslateClient } from "../../../src/shared/clients/translateClient.js";

// The author writes one language, our own service writes the other, and the reviewer corrects both.
describe("content in two languages", () => {
  let author, reviewer;

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
  });
  after(async () => {
    app.locals.translateClient = null;
    await stopTestApp();
  });

  const translate = (body, token = author.token) =>
    api("/content/translate", { method: "POST", token, body });
  const asked = { from: "en", to: "ar", texts: ["Make your bed", "Every morning"] };

  it("gives the author's texts in the other language, in order", async () => {
    app.locals.translateClient = {
      translate: async ({ to, texts }) => texts.map((text) => `${to}:${text}`),
    };
    const res = await translate(asked);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.deepEqual(res.json.texts, ["ar:Make your bed", "ar:Every morning"]);
  });

  it("says so when the service is off or down", async () => {
    app.locals.translateClient = null;
    assert.equal((await translate(asked)).status, 503);
    app.locals.translateClient = { translate: async () => null };
    assert.equal((await translate(asked)).status, 503);
  });

  it("tells the form whether it can write one language only", async () => {
    app.locals.translateClient = null;
    const off = await api("/content/translate", { token: author.token });
    assert.deepEqual([off.status, off.json.available], [200, false]);
    app.locals.translateClient = { translate: async () => null };
    const on = await api("/content/translate", { token: author.token });
    assert.deepEqual([on.status, on.json.available], [200, true]);
    assert.equal((await api("/content/translate", { token: reviewer.token })).status, 403);
  });

  it("is only for the content team, with real texts and two languages", async () => {
    assert.equal((await translate(asked, reviewer.token)).status, 403);
    assert.equal((await translate({ ...asked, to: "en" })).status, 400);
    assert.equal((await translate({ ...asked, texts: [] })).status, 400);
    assert.equal((await translate({ ...asked, texts: [" "] })).status, 400);
    assert.equal((await translate({ ...asked, texts: ["x".repeat(501)] })).status, 400);
  });

  const words = (en, ar) => ({ en, ar });
  const create = async (body) => {
    const res = await api("/content", { method: "POST", token: author.token, body });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.content._id;
  };
  const read = (id, token = reviewer.token) => api(`/content/${id}`, { token });
  const save = (id, texts, token = reviewer.token) =>
    api(`/content/${id}/texts`, { method: "PATCH", token, body: { texts } });

  it("shows the reviewer every sentence of a lesson and saves their wording", async () => {
    const id = await create({
      title: "Kindness",
      type: "lesson",
      ageBand: "6-8",
      level: "beginner",
      domain: "character",
      arabic: { title: "لطف" },
      manners: {
        place: "school",
        situation: words("A friend falls.", "صديق يسقط."),
        goodManner: words("I help.", "أنا أساعد."),
      },
      material: {
        format: "character",
        title: words("Kindness", "لطف"),
        questions: [
          {
            code: "q1",
            prompt: words("What do you do?", "ماذا تفعل؟"),
            choices: [
              { code: "a", label: words("Help", "أساعد") },
              { code: "b", label: words("Laugh", "أضحك") },
            ],
            answer: "a",
          },
        ],
      },
    });
    assert.equal((await save(id, [{ key: "title", ...words("a", "b") }])).status, 409);
    const sent = await api(`/content/${id}/submit-review`, {
      method: "PATCH",
      token: author.token,
    });
    assert.equal(sent.status, 200, JSON.stringify(sent.json));

    const { texts } = (await read(id)).json;
    assert.deepEqual(
      texts.map(({ key }) => key),
      [
        "title",
        "manners.situation",
        "manners.goodManner",
        "question.0",
        "question.0.choice.0",
        "question.0.choice.1",
      ],
    );

    // Question 1, choice B
    const choiceB = ["question", 0, "choice", 1].join(".");
    const fixed = await save(id, [
      { key: "title", ...words("Kindness", "اللطف") },
      { key: choiceB, ...words("Laugh at them", "أضحك عليه") },
    ]);
    assert.equal(fixed.status, 200, JSON.stringify(fixed.json));
    const { content } = (await read(id)).json;
    assert.equal(content.arabic.title, "اللطف");
    assert.equal(content.material.title.ar, "اللطف");
    assert.equal(content.material.questions[0].choices[1].label.ar, "أضحك عليه");
    assert.equal(content.material.questions[0].answer, "a");

    assert.equal((await save(id, [{ key: "code", ...words("a", "b") }])).status, 400);
    assert.equal(
      (await save(id, [{ key: "title", ...words("a", "b") }], author.token)).status,
      403,
    );
  });

  it("includes a story's challenge, which is in its package", async () => {
    const story = await create({
      title: "The lost bird",
      type: "story",
      level: "beginner",
      ageBand: "6-8",
      domain: "future_skills",
      arabic: { title: "الطائر الضائع" },
      challenge: { question: "What now?" },
    });
    await Content.collection.updateOne(
      { title: "The lost bird" },
      { $set: { video: { status: "ready", fileName: "a.mp4", uploadedAt: new Date() } } },
    );
    const task = await create({
      title: "Help",
      type: "task",
      ageBand: "6-8",
      domain: "future_skills",
      taskText: "Help someone.",
      arabic: { title: "ساعد", taskText: "ساعد أحدا." },
    });
    const pkg = await api(`/stories/${story}/task`, {
      method: "PUT",
      token: author.token,
      body: {
        taskId: task,
        outcomes: ["Helps others"],
        outcomeCompetencies: ["character"],
        challenge: {
          prompt: "What now?",
          arabicPrompt: "ماذا الآن؟",
          options: [
            { text: "Help", arabicText: "أساعد" },
            { text: "Leave", arabicText: "أذهب" },
          ],
          answer: 0,
        },
      },
    });
    assert.ok([200, 201].includes(pkg.status), JSON.stringify(pkg.json));
    const sent = await api(`/stories/${story}/submit-review`, {
      method: "PATCH",
      token: author.token,
    });
    assert.equal(sent.status, 200, JSON.stringify(sent.json));

    const res = await save(story, [
      { key: "challenge", ...words("What do you do now?", "ماذا تفعل الآن؟") },
      { key: "challenge.choice.1", ...words("Walk away", "أبتعد") },
    ]);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const saved = await StoryTask.findOne({ storyId: story });
    assert.equal(saved.challenge.arabicPrompt, "ماذا تفعل الآن؟");
    assert.equal(saved.challenge.options[1].arabicText, "أبتعد");
    const { content } = (await read(story)).json;
    assert.equal(content.challenge.question, "What do you do now?");
  });
});

describe("the translation service client", () => {
  const client = (fetchFn) =>
    createTranslateClient({ baseUrl: "http://127.0.0.1:8200", timeoutMs: 1000, fetchFn });
  const asked = { from: "en", to: "ar", texts: ["One", "Two"] };
  const answers = (status, body) => async () => new Response(JSON.stringify(body), { status });

  it("sends only the texts and the languages", async () => {
    let sent;
    const texts = await client(async (url, options) => {
      sent = { url, body: JSON.parse(options.body) };
      return new Response(JSON.stringify({ texts: ["واحد", "اثنان"] }));
    }).translate(asked);
    assert.deepEqual(texts, ["واحد", "اثنان"]);
    assert.deepEqual(sent, {
      url: "http://127.0.0.1:8200/v1/translate",
      body: { source: "en", target: "ar", texts: ["One", "Two"] },
    });
  });

  it("gives null for an error, a missing text, an empty one or no answer", async () => {
    assert.equal(await client(answers(500, {})).translate(asked), null);
    assert.equal(await client(answers(200, { texts: ["واحد"] })).translate(asked), null);
    assert.equal(await client(answers(200, { texts: ["واحد", " "] })).translate(asked), null);
    const down = async () => {
      throw new TypeError("fetch failed");
    };
    assert.equal(await client(down).translate(asked), null);
  });
});

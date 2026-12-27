// Rule-based task selection (KAN-34). One test per rule of docs/adr/0008-rule-based-mission-selection.md.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  selectTask,
  toTaskInput,
  RULES_VERSION,
} from "../../../src/features/tasks/services/selectTask.js";

const task = (id, extra = {}) => ({
  id,
  ageBand: "9-11",
  domain: "character",
  level: "beginner",
  estimatedMinutes: 10,
  competencyCodes: ["CHAR-HONESTY"],
  ...extra,
});

const pick = (input) => selectTask({ ageBand: "9-11", ...input });

describe("selectTask", () => {
  describe("answer", () => {
    it("has only the content id, the rule, the competency and the rules version", () => {
      const result = pick({ tasks: [task("m1")] });
      assert.deepEqual(result, {
        contentId: "m1",
        reasonRule: "RULE_NOT_ASSESSED",
        competencyCode: "CHAR-HONESTY",
        rulesVersion: RULES_VERSION,
      });
    });

    it("is RULE_NO_TASK when nothing fits", () => {
      assert.deepEqual(pick({ tasks: [] }), {
        contentId: null,
        reasonRule: "RULE_NO_TASK",
        competencyCode: null,
        rulesVersion: RULES_VERSION,
      });
    });
  });

  describe("step 1: filter (age band, length, domain, level)", () => {
    it("never gives a task of another age band, even if nothing else fits", () => {
      const result = pick({
        tasks: [task("young", { ageBand: "6-8" }), task("old", { ageBand: "12-14" })],
      });
      assert.equal(result.reasonRule, "RULE_NO_TASK");
    });

    for (const [ageBand, max] of [
      ["6-8", 10],
      ["9-11", 15],
      ["12-14", 20],
    ]) {
      it(`keeps tasks of up to ${max} minutes for ${ageBand}`, () => {
        const tasks = [
          task("fits", { ageBand, estimatedMinutes: max }),
          task("long", { ageBand, estimatedMinutes: max + 1 }),
        ];
        assert.equal(selectTask({ ageBand, tasks }).contentId, "fits");
        assert.equal(selectTask({ ageBand, tasks: [tasks[1]] }).reasonRule, "RULE_NO_TASK");
      });
    }

    it("keeps only the requested domain", () => {
      const tasks = [
        task("char"),
        task("quran", { domain: "quran", competencyCodes: ["QURAN-MADD"] }),
      ];
      assert.equal(pick({ tasks, domain: "quran" }).contentId, "quran");
    });

    it("works at the child's level or one above in a domain with a level", () => {
      const tasks = ["beginner", "intermediate", "advanced"].map((level) =>
        task(`q-${level}`, { domain: "quran", level }),
      );
      const allowed = (level) =>
        tasks
          .filter((m) => pick({ tasks: [m], levels: { quran: level } }).contentId)
          .map((m) => m.level);
      // The child's 0-5 level read by name (src/features/content/services/contentLevels.js)
      assert.deepEqual(allowed(0), ["beginner", "intermediate"]);
      assert.deepEqual(allowed(2), ["intermediate", "advanced"]);
      assert.deepEqual(allowed(5), ["advanced"]);
    });

    it("uses the arabic level for arabic tasks", () => {
      const tasks = [
        task("a1", { domain: "arabic", level: "beginner" }),
        task("a4", { domain: "arabic", level: "advanced" }),
      ];
      assert.equal(pick({ tasks, levels: { arabic: 3 } }).contentId, "a4");
    });

    it("allows any level where the child has none, lower first", () => {
      const tasks = [task("c3", { level: "intermediate" }), task("c1", { level: "beginner" })];
      assert.equal(pick({ tasks, levels: { quran: 5 } }).contentId, "c1");
      assert.equal(
        pick({ tasks: [task("q4", { domain: "quran", level: "advanced" })] }).contentId,
        "q4",
      );
    });
  });

  describe("step 2: rank", () => {
    const tasks = [
      task("achieved", { competencyCodes: ["A"] }),
      task("practising", { competencyCodes: ["P"] }),
      task("unknown", { competencyCodes: ["U"] }),
      task("needs", { competencyCodes: ["N"] }),
      task("focus", { competencyCodes: ["F"] }),
    ];
    const competencyStatus = { A: "achieved", P: "practising", N: "needs_practice", F: "achieved" };
    const order = (focusCompetency) => {
      const seen = [];
      let left = tasks;
      while (left.length) {
        const { contentId, reasonRule, competencyCode } = pick({
          tasks: left,
          competencyStatus,
          focusCompetency,
        });
        seen.push([contentId, reasonRule, competencyCode]);
        left = left.filter((m) => m.id !== contentId);
      }
      return seen;
    };

    it("orders focus, needs practice, not assessed, practising, achieved", () => {
      assert.deepEqual(order("F"), [
        ["focus", "RULE_FOCUS", "F"],
        ["needs", "RULE_NEEDS_PRACTICE", "N"],
        ["unknown", "RULE_NOT_ASSESSED", "U"],
        ["practising", "RULE_PRACTISING", "P"],
        ["achieved", "RULE_ALL_ACHIEVED", null],
      ]);
    });

    it("treats a focus competency the child already achieved as focus (FR-AGT-004)", () => {
      assert.equal(order("F")[0][0], "focus");
    });

    it("ranks an achieved task last when there is no focus", () => {
      assert.deepEqual(order(undefined).at(-1), ["focus", "RULE_ALL_ACHIEVED", null]);
    });

    it("takes the most urgent of a task's competencies", () => {
      const both = task("both", { competencyCodes: ["P", "N"] });
      assert.deepEqual(pick({ tasks: [both], competencyStatus }).competencyCode, "N");
    });

    it("breaks ties by level, then length, then content id", () => {
      const tied = [
        task("b", { level: "intermediate" }),
        task("c", { level: "beginner", estimatedMinutes: 8 }),
        task("a", { level: "beginner", estimatedMinutes: 8 }),
        task("d", { level: "beginner", estimatedMinutes: 5 }),
      ];
      assert.equal(pick({ tasks: tied }).contentId, "d");
      assert.equal(pick({ tasks: tied.filter((m) => m.id !== "d") }).contentId, "a");
    });
  });

  describe("step 3: no repeats", () => {
    const tasks = [task("m1"), task("m2"), task("m3")];

    it("skips tasks given recently", () => {
      assert.equal(pick({ tasks, recentTaskIds: ["m1", "m2"] }).contentId, "m3");
    });

    it("repeats the one given longest ago when all were given recently", () => {
      const result = pick({ tasks, recentTaskIds: ["m2", "m1", "m3"] });
      assert.deepEqual([result.contentId, result.reasonRule], ["m3", "RULE_REPEAT"]);
    });
  });

  describe("always the same answer", () => {
    it("does not depend on the order of the tasks", () => {
      const tasks = [task("x", { level: 2 }), task("y"), task("z", { competencyCodes: ["N"] })];
      const competencyStatus = { N: "needs_practice" };
      const first = pick({ tasks, competencyStatus });
      assert.deepEqual(pick({ tasks: [...tasks].reverse(), competencyStatus }), first);
      assert.equal(first.contentId, "z");
    });

    it("does not change its inputs", () => {
      const tasks = [task("m2"), task("m1")];
      const recentTaskIds = ["m1"];
      const before = JSON.stringify({ tasks, recentTaskIds });
      pick({ tasks, recentTaskIds });
      assert.equal(JSON.stringify({ tasks, recentTaskIds }), before);
    });
  });

  describe("bad input", () => {
    it("rejects an unknown age band", () => {
      assert.throws(() => selectTask({ ageBand: "15-17", tasks: [] }), /Unknown age band/);
    });

    it("rejects an unknown competency status", () => {
      assert.throws(
        () => pick({ tasks: [], competencyStatus: { X: "mastered" } }),
        /Unknown status/,
      );
    });
  });
});

describe("toTaskInput", () => {
  it("keeps only what the rules need and turns competency ids into codes", () => {
    const content = {
      _id: "c1",
      title: "Not needed",
      description: "Not needed",
      type: "task",
      ageBand: "6-8",
      domain: "character",
      level: 2,
      estimatedMinutes: 10,
      competencies: ["id-1", "id-2", "id-unknown"],
    };
    const codeById = new Map([
      ["id-1", "CHAR-HONESTY"],
      ["id-2", "CHAR-KINDNESS"],
    ]);
    assert.deepEqual(toTaskInput(content, codeById), {
      id: "c1",
      ageBand: "6-8",
      ageBands: ["6-8"],
      domain: "character",
      level: 2,
      estimatedMinutes: 10,
      competencyCodes: ["CHAR-HONESTY", "CHAR-KINDNESS"],
    });
  });
});

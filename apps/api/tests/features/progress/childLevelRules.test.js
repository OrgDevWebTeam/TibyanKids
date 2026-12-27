import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  itemPoints,
  levelOf,
  levelView,
  startingLevel,
  trackPart,
} from "../../../src/features/progress/services/childLevel.js";
import {
  LEVELS,
  levelIndex,
  levelName,
} from "../../../src/features/content/services/contentLevels.js";

describe("the child's level (Osama, 17/12)", () => {
  it("starts at the lower placement level, by name", () => {
    assert.equal(startingLevel({}), null);
    assert.equal(startingLevel({ quranLevel: 3 }), "intermediate");
    assert.equal(startingLevel({ quranLevel: 4, arabicLevel: 2 }), "intermediate");
    assert.equal(startingLevel({ quranLevel: 0, arabicLevel: 5 }), "beginner");
    assert.equal(startingLevel({ quranLevel: 5, arabicLevel: 4 }), "advanced");
    assert.equal(levelOf({ level: "advanced", quranLevel: 1 }), "advanced");
    assert.equal(levelOf({ level: null, arabicLevel: 2 }), "intermediate");
    assert.equal(levelOf({}), "beginner");
  });

  it("reads the lessons' older numbers as names", () => {
    assert.deepEqual([1, 2, 3, 4, 5, "5"].map(levelName), [
      "beginner",
      "intermediate",
      "intermediate",
      "advanced",
      "advanced",
      "advanced",
    ]);
    assert.equal(levelName("advanced"), "advanced");
    assert.equal(levelName(6), 6); // left for validation to refuse
    assert.deepEqual(LEVELS.map(levelIndex), [0, 1, 2]);
  });

  it("gives a story its XP once finished, and a lesson each right answer's", () => {
    assert.deepEqual(itemPoints("story", {}, { finished: false, rightCodes: new Set() }), {
      xp: 0,
      xpNeeded: 15,
    });
    const lesson = { _id: "L1", material: { questions: [{ code: "a" }, { code: "b" }] } };
    const right = new Set(["L1_a"]);
    assert.deepEqual(itemPoints("faith", lesson, { finished: false, rightCodes: right }), {
      xp: 5,
      xpNeeded: 10,
    });
    assert.deepEqual(itemPoints("character", lesson, { finished: true, rightCodes: new Set() }), {
      xp: 10,
      xpNeeded: 10,
    });
  });

  it("counts a track's tasks at the level, all of them past it, none below it", () => {
    const tasks = { required: 4, points: 10, finished: 3 };
    assert.deepEqual(trackPart("intermediate", "intermediate", tasks), {
      xp: 30,
      xpNeeded: 40,
      finished: false,
    });
    assert.deepEqual(trackPart("intermediate", "advanced", tasks), {
      xp: 40,
      xpNeeded: 40,
      finished: true,
    });
    assert.equal(trackPart("intermediate", "beginner", tasks).xp, 0);
  });

  it("fills the bar to its end when every task is done, then waits for the teacher", () => {
    const parts = [
      { xp: 15, xpNeeded: 15, finished: true },
      { xp: 5, xpNeeded: 10, finished: false },
    ];
    assert.deepEqual(levelView("intermediate", parts), {
      name: "intermediate",
      xp: 20,
      xpNeeded: 25,
      complete: false,
      waitingForTeacher: false,
      last: false,
    });
    const full = [{ xp: 10, xpNeeded: 10, finished: true }];
    assert.equal(levelView("beginner", full).complete, true);
    assert.equal(levelView("beginner", full, { passed: false }).waitingForTeacher, true);
    // Nothing to do at the level yet: the child waits on it
    assert.equal(levelView("intermediate", []).complete, false);
    assert.equal(levelView("advanced", full, { passed: false }).waitingForTeacher, false);
    assert.equal(levelView("advanced", []).last, true);
  });
});

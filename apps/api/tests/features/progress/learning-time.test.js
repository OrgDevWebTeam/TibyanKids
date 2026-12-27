// The minutes of the weekly report, with fixed times (src/features/progress/services/learningTimeRules.js)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  learningTimeView,
  sittingMinutes,
} from "../../../src/features/progress/services/learningTimeRules.js";

const at = (time, day = "2026-12-06") => new Date(`${day}T${time}Z`);
const view = (more) =>
  learningTimeView({ from: "2026-12-06", timeZone: "UTC", steps: [], activities: [], ...more });

describe("the minutes of a sitting", () => {
  it("goes from a minute before the first step to the last one, in any order", () => {
    assert.equal(sittingMinutes([]), 0);
    assert.equal(sittingMinutes([at("10:00:00")]), 1);
    assert.equal(sittingMinutes([at("10:06:30"), at("10:00:00"), at("10:03:00")]), 7.5);
  });

  it("starts a new sitting after a break of more than 5 minutes", () => {
    assert.equal(sittingMinutes([at("10:00:00"), at("10:05:00")]), 6);
    assert.equal(sittingMinutes([at("10:00:00"), at("10:05:01")]), 2);
    assert.equal(sittingMinutes([at("10:00:00"), at("10:02:00"), at("18:00:00")]), 4);
  });
});

describe("the learning time of a week", () => {
  it("is the average of the days with learning, not of all 7", () => {
    const time = view({
      steps: [at("10:00:00"), at("10:04:00")],
      activities: [
        { at: at("11:00:00"), minutes: 10 },
        { at: at("09:00:00", "2026-12-08"), minutes: 20 },
      ],
    });
    assert.deepEqual([time.totalMinutes, time.learningDays, time.averageMinutes], [35, 2, 18]);
    assert.deepEqual(
      time.days.map((day) => day.minutes),
      [15, 0, 20, 0, 0, 0, 0],
    );
    assert.deepEqual([time.days[0].date, time.days[6].date], ["2026-12-06", "2026-12-12"]);
  });

  it("is 0 for a week without any", () => {
    const { days, ...rest } = view();
    assert.equal(days.length, 7);
    assert.deepEqual(rest, { totalMinutes: 0, learningDays: 0, averageMinutes: 0 });
  });

  it("puts each step on the day of the report's time zone", () => {
    // 22:30 in UTC is after midnight in Amman
    const steps = [at("22:30:00")];
    assert.equal(view({ steps }).days[0].minutes, 1);
    assert.equal(view({ steps, timeZone: "Asia/Amman" }).days[1].minutes, 1);
  });
});

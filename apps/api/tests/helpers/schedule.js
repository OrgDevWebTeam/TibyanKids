import { api } from "./api.js";
import { dayOf } from "../../src/summaries/days.js";
import config from "../../src/config/env.js";
import assert from "node:assert/strict";
export const approvalBody = () => ({ publishDate: dayOf(new Date(), config.familyTimeZone) });
export async function scheduleToday(id, reviewer) {
  const response = await api("/content/" + id + "/publication-date", {
    method: "PATCH",
    token: reviewer.token,
    body: { publishDate: dayOf(new Date(), config.familyTimeZone) },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
}

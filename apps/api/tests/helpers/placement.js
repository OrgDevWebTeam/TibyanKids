// Takes a placement test as the app does: one item at a time, the API says which
import { randomUUID } from "node:crypto";
import {
  SEED,
  findItem as findInBank,
} from "../../src/features/placement/services/placementItems.js";
import { api, apiUrl } from "./api.js";

const path = (childId) => `/children/${childId}/placement`;

export const startTrack = (childId, track, token) =>
  api(path(childId), { method: "POST", token, body: { track } });

export const answerItem = (childId, id, code, choice, token) =>
  api(`${path(childId)}/${id}/answers`, { method: "POST", token, body: { code, choice } });

/** Sends a reading. audio null with timedOut "true": the time ran out, as the app says it. */
export async function readItem(
  childId,
  id,
  code,
  token,
  {
    clientAttemptId = randomUUID(),
    audio = "audio",
    type = "audio/webm",
    timedOut,
    withoutMicrophone,
  } = {},
) {
  const form = new FormData();
  form.set("clientAttemptId", clientAttemptId);
  if (timedOut) form.set("timedOut", timedOut);
  if (withoutMicrophone) form.set("withoutMicrophone", withoutMicrophone);
  if (audio !== null) form.set("audio", new Blob([Buffer.from(audio)], { type }), "r.webm");
  const res = await fetch(apiUrl(`${path(childId)}/${id}/readings/${code}`), {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: res.status, json: await res.json() };
}

// The tests that take a placement leave the bank as seeded: release 1 is placement_items.json
const findItem = (code) => findInBank(SEED, code);

export const rightChoice = (code) => findItem(code).answer;
export const wrongChoice = (code) => {
  const item = findItem(code);
  return item.choices.find(({ id }) => id !== item.answer).id;
};

/**
 * Takes a whole track. `right(item)` says how each question is answered; readings go to the test's
 * fake AI. Returns the last response and every item the API gave.
 */
export async function takeTrack(childId, track, token, { right = () => true } = {}) {
  let res = await startTrack(childId, track, token);
  const items = [];
  while (res.json.placement?.item) {
    const { id, item } = res.json.placement;
    items.push(item);
    if (items.length > 20) throw new Error("The placement test never ends");
    if (item.choices) {
      const choice = right(item) ? rightChoice(item.code) : wrongChoice(item.code);
      res = await answerItem(childId, id, item.code, choice, token);
    } else {
      res = await readItem(childId, id, item.code, token);
    }
  }
  return { res, items };
}

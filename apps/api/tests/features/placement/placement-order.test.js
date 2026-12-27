import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, makeStaff } from "../../helpers/api.js";
import PlacementBank from "../../../src/features/placement/models/PlacementBank.js";
import PlacementItem from "../../../src/features/placement/models/PlacementItem.js";
import {
  currentBank,
  seedPlacementBank,
} from "../../../src/features/placement/services/placementBank.js";
import { bankFor } from "../../../src/features/placement/services/placementItems.js";
import { nextItem } from "../../../src/features/placement/services/placementFlow.js";

// The placement test's order and its switch (Mousa, 2026-12-27): the content admin orders the
// questions as on the Quran planet, and the test asks the first one it may in each step; a reviewer
// turns a published one off or on, as Taxonomy's switch, but never so that a step has too few.
// Synthetic data: the seed of placement_items.json.

describe("the placement test's order and switch", () => {
  let author;
  let reviewer;

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    await seedPlacementBank();
  });
  after(stopTestApp);

  const call = (path, who, method = "GET", body) =>
    api(`/placement-items${path}`, { method, token: who.token, body });
  const latest = () => PlacementBank.findOne().sort({ number: -1 }).lean();
  const live = (code) => PlacementItem.findOne({ code, status: "published" }).lean();
  const codes = (bank) => bank.items.map(({ code }) => code);
  const firstArabic = async () =>
    nextItem({ track: "arabic", asked: [] }, bankFor(await currentBank(), "arabic", "6-8", {}))
      .code;
  const turn = async (code, active, who = reviewer) =>
    call(`/${(await live(code))._id}/active`, who, "PATCH", { active });

  it("asks the first question in the content admin's order, and lists them in it", async () => {
    assert.equal(await firstArabic(), "AR-L-1");
    const order = ["AR-L-4", "AR-L-1", "QC-E-3"];
    const saved = await call("/order", author, "PUT", { codes: order });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));

    const release = await latest();
    assert.equal(release.reason, "order");
    const bank = codes(await currentBank());
    assert.deepEqual(bank.slice(0, 3), order);
    assert.equal(await firstArabic(), "AR-L-4");

    const { json } = await call("", author);
    assert.deepEqual(
      json.items.slice(0, 3).map(({ code }) => code),
      order,
    );
    assert.ok(json.items.every(({ active }) => active === true));
  });

  it("makes no release when the order does not change the bank", async () => {
    const before = (await latest()).number;
    const again = await call("/order", author, "PUT", { codes: ["AR-L-4", "AR-L-1", "QC-E-3"] });
    assert.equal(again.status, 200);
    assert.equal((await latest()).number, before);
  });

  it("refuses an order with a code twice, and lets only the content team order", async () => {
    const twice = await call("/order", author, "PUT", { codes: ["AR-L-1", "AR-L-1"] });
    assert.equal(twice.status, 400);
    assert.equal((await call("/order", reviewer, "PUT", { codes: ["AR-L-1"] })).status, 403);
  });

  it("turns a question off and on again, in its place", async () => {
    const off = await turn("AR-W-3", false);
    assert.equal(off.status, 200, JSON.stringify(off.json));
    assert.equal(off.json.item.active, false);
    assert.equal((await latest()).reason, "deactivate");
    assert.ok(!codes(await currentBank()).includes("AR-W-3"));
    // Still published, and listed as off
    assert.equal((await live("AR-W-3")).inactive, true);
    const { json } = await call("", author);
    assert.equal(json.items.find(({ code }) => code === "AR-W-3").active, false);

    const on = await turn("AR-W-3", true);
    assert.equal(on.status, 200);
    assert.equal((await latest()).reason, "activate");
    const bank = codes(await currentBank());
    assert.ok(bank.indexOf("AR-W-3") > bank.indexOf("AR-W-2"));
  });

  it("refuses to turn off a question the step cannot do without", async () => {
    // Two letters questions with choices are the least the test needs (AR-L-1 and AR-L-4)
    const before = (await latest()).number;
    const res = await turn("AR-L-1", false);
    assert.equal(res.status, 409);
    assert.ok(
      res.json.problems.some(({ code }) => code === "too_few"),
      JSON.stringify(res.json),
    );
    assert.equal((await latest()).number, before);
    assert.ok(!(await live("AR-L-1")).inactive);
  });

  it("lets only reviewers turn it, and only a published version", async () => {
    assert.equal((await turn("AR-W-3", false, author)).status, 403);
    const draft = await call(`/${(await live("AR-W-3"))._id}/versions`, author, "POST");
    assert.equal(draft.status, 201);
    const res = await call(`/${draft.json.item.id}/active`, reviewer, "PATCH", { active: false });
    assert.equal(res.status, 409);
    await call(`/${draft.json.item.id}`, author, "DELETE");
  });

  it("keeps a turned-off code off when its new version is published", async () => {
    assert.equal((await turn("AR-W-3", false)).status, 200);
    const made = await call(`/${(await live("AR-W-3"))._id}/versions`, author, "POST");
    const id = made.json.item.id;
    assert.equal((await call(`/${id}/submit-review`, author, "PATCH")).status, 200);
    assert.equal((await call(`/${id}/approve`, reviewer, "PATCH", {})).status, 200);
    assert.equal((await call(`/${id}/publish`, author, "PATCH")).status, 200);
    const published = await live("AR-W-3");
    assert.equal(String(published._id), id);
    assert.equal(published.inactive, true);
    assert.ok(!codes(await currentBank()).includes("AR-W-3"));
  });
});

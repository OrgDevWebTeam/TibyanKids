// The Revenue page where payments are only tried out: it counts the test payments and says so, and
// never adds them to real money. The other rules are in admin-revenue.test.js.
import { it, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, makeStaff, registerParent } from "../../helpers/api.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Payment from "../../../src/features/billing/models/Payment.js";
import { planFrom } from "../../../src/features/billing/services/plans.js";

process.env.PAYPAL_MODE = "mock";
await startTestApp();
after(stopTestApp);

it("counts test payments, and leaves real ones out", async () => {
  const admin = await makeStaff("platform_admin");
  const plan = planFrom({ key: "family", cycle: "monthly" });
  const paidAt = new Date();
  for (const [mode, amountCents, status] of [
    ["mock", 1900, "paid"],
    ["sandbox", 900, "paid"],
    ["mock", 700, "failed"],
    ["live", 5000, "paid"],
  ]) {
    const { _id: familyId } = await Family.findOne({ parentId: (await registerParent()).userId });
    await Payment.collection.insertOne({
      familyId,
      requestKey: mode + amountCents,
      kind: "start",
      amountCents,
      currency: "USD",
      plan,
      status,
      mode,
      paidAt,
      refundedCents: 0,
    });
  }
  const { json } = await api("/admin/revenue", { token: admin.token });
  assert.equal(json.test, true);
  assert.equal(json.hasRevenue, true);
  // 19 + 9
  assert.deepEqual(
    [json.values.revenue, json.values.payments, json.values.subscribedUsers],
    [2800, 2, 2],
  );
  assert.equal(json.points.at(-1).amount, 2800);
});

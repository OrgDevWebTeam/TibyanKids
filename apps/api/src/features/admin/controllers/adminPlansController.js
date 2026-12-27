// What the plans cost and give, for the Platform Admin (docs/contracts/admin-plans.md). A change is
// for everyone who buys from now on, and for the families that have the plan from their next payment.
import { randomBytes } from "node:crypto";
import PlanSettings, { PLAN_SETTINGS_ID } from "../../billing/models/PlanSettings.js";
import { refreshPlans, savedValues } from "../../billing/services/planSettings.js";
import {
  CURRENCY,
  FREE_KEY,
  KINDS,
  PLAN_LIMITS,
  linesWith,
} from "../../billing/services/planLines.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { asActiveAdmin } from "../services/adminUsers.js";

/** The plans as the admin edits them. */
const show = (saved) => {
  // The names of deleted plans are the API's own
  const { free, plans, custom, discounts } = savedValues(saved);
  return {
    version: saved?.version ?? 0,
    values: { free, plans, custom, discounts },
    limits: PLAN_LIMITS,
    currency: CURRENCY,
    // The lines the app writes in its own words
    kinds: KINDS,
  };
};

/** GET /admin/plans */
export async function getPlanValues(_req, res) {
  const saved = await PlanSettings.findById(PLAN_SETTINGS_ID).lean();
  res.set("Cache-Control", "no-store").json({ status: "success", ...show(saved) });
}

/** A text in both languages, for the audit log. */
const both = ({ en, ar }) => (en || ar ? `${en} / ${ar}` : "none");
/** A plan's lines in one text, for the audit log. */
const linesOf = (items) =>
  items.map(({ label, count }) => label.en + (count === null ? "" : `: ${count}`)).join(", ") ||
  "none";

/** The plans with words and lines: the free one, which always costs nothing, and the sold ones. */
const written = ({ free, plans }) => [{ key: FREE_KEY, monthlyCents: 0, ...free }, ...plans];

/** A limit in the audit log: [["limits.children", "5"], ["limits.minutes.quran", "no limit"]]. */
const limitsIn = ({ minutes, ...limits }) =>
  [
    ...Object.entries(limits),
    ...Object.entries(minutes).map(([planet, value]) => [`minutes.${planet}`, value]),
  ].map(([field, value]) => [`limits.${field}`, value === null ? "no limit" : String(value)]);

/** What an admin can read in the audit log: "Family: price", "1900". */
const describe = (values) => {
  const { name, planets, ...rates } = values.custom;
  return new Map([
    ...written(values).flatMap((plan) =>
      [
        ["name", both(plan.name)],
        ["description", both(plan.tagline)],
        ["monthlyCents", plan.monthlyCents],
        // The free plan has no price to take them off
        ["discount", plan.discount ?? 0],
        ["hidden", plan.hidden],
        ["includes", linesOf(plan.items)],
        ...limitsIn(plan.limits),
      ].map(([field, value]) => [`${plan.key}.${field}`, String(value)]),
    ),
    ["custom.name", both(name)],
    ...Object.entries(planets).flatMap(([planet, prices]) =>
      Object.entries(prices).map(([field, value]) => [`custom.${planet}.${field}`, String(value)]),
    ),
    ...Object.entries(rates).map(([field, value]) => [`custom.${field}`, String(value)]),
    ...Object.entries(values.discounts).map(([field, value]) => [
      `discounts.${field}`,
      String(value),
    ]),
  ]);
};

/** The audit events of a change: [field, before, after]. A plan is added or deleted in one. */
function changesBetween(before, after) {
  const has = ({ plans }, key) => plans.some((plan) => plan.key === key);
  const old = describe(before);
  return [
    ...before.plans
      .filter((plan) => !has(after, plan.key))
      .map((plan) => [plan.key, both(plan.name), "deleted"]),
    ...after.plans
      .filter((plan) => !has(before, plan.key))
      .map((plan) => [
        plan.key,
        "none",
        `added: ${both(plan.name)}, ${plan.monthlyCents}, ${linesOf(plan.items)}`,
      ]),
    ...[...describe(after)]
      .filter(([field, value]) => old.has(field) && old.get(field) !== value)
      .map(([field, value]) => [field, old.get(field), value]),
    // Written differently, such as only the Arabic of a line
    ...written(after)
      .filter((plan) => {
        const was = written(before).find(({ key }) => key === plan.key);
        return (
          was &&
          linesOf(was.items) === linesOf(plan.items) &&
          was.items.some(({ label }, i) => label.ar !== plan.items[i]?.label.ar)
        );
      })
      .map((plan) => [`${plan.key}.includes`, "Arabic text", "changed"]),
  ];
}

/** The values to save: new plans get a key, and the names of deleted ones are kept. */
function withKeys(values, before) {
  const known = new Set(before.plans.map((plan) => plan.key));
  const plans = values.plans.map((plan) => ({
    ...plan,
    items: linesWith(plan.items, plan.limits),
    key: plan.key ?? `plan_${randomBytes(4).toString("hex")}`,
  }));
  // Only a plan that is there now can be sent with its key
  if (values.plans.some(({ key }) => key && !known.has(key)))
    throw new AppError(400, "There is no such plan");
  const kept = new Set(plans.map((plan) => plan.key));
  const gone = before.plans.filter((plan) => !kept.has(plan.key));
  return {
    ...values,
    free: { ...values.free, items: linesWith(values.free.items, values.free.limits) },
    plans,
    deleted: [...before.deleted, ...gone.map(({ key, name, limits }) => ({ key, name, limits }))],
  };
}

/** Shortens a text to 200 characters. */
const short = (text) => (text.length > 200 ? text.slice(0, 199) + "…" : text);

/** Saves the plans, all the changes or none, with one audit event for each. */
export async function savePlanValues(req, res) {
  // A plan left out of the list is deleted: families that have it keep it as they bought it
  const { version } = req.body;
  const stale = () => new AppError(409, "The plans changed. Check them again", "stale");
  let result;
  try {
    result = await asActiveAdmin(req, async (session) => {
      const saved = await PlanSettings.findById(PLAN_SETTINGS_ID).session(session).lean();
      if ((saved?.version ?? 0) !== version) throw stale();
      const before = savedValues(saved);
      const values = withKeys(req.body.values, before);
      const changes = changesBetween(before, values);
      if (!changes.length) throw new AppError(400, "Nothing to save");
      let last;
      for (const [field, oldValue, newValue] of changes)
        last = await recordAudit({
          actor: req.user,
          action: "plans.updated",
          target: { type: "PlanSettings" },
          meta: {
            field,
            oldValue: short(oldValue),
            newValue: short(newValue),
            method: "password",
          },
          session,
        });
      const next = await PlanSettings.findOneAndUpdate(
        { _id: PLAN_SETTINGS_ID, version: { $eq: Number(version) } },
        { $set: { values, version: version + 1 } },
        { upsert: version === 0, returnDocument: "after", session },
      ).lean();
      if (!next) throw stale();
      return { next, auditId: last._id, auditedAt: last.createdAt };
    });
  } catch (error) {
    // Two admins saved the first change ever at the same moment
    if (error.code === 11000) throw stale();
    throw error;
  }
  await refreshPlans();
  const { next, ...receipt } = result;
  res.set("Cache-Control", "no-store").json({ status: "success", ...show(next), ...receipt });
}

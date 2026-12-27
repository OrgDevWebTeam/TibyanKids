// What the family's plan allows now, for the parent's pages (docs/contracts/admin-plans.md, "Limits").
// The pages offer the plans where there is nothing left. Every limit is still kept by its own route.
import Child from "../../children/models/Child.js";
import { childrenBeyond, planOfFamily } from "../../billing/services/planLimits.js";
import { nameOf } from "../../billing/services/plans.js";
import { hasSessionsLeft } from "../../teaching/controllers/bookingController.js";

/** GET /families/me/plan */
export async function getFamilyPlan(req, res) {
  const familyId = req.family._id;
  const [{ key, limits }, children] = await Promise.all([
    planOfFamily(familyId),
    Child.find({ familyId, status: { $ne: "archived" } })
      .select("familyId")
      .lean(),
  ]);
  const locked = await childrenBeyond(familyId, limits.children);
  const left = await Promise.all(
    children.map((child) => !locked.has(String(child._id)) && hasSessionsLeft(child, limits)),
  );
  const { en, ar } = nameOf(key);
  res.set("Cache-Control", "no-store").json({
    status: "success",
    plan: { key, name: { en, ar } },
    limits: {
      children: limits.children,
      oneToOne: limits.oneToOne,
      groupSessions: limits.groupSessions,
      levelUp: limits.levelUp,
      teacherReview: limits.teacherReview,
      placementTest: limits.placementTest,
    },
    canAddChild: limits.children === null || children.length < limits.children,
    // The children the plan has no place for: the ones added last
    lockedChildren: [...locked],
    // The children another weekly one-to-one session can be booked for
    canBookFor: children.filter((_, index) => left[index]).map(({ _id }) => _id),
  });
}

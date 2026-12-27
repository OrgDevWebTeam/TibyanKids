import { Router } from "express";
import { billingLimiter } from "../../../shared/middleware/rateLimiter.js";
import { withPayments } from "../services/paymentAccount.js";
import { withPlans } from "../services/planSettings.js";
import validate from "../../../shared/middleware/validate.js";
import {
  addMethodSchema,
  cancelSchema,
  changeSchema,
  couponSchema,
  detailsSchema,
  pauseSchema,
  quoteSchema,
} from "../validation/subscriptionValidation.js";
import {
  addCoupon,
  cancelPlan,
  changePlan,
  getPayments,
  getPlans,
  getQuote,
  getSubscription,
  keepPlan,
  pausePlan,
  removeCoupon,
  resumePlan,
} from "../controllers/subscriptionController.js";
import {
  checkPayment,
  finishMethod,
  makeDefault,
  removeMethod,
  saveDetails,
  startMethod,
} from "../controllers/paymentMethodController.js";

// Under /families/me/subscription: familyRoutes already checked the parent and their family
import audited from "../../../shared/middleware/audited.js";

const router = Router();
// The prices as the platform admin last saved them
router.use(withPlans, withPayments);

router.get("/", getSubscription);
router.get("/plans", getPlans);
router.get("/payments", getPayments);
router.post("/quote", validate(quoteSchema), getQuote);

router.post("/change", billingLimiter, validate(changeSchema), changePlan);
router.post("/check-payment", billingLimiter, checkPayment);
router.delete("/pending-change", keepPlan);
router.post("/coupon", billingLimiter, validate(couponSchema), addCoupon);
router.delete("/coupon", removeCoupon);
router.post("/cancel", validate(cancelSchema), cancelPlan);
router.post("/pause", validate(pauseSchema), pausePlan);
router.post("/resume", resumePlan);

router.post("/methods", billingLimiter, validate(addMethodSchema), startMethod);
router.post("/methods/finish", billingLimiter, finishMethod);
router.put(
  "/methods/:methodId/default",
  billingLimiter,
  audited("billing.default_method_changed", (req) => ({
    target: { type: "Family", id: req.family._id },
  })),
  makeDefault,
);
router.delete("/methods/:methodId", billingLimiter, removeMethod);
router.put(
  "/details",
  validate(detailsSchema),
  audited("billing.details_updated", (req) => ({ target: { type: "Family", id: req.family._id } })),
  saveDetails,
);

export default router;

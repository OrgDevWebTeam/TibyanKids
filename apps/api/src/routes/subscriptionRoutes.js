import { Router } from "express";
import { billingLimiter } from "../middlewares/rateLimiter.js";
import validate from "../middlewares/validate.js";
import {
  addMethodSchema,
  cancelSchema,
  changeSchema,
  detailsSchema,
  pauseSchema,
  quoteSchema,
} from "../validations/subscriptionValidation.js";
import {
  cancelPlan,
  changePlan,
  checkPayment,
  finishMethod,
  getPayments,
  getPlans,
  getQuote,
  getSubscription,
  keepPlan,
  makeDefault,
  pausePlan,
  removeMethod,
  resumePlan,
  saveDetails,
  startMethod,
} from "../controllers/subscriptionController.js";

// Under /families/me/subscription: familyRoutes already checked the parent and their family
const router = Router();

router.get("/", getSubscription);
router.get("/plans", getPlans);
router.get("/payments", getPayments);
router.post("/quote", validate(quoteSchema), getQuote);

router.post("/change", billingLimiter, validate(changeSchema), changePlan);
router.post("/check-payment", billingLimiter, checkPayment);
router.delete("/pending-change", keepPlan);
router.post("/cancel", validate(cancelSchema), cancelPlan);
router.post("/pause", validate(pauseSchema), pausePlan);
router.post("/resume", resumePlan);

router.post("/methods", billingLimiter, validate(addMethodSchema), startMethod);
router.post("/methods/finish", billingLimiter, finishMethod);
router.put("/methods/:methodId/default", billingLimiter, makeDefault);
router.delete("/methods/:methodId", billingLimiter, removeMethod);
router.put("/details", validate(detailsSchema), saveDetails);

export default router;

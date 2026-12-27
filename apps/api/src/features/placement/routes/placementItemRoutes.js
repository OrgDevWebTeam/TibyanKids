// The placement test's items, for the content team (docs/contracts/placement-items.md). Children never
// read these routes: they get the published bank through /children/:id/placement.
import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import validate from "../../../shared/middleware/validate.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import { REVIEWER_ROLES } from "../../content/services/reviewRules.js";
import {
  createPlacementItem,
  createPlacementItemVersion,
  updatePlacementItem,
} from "../controllers/placementItemController.js";
import {
  approvePlacementItem,
  archivePlacementItem,
  publishPlacementItem,
  rejectPlacementItem,
  savePlacementOrder,
  setPlacementItemActive,
  submitPlacementItem,
  withdrawPlacementItem,
} from "../controllers/placementItemPublishController.js";
import {
  getPlacementHealth,
  getPlacementItem,
  getPlacementItemProblems,
  listPlacementAyat,
  listPlacementItemHistory,
  listPlacementItemVersions,
  listPlacementItems,
  listPlacementLetters,
  previewPlacementItem,
} from "../controllers/placementItemListController.js";
import {
  approvePlacementItemSchema,
  createPlacementItemSchema,
  placementActiveSchema,
  placementOrderSchema,
  rejectPlacementItemSchema,
  updatePlacementItemSchema,
} from "../validation/placementItemValidation.js";

const router = Router();
router.use(apiLimiter, authenticate);

// The content team reads; content admins write; reviewers decide
const team = authorize("content_admin", "reviewer", "platform_admin");
const writers = authorize("content_admin", "platform_admin");
const reviewers = authorize(...REVIEWER_ROLES);
// Any reviewer may publish any approved version, not only one they approved themselves. Only an
// approved version can be published (placementItemController.js)
const publishers = authorize("content_admin", "platform_admin", "reviewer");

// Before "/:id", so these words are not read as an id
router.get("/", team, listPlacementItems);
router.get("/health", team, getPlacementHealth);
router.get("/ayat", team, listPlacementAyat);
router.get("/letters", team, listPlacementLetters);

router.post("/", writers, validate(createPlacementItemSchema), createPlacementItem);
// The order children get them in, as on the Quran planet (Mousa, 2026-12-27)
router.put("/order", writers, validate(placementOrderSchema), savePlacementOrder);
router.get("/:id", team, getPlacementItem);
router.get("/:id/versions", team, listPlacementItemVersions);
router.get("/:id/history", team, listPlacementItemHistory);
router.get("/:id/preview", team, previewPlacementItem);
router.get("/:id/problems", team, getPlacementItemProblems);

router.patch("/:id", writers, validate(updatePlacementItemSchema), updatePlacementItem);
router.post("/:id/versions", writers, createPlacementItemVersion);
router.patch("/:id/submit-review", writers, submitPlacementItem);
router.patch("/:id/withdraw", writers, withdrawPlacementItem);
router.patch("/:id/approve", reviewers, validate(approvePlacementItemSchema), approvePlacementItem);
router.patch("/:id/reject", reviewers, validate(rejectPlacementItemSchema), rejectPlacementItem);
router.patch("/:id/publish", publishers, publishPlacementItem);
// The reviewers' switch, as Taxonomy's (Mousa, 2026-12-27)
router.patch("/:id/active", reviewers, validate(placementActiveSchema), setPlacementItemActive);
// Delete means archive: a version is never removed
router.delete("/:id", writers, archivePlacementItem);

export default router;

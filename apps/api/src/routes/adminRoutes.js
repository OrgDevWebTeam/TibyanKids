import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import authorize from "../middlewares/authorize.js";
import { listAuditEvents, exportAuditEvents } from "../controllers/adminController.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";
import validate from "../middlewares/validate.js";
import {
  createAssignment,
  endAssignment,
  listAssignments,
} from "../controllers/teacherAssignmentController.js";
import { createAssignmentSchema } from "../validations/teacherValidation.js";
import { getAiStats } from "../controllers/aiStatsController.js";
import { listChildren } from "../controllers/adminChildrenController.js";

const router = Router();
router.use(apiLimiter);

// Platform admin only (authorization matrix: AuditEvent). A refused request is audited by authorize.
router.use(authenticate, authorize("platform_admin"));

router.get("/ai-stats", getAiStats);

// Read-only: there is no route that creates, changes or deletes an audit event.
router.get("/audit-events", listAuditEvents);
router.get("/audit-events/export", exportAuditEvents);

// Which teacher teaches which child (BE-08). Each change is audited.
router.get("/teacher-assignments", listAssignments);
router.post("/teacher-assignments", validate(createAssignmentSchema), createAssignment);
router.patch("/teacher-assignments/:id/end", endAssignment);

// The list to pick a child from for an assignment: a search is required, each one is audited
router.get("/children", listChildren);

export default router;

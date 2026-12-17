import {
  listSessions,
  sessionDetails,
  sessionRoom,
  historicalLink,
} from "../controllers/adminSessionsController.js";
import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import authorize from "../middlewares/authorize.js";
import { listAuditEvents, exportAuditEvents } from "../controllers/adminController.js";
import { apiLimiter, reauthLimiter } from "../middlewares/rateLimiter.js";
import validate from "../middlewares/validate.js";
import confirmPassword from "../middlewares/confirmPassword.js";
import {
  createAssignment,
  endAssignment,
  listAssignments,
} from "../controllers/teacherAssignmentController.js";
import { getDashboard, getShellCounts } from "../controllers/adminDashboardController.js";
import { createAssignmentSchema } from "../validations/teacherValidation.js";
import {
  changeRole,
  createUser,
  getUser,
  listUsers,
  reactivateUser,
  suspendUser,
} from "../controllers/adminUserController.js";
import {
  changeRoleSchema,
  createUserSchema,
  reactivateSchema,
  suspendSchema,
} from "../validations/adminUserValidation.js";
import { getAiStats } from "../controllers/aiStatsController.js";
import { listAdminObservations } from "../controllers/adminObservationController.js";
import { listChildren } from "../controllers/adminChildrenController.js";

const router = Router();
router.use(apiLimiter);

// Platform admin only (authorization matrix: AuditEvent). A refused request is audited by authorize.
router.use(authenticate, authorize("platform_admin"));

router.get("/sessions", listSessions);
router.get("/sessions/:id", sessionDetails);
router.post("/sessions/:id/room", sessionRoom);
router.post("/sessions/:id/links/:kind", historicalLink);
router.get("/ai-stats", getAiStats);
router.get("/observations", listAdminObservations);

// The accounts (FR-ADM-001). Each change asks for the admin's password again and is audited.
router.get("/users", listUsers);
router.post("/users", reauthLimiter, validate(createUserSchema), confirmPassword, createUser);
router.get("/users/:id", getUser);
router.patch(
  "/users/:id/role",
  reauthLimiter,
  validate(changeRoleSchema),
  confirmPassword,
  changeRole,
);
router.post(
  "/users/:id/suspend",
  reauthLimiter,
  validate(suspendSchema),
  confirmPassword,
  suspendUser,
);
router.post(
  "/users/:id/reactivate",
  reauthLimiter,
  validate(reactivateSchema),
  confirmPassword,
  reactivateUser,
);

// Read-only: there is no route that creates, changes or deletes an audit event.
router.get("/audit-events", listAuditEvents);
router.get("/audit-events/export", exportAuditEvents);

// The numbers on the admin's first page
router.get("/shell", getShellCounts);
router.get("/dashboard", getDashboard);

// Which teacher teaches which child (BE-08). Each change is audited.
router.get("/teacher-assignments", listAssignments);
router.post("/teacher-assignments", validate(createAssignmentSchema), createAssignment);
router.patch("/teacher-assignments/:id/end", endAssignment);

// The list to pick a child from for an assignment: a search is required, each one is audited
router.get("/children", listChildren);

export default router;

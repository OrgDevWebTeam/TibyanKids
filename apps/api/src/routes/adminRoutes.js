import {
  listSessions,
  sessionDetails,
  sessionParents,
  sessionRoom,
  historicalLink,
} from "../controllers/adminSessionsController.js";
import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import authorize from "../middlewares/authorize.js";
import {
  listAuditEvents,
  exportAuditEvents,
  listPaymentActivity,
} from "../controllers/adminController.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";
import validate from "../middlewares/validate.js";
import confirmAdminPassword, {
  startConfirmation,
  reauthLimiter,
} from "../middlewares/adminConfirmation.js";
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
  deactivateUser,
  resendInvite,
  getUser,
  listUsers,
  reactivateUser,
  suspendUser,
} from "../controllers/adminUserController.js";
import { exportUsers } from "../controllers/adminUserExportController.js";
import {
  changeRoleSchema,
  createUserSchema,
  exportUsersSchema,
  reactivateSchema,
  suspendSchema,
} from "../validations/adminUserValidation.js";
import { getAiStats } from "../controllers/aiStatsController.js";
import { listAdminObservations } from "../controllers/adminObservationController.js";
import { listChildren } from "../controllers/adminChildrenController.js";

import { auditExportQuery } from "../validations/adminValidation.js";
import * as flags from "../controllers/supportFlagController.js";
import * as flagInput from "../validations/supportFlagValidation.js";
import * as recovery from "../controllers/recoveryController.js";
import * as recoveryInput from "../validations/recoveryValidation.js";
import * as reports from "../controllers/operationalReportController.js";
import * as reportInput from "../validations/operationalReportValidation.js";
import * as platform from "../controllers/platformSettingsController.js";
import { searchSubscriptions } from "../controllers/adminSubscriptionsController.js";
import { searchSubscriptionsSchema } from "../validations/adminSubscriptionsValidation.js";
import { getRevenue, getRevenuePayments } from "../controllers/adminRevenueController.js";
const router = Router();
router.use(apiLimiter);

// Platform admin only (authorization matrix: AuditEvent). A refused request is audited by authorize.
router.use(authenticate, authorize("platform_admin"));
router.post("/reauthentication", startConfirmation);

router.use("/support-flags", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.get("/support-flags", flags.listFlags);
router.post("/support-flags", validate(flagInput.createFlags), flags.createFlags);
router.get("/support-flags/:id", flags.flagDetail);
router.patch("/support-flags/:id", validate(flagInput.manageFlag), flags.changeFlag("updated"));
router.post("/support-flags/:id/notes", validate(flagInput.addNote), flags.changeFlag("noted"));
router.post(
  "/support-flags/:id/resolve",
  validate(flagInput.resolveFlag),
  flags.changeFlag("resolved"),
);

// Account recovery for parents. The last step asks for the admin's password again.
router.use("/recovery", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.get("/recovery", recovery.recoveryStatus);
router.post("/recovery", validate(recoveryInput.openRecovery), recovery.openRecovery);
router.post(
  "/recovery/:id/identity",
  validate(recoveryInput.identityCheck),
  recovery.checkIdentity,
);
router.post("/recovery/:id/email", validate(recoveryInput.proposedEmail), recovery.setEmail);
router.post("/recovery/:id/stop", validate(recoveryInput.step), recovery.stopRecovery);
router.post(
  "/recovery/:id/confirm",
  reauthLimiter,
  validate(recoveryInput.confirmRecovery),
  confirmAdminPassword,
  recovery.confirmRecovery,
);

// Reports about the app. The ones about content are under /content/reports.
router.use("/reports", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.get("/reports", reports.listOperationalReports);
router.get("/reports/:id", reports.operationalReport);
router.post(
  "/reports/:id/assign",
  validate(reportInput.assignReport),
  reports.assignOperationalReport,
);
router.post(
  "/reports/:id/resolve",
  validate(reportInput.resolveReport),
  reports.closeOperationalReport("fixed"),
);
router.post(
  "/reports/:id/dismiss",
  validate(reportInput.dismissReport),
  reports.closeOperationalReport("dismissed"),
);

// Parents and their plans. Read only: a POST keeps the search out of every address.
router.post("/subscriptions/search", validate(searchSubscriptionsSchema), searchSubscriptions);

router.get("/revenue", getRevenue);
router.get("/revenue/payments", getRevenuePayments);

// The platform's settings. Only a high-risk change asks for the admin's password.
router.get("/settings", platform.getSettings);
router.post(
  "/settings",
  platform.whenHighRisk(reauthLimiter),
  platform.checkSettings,
  platform.whenHighRisk(platform.needPassword),
  platform.whenHighRisk(confirmAdminPassword),
  platform.saveSettings,
);

router.get("/sessions", listSessions);
router.get("/sessions/:id", sessionDetails);
router.get("/sessions/:id/parents", sessionParents);
router.post("/sessions/:id/room", sessionRoom);
router.post("/sessions/:id/links/:kind", historicalLink);
router.get("/ai-stats", getAiStats);
router.get("/observations", listAdminObservations);

// The accounts (FR-ADM-001). Each change asks for the admin's password again and is audited.
router.get("/users", listUsers);
router.post("/users", reauthLimiter, validate(createUserSchema), confirmAdminPassword, createUser);
router.post(
  "/users/export",
  reauthLimiter,
  validate(exportUsersSchema),
  confirmAdminPassword,
  exportUsers,
);
router.get("/users/:id", getUser);
router.post("/users/:id/invite", resendInvite);
router.patch(
  "/users/:id/role",
  reauthLimiter,
  validate(changeRoleSchema),
  confirmAdminPassword,
  changeRole,
);
router.post(
  "/users/:id/suspend",
  reauthLimiter,
  validate(suspendSchema),
  confirmAdminPassword,
  suspendUser,
);
router.post(
  "/users/:id/deactivate",
  reauthLimiter,
  validate(suspendSchema),
  confirmAdminPassword,
  deactivateUser,
);
router.post(
  "/users/:id/reactivate",
  reauthLimiter,
  validate(reactivateSchema),
  confirmAdminPassword,
  reactivateUser,
);

// Read-only: there is no route that creates, changes or deletes an audit event.
router.get("/audit-events", listAuditEvents);
router.get("/audit-events/payments", listPaymentActivity);
router.post(
  "/audit-events/export",
  reauthLimiter,
  validate(auditExportQuery),
  confirmAdminPassword,
  exportAuditEvents,
);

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

import { listSessions } from "../controllers/adminSessionsController.js";
import {
  sessionDetails,
  sessionParents,
  sessionRoom,
  historicalLink,
} from "../controllers/adminSessionDetailsController.js";
import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import {
  listAuditEvents,
  exportAuditEvents,
  listPaymentActivity,
} from "../controllers/adminController.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import validate from "../../../shared/middleware/validate.js";
import confirmAdminPassword, {
  startConfirmation,
  reauthLimiter,
} from "../../../shared/middleware/adminConfirmation.js";
import {
  createAssignment,
  endAssignment,
  listAssignments,
} from "../../teaching/controllers/teacherAssignmentController.js";
import { getDashboard, getShellCounts } from "../controllers/adminDashboardController.js";
import { createAssignmentSchema } from "../../teaching/validation/teacherValidation.js";
import { getUser, listUsers } from "../controllers/adminUserController.js";
import {
  changeRole,
  createUser,
  resendInvite,
  checkEmail,
} from "../controllers/adminStaffController.js";
import {
  deactivateUser,
  deleteUser,
  reactivateUser,
  suspendUser,
} from "../controllers/adminAccountStatusController.js";
import { exportUsers } from "../controllers/adminUserExportController.js";
import {
  changeRoleSchema,
  createUserSchema,
  exportUsersSchema,
  checkEmailSchema,
  deleteUserSchema,
  reactivateSchema,
  suspendSchema,
} from "../validation/adminUserValidation.js";
import { getAiStats } from "../controllers/aiStatsController.js";
import { listAdminObservations } from "../controllers/adminObservationController.js";
import { listChildren } from "../controllers/adminChildrenController.js";

import { auditExportQuery } from "../validation/adminValidation.js";
import * as flags from "../../children/controllers/supportFlagController.js";
import * as flagInput from "../../children/validation/supportFlagValidation.js";
import * as recovery from "../controllers/recoveryController.js";
import * as recoveryInput from "../validation/recoveryValidation.js";
import * as reports from "../controllers/operationalReportController.js";
import * as reportInput from "../validation/operationalReportValidation.js";
import * as platform from "../controllers/platformSettingsController.js";
import { withPlans } from "../../billing/services/planSettings.js";
import { withPayments } from "../../billing/services/paymentAccount.js";
import {
  checkPaymentAccount,
  getPaymentAccount,
  savePaymentAccount,
} from "../controllers/adminPaymentsController.js";
import { checkPaymentsSchema, savePaymentsSchema } from "../validation/adminPaymentsValidation.js";
import { getPlanValues, savePlanValues } from "../controllers/adminPlansController.js";
import * as coupons from "../controllers/adminCouponsController.js";
import * as subscriptions from "../controllers/adminSubscriptionsController.js";
import * as parentPlans from "../controllers/adminParentPlanController.js";
import * as couponInput from "../validation/adminCouponsValidation.js";
import * as subscriptionInput from "../validation/adminSubscriptionsValidation.js";
import {
  getRevenue,
  getRevenuePayments,
  refundRevenuePayment,
} from "../controllers/adminRevenueController.js";
import { refundSchema } from "../validation/adminRevenueValidation.js";
import * as emails from "../controllers/adminEmailsController.js";
import { testEmailLimiter } from "../../../shared/middleware/rateLimiter.js";
import {
  countNewsSchema,
  sendNewsSchema,
  testNewsSchema,
} from "../validation/adminEmailsValidation.js";
import {
  getMailSettings,
  getReadiness,
  saveMailSettings,
} from "../controllers/mailSettingsController.js";
import {
  confirmTwoStep,
  getTwoStep,
  sendTwoStepCode,
} from "../controllers/adminTwoStepController.js";
import { confirmTwoStepSchema } from "../../accounts/validation/authValidation.js";
import { mailSettingsSchema } from "../validation/mailSettingsValidation.js";
import audited from "../../../shared/middleware/audited.js";

const router = Router();
router.use(apiLimiter);

// Platform admin only (authorization matrix: AuditEvent). A refused request is audited by authorize.
router.use(authenticate, authorize("platform_admin"));
router.post("/reauthentication", startConfirmation);
// They show the plans' names, which an admin can change
router.use(
  ["/subscriptions", "/coupons", "/revenue", "/users", "/audit-events/payments"],
  withPlans,
);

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

// Parents and their plans. A POST keeps the search out of every address.
router.post(
  "/subscriptions/search",
  // Whether test payments count
  withPayments,
  validate(subscriptionInput.searchSubscriptionsSchema),
  subscriptions.searchSubscriptions,
);
router.get("/subscriptions/:id", parentPlans.getParentPlan);
router.post(
  "/subscriptions/:id/preview",
  validate(subscriptionInput.previewPlanSchema),
  parentPlans.previewParentPlan,
);
router.post(
  "/subscriptions/:id/plan",
  reauthLimiter,
  validate(subscriptionInput.setPlanSchema),
  confirmAdminPassword,
  parentPlans.setParentPlan,
);
router.post(
  "/subscriptions/:id/cancel",
  reauthLimiter,
  validate(subscriptionInput.cancelPlanSchema),
  confirmAdminPassword,
  parentPlans.cancelParentPlan,
);

// What the plans cost and give
router.get("/plans", getPlanValues);
router.post(
  "/plans",
  reauthLimiter,
  validate(subscriptionInput.savePlansSchema),
  confirmAdminPassword,
  savePlanValues,
);

// Coupons for the first payment
router.get("/coupons", withPayments, coupons.listCoupons);
router.post(
  "/coupons",
  reauthLimiter,
  validate(couponInput.createCouponSchema),
  confirmAdminPassword,
  coupons.createCoupon,
);
for (const [action, work] of [
  ["turn-off", coupons.turnOffCoupon],
  ["turn-on", coupons.turnOnCoupon],
  ["delete", coupons.deleteCoupon],
])
  router.post(
    `/coupons/:id/${action}`,
    reauthLimiter,
    validate(couponInput.couponActionSchema),
    confirmAdminPassword,
    work,
  );

// Product news, messages to chosen people, and the email about a closed account once more
router.get("/emails", emails.getEmails);
router.get("/emails/people", emails.findPeople);
router.post("/emails/news/count", validate(countNewsSchema), emails.countNews);
router.post(
  "/emails/news/test",
  testEmailLimiter,
  validate(testNewsSchema),
  audited("news.tested"),
  emails.testNews,
);
router.post(
  "/emails/news",
  reauthLimiter,
  validate(sendNewsSchema),
  confirmAdminPassword,
  emails.sendProductNews,
);
router.post("/users/:id/status-email", emails.resendStatusEmail);

// Whether the money is real decides what is counted
router.get("/revenue", withPayments, getRevenue);
router.get("/revenue/payments", withPayments, getRevenuePayments);
router.post(
  "/revenue/payments/:id/refund",
  reauthLimiter,
  validate(refundSchema),
  confirmAdminPassword,
  withPayments,
  refundRevenuePayment,
);

// The PayPal business account that gets the parents' money
router.get("/payments", getPaymentAccount);
router.post("/payments/check", validate(checkPaymentsSchema), checkPaymentAccount);
router.post(
  "/payments",
  reauthLimiter,
  validate(savePaymentsSchema),
  confirmAdminPassword,
  savePaymentAccount,
);

// The platform's settings. Only a high-risk change asks for the admin's password.
router.get("/settings", platform.getSettings);
router.get("/settings/readiness", getReadiness);
router.get("/settings/email", getMailSettings);
router.post(
  "/settings/email",
  reauthLimiter,
  validate(mailSettingsSchema),
  confirmAdminPassword,
  saveMailSettings,
);
// Before 2-step verification is turned on: does a code reach this admin?
router.get("/two-step", getTwoStep);
router.post("/two-step/code", sendTwoStepCode);
router.post("/two-step/confirm", validate(confirmTwoStepSchema), confirmTwoStep);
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
router.post("/users/check-email", validate(checkEmailSchema), checkEmail);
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
router.post(
  "/users/:id/delete",
  reauthLimiter,
  validate(deleteUserSchema),
  confirmAdminPassword,
  deleteUser,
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

import { withPayments } from "../../billing/services/paymentAccount.js";
import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import loadFamily from "../../../shared/middleware/loadFamily.js";
import validate from "../../../shared/middleware/validate.js";
import confirmGoogle from "../../../shared/middleware/confirmGoogle.js";
import confirmPassword from "../../../shared/middleware/confirmPassword.js";
import {
  apiLimiter,
  emailChangeLimiter,
  loginLimiter,
} from "../../../shared/middleware/rateLimiter.js";
import { googleLoginSchema } from "../validation/googleValidation.js";
import {
  deleteFamilySchema,
  emailChangeCodeSchema,
  emailChangeSchema,
  familyAccountSchema,
  familyNotificationsSchema,
} from "../validation/familyValidation.js";
import subscriptionRoutes from "../../billing/routes/subscriptionRoutes.js";
import {
  getFamilyTeacherProfile,
  listFamilyTeachers,
} from "../../teaching/controllers/teacherListController.js";
import { listFamilyGroupSessions } from "../../teaching/controllers/familyGroupSessionController.js";
import { getFamilyPlan } from "../controllers/familyPlanController.js";
import { exportFamilyData, deleteFamily } from "../controllers/familyDataController.js";
import {
  confirmEmailChange,
  resendEmailChange,
  startEmailChange,
} from "../controllers/emailChangeController.js";
import {
  confirmMe,
  getMyAccount,
  saveMyAccount,
  saveMyNotifications,
} from "../controllers/familySettingsController.js";
import audited, { ownAccount, ownSwitches } from "../../../shared/middleware/audited.js";

const router = Router();
router.use(apiLimiter);

// The parent's own family only: "me" is the family loadFamily finds for the signed-in parent.
// No route takes a family id, so none can reach another family (SEC-002).
router.use(authenticate, authorize("parent"), loadFamily);

// The parent's settings (FE-08): their account, and which notices they get
router.get("/me", getMyAccount);
router.patch(
  "/me",
  validate(familyAccountSchema),
  audited("account.updated", ownAccount),
  saveMyAccount,
);
router.patch(
  "/me/notifications",
  validate(familyNotificationsSchema),
  audited("account.notifications_updated", ownSwitches),
  saveMyNotifications,
);

// A new email for the account. It changes only once the code sent to the new address is typed.
// loginLimiter counts wrong passwords and codes; emailChangeLimiter counts the emails, so it comes
// after the password.
router.post(
  "/me/email",
  loginLimiter,
  validate(emailChangeSchema),
  confirmGoogle,
  (req, res, next) => (req.confirmedWithGoogle ? next() : confirmPassword(req, res, next)),
  emailChangeLimiter,
  startEmailChange,
);
router.post("/me/email/resend", emailChangeLimiter, resendEmailChange);
router.post("/me/email/confirm", loginLimiter, validate(emailChangeCodeSchema), confirmEmailChange);

// What the plan allows now, and then the plan, its payments and its PayPal accounts
router.get("/me/plan", getFamilyPlan);
router.use("/me/subscription", subscriptionRoutes);

// What a parent can look at before they have a child: the teachers with their free times, and the
// group sessions. Booking a lesson and taking a seat are a child's, under /children/:id.
router.get("/me/teachers", listFamilyTeachers);
router.get("/me/teachers/:teacherId/profile", getFamilyTeacherProfile);
router.get("/me/group-sessions", listFamilyGroupSessions);

// BE-13: all the family's data as one file. Audited (family.data_exported).
router.get("/me/export", exportFamilyData);

// BE-13: delete the account, the family and all the children's data, for good.
// loginLimiter counts wrong passwords, so the password cannot be guessed here either.
router.delete(
  "/me",
  loginLimiter,
  validate(deleteFamilySchema),
  confirmGoogle,
  withPayments,
  deleteFamily,
);

// A parent with no password leaves the child's screens with their Google account. Only refusals count
// in loginLimiter.
router.post("/me/confirm", loginLimiter, validate(googleLoginSchema), confirmGoogle, confirmMe);

export default router;

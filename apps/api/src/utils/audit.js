import AuditEvent from "../Models/AuditEvent.js";

export const AUDIT_ACTIONS = Object.freeze([
  "consent.granted",
  "consent.withdrawn",
  "role.changed",
  // A platform admin made an account for a teacher or a staff member
  "user.created",
  "user.suspended",
  "user.deactivated",
  "user.reactivated",
  // A platform admin downloaded the details or the activity of an account
  "user.data_exported",
  // A new setup code for a staff member who has no password yet
  "user.invite_resent",
  "account.email_changed",
  "account.password_changed",
  // With the code sent by email, without the old password
  "account.password_reset",
  // A Google account with the same email was joined to the account
  "account.google_linked",
  "content.created",
  "content.updated",
  "weekly_value.updated",
  "content.version_created",
  // The review: sent to a reviewer, then approved or sent back with notes
  "content.submitted",
  "content.approved",
  "content.rejected",
  "content.reviewer_changed",
  "content.published",
  "content.archived",
  // A draft removed for good by the person who made it (the content admin's Drafts)
  "content.deleted",
  // Someone reported content that is wrong or not suitable, and the team closed the report (SEC-013)
  "content.reported",
  "content.report_decided",
  "report.submitted",
  "report.decided",
  "report.assigned",
  "child.data_accessed",
  "child.pin_locked",
  // The child's own login by QR. The child has no account: its events carry the parent's id and the
  // role "child".
  "child.login_created",
  "child.signed_in",
  "child.signed_out",
  "teacher.assigned",
  "teacher.review_chosen",
  "teacher.unassigned",
  "lesson.joined",
  "session.link_accessed",
  "support_flag.created",
  "support_flag.updated",
  "support_flag.noted",
  "support_flag.resolved",
  // A platform admin helped a parent who lost access (recoveryController)
  "recovery.started",
  "recovery.identity_checked",
  "recovery.completed",
  "recovery.stopped",
  "note.decided",
  "child.level_assigned",
  "child.surah_memorized",
  "child.quran_level_confirmed",
  "child.arabic_level_confirmed",
  // The content admin's Quran plan of a checker level (src/quran/quranPlan.js)
  "quran_plan.saved",
  "quran_plan.cleared",
  // A teacher gave a child their last Quran lesson again (no longer possible; kept for old events)
  "quran_lesson.repeat_requested",
  // The content admin's Arabic plan of a level (no longer possible; kept for old events)
  "arabic_plan.saved",
  "arabic_plan.cleared",
  // The content admin arranged a planet's content (src/planets/planetOrder.js)
  "planet_order.saved",
  // The content admin's reciter file of an ayah passed its check (src/quran/referenceUploads.js)
  "reference_recitation.uploaded",
  // The content admin's Arabic letters, words and sentences (src/arabic/arabicContent.js)
  "arabic_item.saved",
  "arabic_item.deleted",
  // The content admin chose the pet's voice of an Arabic word or sentence
  "arabic_voice.approved",
  "access.denied",
  "audit.exported",
  // One for each platform setting that was changed
  "settings.updated",
  // A parent downloaded all their family's data (BE-13)
  "family.data_exported",
  // A parent deleted a child and all the child's data (BE-13)
  "child.deleted",
  // A parent deleted their account, family and all their children's data (BE-13)
  "family.deleted",
  // A teacher cancelled one of their weekly lessons with a family
  "booking.cancelled",
  // The family's plan and its saved PayPal accounts
  "billing.plan_changed",
  "billing.cancelled",
  "billing.paused",
  "billing.resumed",
  "billing.coupon_added",
  "billing.coupon_removed",
  "billing.method_added",
  "billing.method_removed",
  // A platform admin changed or cancelled a parent's plan, or what the plans cost and give
  "subscription.plan_changed",
  "subscription.cancelled",
  "plans.updated",
  // A platform admin's coupons (src/controllers/adminCouponsController.js)
  "coupon.created",
  "coupon.turned_off",
  "coupon.turned_on",
  "coupon.deleted",
  // A platform admin changed the PayPal account that gets the money. Never the keys themselves
  "payments.updated",
  "payment.refunded",
  "group_session.cancelled",
]);

export async function recordAudit({ actor, action, target, result = "success", meta, session }) {
  if (!AUDIT_ACTIONS.includes(action)) {
    throw new Error(`Unknown audit action: ${action}`);
  }

  const [event] = await AuditEvent.create(
    [
      {
        actorId: actor?._id,
        actorRole: actor?.role,
        passwordConfirmedAt: actor?.passwordConfirmedAt,
        targetType: target?.type,
        targetId: target?.id,
        action,
        result,
        meta,
      },
    ],
    { session },
  );

  return event;
}

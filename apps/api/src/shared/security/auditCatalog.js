// Every action the audit log records, by the area of the platform it belongs to and how risky it is
// (docs/contracts/admin-audit-log.md). The only place both are decided: the audit page's filters and
// the dashboard's high-risk numbers read it. The web's copy (apps/web/src/features/admin/
// audit-catalog.ts) must be the same: tests/shared/audit-catalog.test.js compares them.
//
// high:   changes who can do what, closes or deletes an account, moves money or prices, writes to
//         many people, or takes data out of the platform. Always worth a look.
// medium: touches an account's safety, a child's data, a consent, a payment that went wrong or what
//         children see.
// low:    the everyday use of the platform.
//
// Not recorded, on purpose: what a child answers, reads and earns. It is learning data, kept with the
// child and deleted with the child; this log is kept after them.
export const AUDIT_CATALOG = Object.freeze({
  security: {
    high: [
      "recovery.completed",
      // A platform admin downloaded this log
      "audit.exported",
    ],
    medium: [
      "access.denied",
      "account.sign_in_failed",
      "account.password_changed",
      "account.password_reset_requested",
      // With the code sent by email, without the old password
      "account.password_reset",
      "account.email_changed",
      // A Google account with the same email was joined to the account
      "account.google_linked",
      // A platform admin helped a parent who lost access (recoveryController)
      "recovery.started",
      "recovery.identity_checked",
      "recovery.email_proposed",
      "recovery.stopped",
    ],
    low: ["account.signed_in", "account.email_verified"],
  },
  accounts: {
    high: [
      "role.changed",
      // A platform admin made an account for a teacher or a staff member
      "user.created",
      "user.suspended",
      "user.deactivated",
      "user.reactivated",
      // A platform admin deleted an account for good, with a parent's family and children
      "user.deleted",
      // A platform admin downloaded the details or the activity of an account
      "user.data_exported",
      // A parent deleted their account, family and all their children's data (BE-13)
      "family.deleted",
    ],
    medium: [
      // A new setup code for a staff member who has no password yet
      "user.invite_resent",
      // A parent downloaded all their family's data (BE-13)
      "family.data_exported",
    ],
    low: [
      "account.registered",
      "account.updated",
      // Which emails and notices the person wants, with or without signing in
      "account.notifications_updated",
      // The email about a suspended or deactivated account, sent once more
      "user.status_emailed",
      "teacher.profile_updated",
    ],
  },
  children: {
    // A parent deleted a child and all the child's data (BE-13)
    high: ["child.deleted"],
    medium: [
      "child.data_accessed",
      "child.archived",
      "child.pin_changed",
      "child.pin_removed",
      "child.pin_locked",
      // The child's own login by QR. The child has no account: its events carry the parent's id and
      // the role "child".
      "child.login_created",
      "child.level_assigned",
      "child.quran_level_confirmed",
      "child.arabic_level_confirmed",
    ],
    low: [
      "child.created",
      "child.updated",
      "child.photo_changed",
      "child.photo_removed",
      "child.signed_in",
      "child.signed_out",
      "child.surah_memorized",
      "note.decided",
      // Recordings past their last day, deleted by the platform itself
      "recordings.expired",
      // A teacher gave a child their last Quran lesson again (no longer possible; kept for old events)
      "quran_lesson.repeat_requested",
    ],
  },
  consent: {
    high: [],
    medium: ["consent.withdrawn"],
    low: ["consent.granted"],
  },
  sessions: {
    high: [],
    medium: [
      "teacher.assigned",
      "teacher.unassigned",
      "session.link_accessed",
      "session.recording_uploaded",
      "session.recording_deleted",
      "booking.cancelled",
      "group_session.cancelled",
    ],
    low: [
      "booking.requested",
      "booking.accepted",
      "booking.declined",
      "group_session.created",
      "group_session.joined",
      "group_session.left",
      "session.link_saved",
      // The teacher sent the note and the video of a session to the parent
      "session.submitted",
      "lesson.joined",
      "message.sent",
      "teacher.review_chosen",
      "teacher.availability_updated",
    ],
  },
  content: {
    high: [],
    medium: [
      "content.published",
      "content.archived",
      // A draft removed for good by the person who made it (the content admin's Drafts)
      "content.deleted",
      "arabic_item.deleted",
      "quran_plan.cleared",
    ],
    low: [
      "content.created",
      "content.updated",
      "content.version_created",
      // The review: sent to a reviewer, then approved or sent back with notes
      "content.submitted",
      "content.approved",
      "content.rejected",
      "content.reviewer_changed",
      "weekly_value.updated",
      "competency.created",
      "competency.updated",
      // The content admin's Quran plan of a checker level (src/features/quran/services/quranPlan.js)
      "quran_plan.saved",
      // The content admin's Arabic plan of a level (no longer possible; kept for old events)
      "arabic_plan.saved",
      "arabic_plan.cleared",
      // The content admin arranged a planet's content (src/features/content/services/planetOrder.js)
      "planet_order.saved",
      // The content admin's reciter file of an ayah passed its check (src/features/quran/services/referenceUploads.js)
      "reference_recitation.uploaded",
      // The content admin's Arabic letters, words and sentences (src/features/arabic/services/arabicContent.js)
      "arabic_item.saved",
      // The content admin chose the pet's voice of an Arabic word or sentence
      "arabic_voice.approved",
    ],
  },
  payments: {
    high: [
      // A platform admin changed or cancelled a parent's plan, or what the plans cost and give
      "subscription.plan_changed",
      "subscription.cancelled",
      "plans.updated",
      // A platform admin's coupons (src/features/admin/controllers/adminCouponsController.js)
      "coupon.created",
      "coupon.turned_off",
      "coupon.turned_on",
      "coupon.deleted",
      // A platform admin changed the PayPal account that gets the money. Never the keys themselves
      "payments.updated",
      "payment.refunded",
    ],
    medium: [
      "billing.payment_failed",
      "billing.cancelled",
      "billing.plan_ended",
      "billing.method_removed",
    ],
    low: [
      // The family's plan, its payments and its ways to pay
      "billing.payment_received",
      "billing.plan_changed",
      // A payment went through with a coupon
      "coupon.used",
      "billing.paused",
      "billing.resumed",
      "billing.coupon_added",
      "billing.coupon_removed",
      "billing.method_added",
      "billing.default_method_changed",
      "billing.details_updated",
    ],
  },
  support: {
    high: [],
    medium: [
      // Someone reported content that is wrong or not suitable (SEC-013), or anything else
      "content.reported",
      "report.submitted",
      "support_flag.created",
    ],
    low: [
      "content.report_decided",
      "report.assigned",
      "report.decided",
      "support_flag.updated",
      "support_flag.noted",
      "support_flag.resolved",
    ],
  },
  platform: {
    high: [
      // One for each platform setting that was changed
      "settings.updated",
      // Product news, an offer, or a message to chosen people
      "news.sent",
    ],
    medium: [],
    low: ["news.tested"],
  },
});

export const AUDIT_CATEGORIES = Object.freeze(Object.keys(AUDIT_CATALOG));
export const AUDIT_RISKS = Object.freeze(["high", "medium", "low"]);

const ABOUT = new Map(
  AUDIT_CATEGORIES.flatMap((category) =>
    AUDIT_RISKS.flatMap((risk) =>
      AUDIT_CATALOG[category][risk].map((action) => [action, { category, risk }]),
    ),
  ),
);

export const AUDIT_ACTIONS = Object.freeze([...ABOUT.keys()]);

/** The area and risk of an action. Both null for one this version does not know. */
export const aboutAction = (action) => ABOUT.get(action) ?? { category: null, risk: null };

/** The actions of an area, a risk, or both. */
export const actionsOf = ({ category, risk }) =>
  AUDIT_ACTIONS.filter((action) => {
    const about = ABOUT.get(action);
    return (!category || about.category === category) && (!risk || about.risk === risk);
  });

// What happens all day long. Left out of the short "recent events" lists, where it would hide the rest
export const ROUTINE_ACTIONS = Object.freeze([
  "account.signed_in",
  "child.signed_in",
  "child.signed_out",
  "lesson.joined",
  "message.sent",
]);

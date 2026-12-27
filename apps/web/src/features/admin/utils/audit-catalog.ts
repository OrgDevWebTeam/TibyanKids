// Every action the audit log records, by its area of the platform and its risk. A copy of
// apps/api/src/shared/security/auditCatalog.js, which says why each is where it is. Change both: an API test
// (tests/utils/audit-catalog.test.js) fails when they differ.
export const AUDIT_CATALOG = {
  security: {
    high: ["recovery.completed", "audit.exported"],
    medium: [
      "access.denied",
      "account.sign_in_failed",
      "account.password_changed",
      "account.password_reset_requested",
      "account.password_reset",
      "account.email_changed",
      "account.google_linked",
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
      "user.created",
      "user.suspended",
      "user.deactivated",
      "user.reactivated",
      "user.deleted",
      "user.data_exported",
      "family.deleted",
    ],
    medium: ["user.invite_resent", "family.data_exported"],
    low: [
      "account.registered",
      "account.updated",
      "account.notifications_updated",
      "user.status_emailed",
      "teacher.profile_updated",
    ],
  },
  children: {
    high: ["child.deleted"],
    medium: [
      "child.data_accessed",
      "child.archived",
      "child.pin_changed",
      "child.pin_removed",
      "child.pin_locked",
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
      "recordings.expired",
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
      "content.deleted",
      "arabic_item.deleted",
      "quran_plan.cleared",
    ],
    low: [
      "content.created",
      "content.updated",
      "content.version_created",
      "content.submitted",
      "content.approved",
      "content.rejected",
      "content.reviewer_changed",
      "weekly_value.updated",
      "competency.created",
      "competency.updated",
      "quran_plan.saved",
      "arabic_plan.saved",
      "arabic_plan.cleared",
      "planet_order.saved",
      "reference_recitation.uploaded",
      "arabic_item.saved",
      "arabic_voice.approved",
    ],
  },
  payments: {
    high: [
      "subscription.plan_changed",
      "subscription.cancelled",
      "plans.updated",
      "coupon.created",
      "coupon.turned_off",
      "coupon.turned_on",
      "coupon.deleted",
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
      "billing.payment_received",
      "billing.plan_changed",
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
    medium: ["content.reported", "report.submitted", "support_flag.created"],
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
    high: ["settings.updated", "news.sent"],
    medium: [],
    low: ["news.tested"],
  },
} as const;

export type AuditCategory = keyof typeof AUDIT_CATALOG;
export const AUDIT_CATEGORIES = Object.keys(AUDIT_CATALOG) as AuditCategory[];
export const AUDIT_RISKS = ["high", "medium", "low"] as const;
export type AuditRisk = (typeof AUDIT_RISKS)[number];
type Catalog = typeof AUDIT_CATALOG;
export type AuditAction = {
  [C in AuditCategory]: Catalog[C][AuditRisk][number];
}[AuditCategory];

/** The actions of an area, a risk, or both, in the catalog's order. */
export function auditActions(only: { category?: AuditCategory; risk?: AuditRisk } = {}) {
  return AUDIT_CATEGORIES.filter(
    (category) => !only.category || category === only.category,
  ).flatMap((category) =>
    AUDIT_RISKS.filter((risk) => !only.risk || risk === only.risk).flatMap(
      (risk): readonly AuditAction[] => AUDIT_CATALOG[category][risk],
    ),
  );
}

/** The area and the risk of an action; nothing for one this version does not know. */
export function aboutAction(action: string): { category: AuditCategory; risk: AuditRisk } | null {
  for (const category of AUDIT_CATEGORIES)
    for (const risk of AUDIT_RISKS)
      if ((AUDIT_CATALOG[category][risk] as readonly string[]).includes(action))
        return { category, risk };
  return null;
}

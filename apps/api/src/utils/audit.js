import AuditEvent from "../Models/AuditEvent.js";

export const AUDIT_ACTIONS = Object.freeze([
  "consent.granted",
  "consent.withdrawn",
  "role.changed",
  "user.suspended",
  "account.email_changed",
  "account.password_changed",
  "content.created",
  "content.updated",
  "content.version_created",
  "content.published",
  "content.archived",
  "child.data_accessed",
  "child.pin_locked",
  "teacher.assigned",
  "teacher.unassigned",
  "lesson.joined",
  "note.decided",
  "child.quran_level_confirmed",
  "access.denied",
  "audit.exported",
  // A parent downloaded all their family's data (BE-13)
  "family.data_exported",
  // A parent deleted a child and all the child's data (BE-13)
  "child.deleted",
  // A parent deleted their account, family and all their children's data (BE-13)
  "family.deleted",
  // A teacher cancelled one of their weekly lessons with a family
  "booking.cancelled",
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

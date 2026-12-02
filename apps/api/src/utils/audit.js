import AuditEvent from "../Models/AuditEvent.js";

export const AUDIT_ACTIONS = Object.freeze([
  // No longer written (the consent routes were removed), kept so older audit entries stay valid
  "consent.granted",
  "consent.withdrawn",
  "role.changed",
  "user.suspended",
  "account.email_changed",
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
  "access.denied",
  "audit.exported",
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

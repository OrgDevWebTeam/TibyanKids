import AuditEvent from "../models/AuditEvent.js";
import { AUDIT_ACTIONS } from "./auditCatalog.js";

export { AUDIT_ACTIONS };

/** Writes one event. Throws when it cannot, so a change in the same transaction is undone. */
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

/** For something that already happened, or that must not stop because the log could not be written. */
export async function noteAudit(event) {
  try {
    await recordAudit(event);
  } catch (error) {
    console.error(`Failed to record audit event ${event.action}:`, error.message);
  }
}

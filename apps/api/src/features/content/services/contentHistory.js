// The audit trail of one piece of content, for the content team. It comes from the audit log, so it
// can never be changed.

// What the team did. "content.reported" is left out on purpose: its actor is a parent or a teacher,
// and the team never sees who reported (docs/contracts/content-reports.md).
export const CONTENT_HISTORY_ACTIONS = Object.freeze([
  "content.created",
  "content.updated",
  "content.version_created",
  "content.submitted",
  "content.approved",
  "content.rejected",
  "content.reviewer_changed",
  "content.published",
  "content.archived",
  "content.report_decided",
]);

/** Built field by field, so nothing else from the audit log leaves by accident. */
export function historyView({ events, versions, actors }) {
  const versionOf = new Map(versions.map(({ _id, version }) => [String(_id), version]));
  const nameOf = new Map(actors.map(({ _id, name }) => [String(_id), name]));

  return events.map((event) => ({
    id: event._id,
    action: event.action,
    at: event.createdAt,
    version: versionOf.get(String(event.targetId)) ?? null,
    // null when the account no longer exists. The role stays.
    by: nameOf.has(String(event.actorId))
      ? { id: event.actorId, name: nameOf.get(String(event.actorId)) }
      : null,
    role: event.actorRole ?? null,
    // For an edit: the names of the changed fields, never their values
    fields:
      event.action === "content.updated" && event.meta?.field ? event.meta.field.split(",") : [],
  }));
}

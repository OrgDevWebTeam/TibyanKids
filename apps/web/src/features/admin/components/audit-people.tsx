import { type ReactNode, useState } from "react";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { fill } from "@/shared/utils/session-format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { AuditEvent } from "@/features/admin/api/admin-api";

// Who did it and what it was done to, on the audit page: the name, what they are, and the whole id.

/** The whole id. A press copies it. */
function CopyId({ id }: { id: string }) {
  const t = useI18n().dict.admin.audit;
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={fill(t.copyId, { id })}
      onClick={() => {
        navigator.clipboard.writeText(id).then(
          () => setCopied(true),
          () => setCopied(false),
        );
      }}
      onBlur={() => setCopied(false)}
      className={`rounded-sm text-start font-mono text-xs leading-4 break-all text-ink-muted hover:text-primary hover:underline ${FOCUS_RING}`}
    >
      <bdi>{id}</bdi>
      <span role="status" className="block font-sans font-bold text-success">
        {copied && t.copied}
      </span>
    </button>
  );
}

/** A person's name with their role and id. */
function Someone({ name, kind, id }: { name: ReactNode; kind?: string | null; id?: string }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-0.5">
      <bdi className="text-sm leading-5 font-bold [overflow-wrap:anywhere] text-ink">{name}</bdi>
      {kind && <span className="text-sm leading-5 font-medium text-ink-muted">{kind}</span>}
      {id && <CopyId id={id} />}
    </div>
  );
}

// Written without a login: anyone can type an email or open a link
const OPEN_TO_ANYONE = [
  "account.sign_in_failed",
  "account.password_reset_requested",
  "account.password_reset",
  "account.notifications_updated",
];

/** Who did it. */
export function AuditActor({ event }: { event: AuditEvent }) {
  const t = useI18n().dict.admin.audit;
  const { actorId, actorName, actorRole, action, targetType, targetId } = event;
  const role = actorRole && ((t.roles as Record<string, string>)[actorRole] ?? actorRole);
  // A child has no account: the only id is the child's own, when the event is about them
  if (actorRole === "child")
    return <Someone name={role} id={targetType === "Child" ? targetId : undefined} />;
  if (!actorId)
    return <Someone name={role ?? (OPEN_TO_ANYONE.includes(action) ? t.notSignedIn : t.system)} />;
  return (
    <div className="flex items-start gap-2">
      {actorName && <Avatar name={actorName} letters={2} size="top" />}
      <Someone name={actorName ?? t.deletedAccount} kind={role} id={actorId} />
    </div>
  );
}

/** What or whom it was done to. */
export function AuditTarget({ event }: { event: AuditEvent }) {
  const { dict } = useI18n();
  const t = dict.admin.audit;
  const { targetType, targetId, targetName, targetRole, meta } = event;
  if (!targetType) return <Someone name={meta?.route ?? t.noTarget} />;
  const type = (t.targets as Record<string, string>)[targetType] ?? targetType;
  // The settings have no name of their own: the setting that changed says more
  const setting =
    targetType === "PlatformSettings"
      ? (dict.admin.settings.labels as Record<string, string>)[meta?.field ?? ""]
      : undefined;
  const pattern = (t.targetNames as Record<string, string>)[targetType];
  const name = targetName ? (pattern ? fill(pattern, { name: targetName }) : targetName) : setting;
  const role = targetRole && ((t.roles as Record<string, string>)[targetRole] ?? targetRole);
  return <Someone name={name ?? type} kind={name ? (role ?? type) : null} id={targetId} />;
}

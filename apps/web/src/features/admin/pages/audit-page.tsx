import { useSession } from "@/shared/session/session-store";
import { AuditWorkspace } from "@/features/admin/components/audit/audit-workspace";

/** The audit log. */
export function Component() {
  const session = useSession();
  return (
    <AuditWorkspace
      key={session.status === "signed-in" ? session.account.userId : session.status}
    />
  );
}

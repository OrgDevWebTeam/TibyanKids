import { useSession } from "@/shared/session/session-store";
import { Sessions } from "@/features/admin/components/sessions/session-list";

/** The sessions, for admins only. */
export function Component() {
  const session = useSession();
  if (
    session.status !== "signed-in" ||
    session.childLogin ||
    !session.account.roles.includes("platform_admin")
  )
    return null;
  return <Sessions key={session.account.userId} token={session.token} />;
}

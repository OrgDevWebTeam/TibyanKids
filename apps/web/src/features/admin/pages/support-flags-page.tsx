import { useSession } from "@/shared/session/session-store";
import { Flags } from "@/features/admin/components/support-flags/flag-list";

/** The support flags, for admins only. */
export function Component() {
  const session = useSession();
  if (
    session.status !== "signed-in" ||
    session.childLogin ||
    !session.account.roles.includes("platform_admin")
  )
    return null;
  return <Flags key={session.account.userId} token={session.token} self={session.account.userId} />;
}

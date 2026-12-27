import { useSession } from "@/shared/session/session-store";
import { Reports } from "@/features/admin/components/reports/report-list";

export function Component() {
  const session = useSession();
  if (
    session.status !== "signed-in" ||
    session.childLogin ||
    !session.account.roles.includes("platform_admin")
  )
    return null;
  return <Reports key={session.account.userId} token={session.token} />;
}

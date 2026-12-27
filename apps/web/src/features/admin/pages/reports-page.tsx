import { useSession } from "@/shared/session/session-store";
import { Reports } from "@/features/admin/components/reports/report-list";

// The Platform Admin's reports about the app (docs/contracts/admin-reports.md). It lists
// every report. Those about content are the Review Admin's to decide, so they are only read here.

/** The reports, for admins only. */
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

import { type Session } from "./session-store";

/** The app's route areas so far. The other staff areas come with their tasks. */
export type Area = "review" | "family" | "child-pin" | "child" | "teacher" | "admin" | "content";

/** The first page of whoever holds the device. */
type Home = "dashboard" | "teacher" | "admin" | "admin/content" | "review" | "today" | "child-pin";

/** Where a page of the app sends a visitor instead of an area's pages. */
type AreaTarget = Home | "sign-in";

/** Whether someone with this role is signed in. */
const hasRole = (
  session: Session,
  role: "reviewer" | "teacher" | "platform_admin" | "content_admin",
) => session.status === "signed-in" && session.account.roles.includes(role);

/** The first page after sign-in, by role; in a child's hands, their world or their PIN page. */
export function homeOf(session: Session): Home {
  if (session.status === "signed-in" && session.activeChild) return "today";
  if (session.status === "signed-in" && session.handedTo) return "child-pin";
  if (hasRole(session, "reviewer")) return "review";
  if (hasRole(session, "platform_admin")) return "admin";
  if (hasRole(session, "content_admin")) return "admin/content";
  return hasRole(session, "teacher") ? "teacher" : "dashboard";
}

/** Where a visitor goes instead of an area's pages, or null to stay. */
export function areaRedirect(area: Area, session: Session): AreaTarget | null {
  // This only shapes the page: the API checks every permission itself (ADR-0006)
  if (session.status !== "signed-in") return "sign-in";
  // A child signed in with the parent's QR sees only their own day, never the family's pages.
  if (session.childLogin) return area === "child" ? null : "today";
  const home = homeOf(session);
  // In a child's hands every other page sends back to them; their PIN page opens from their world too
  if (home === "today") return area === "child" || area === "child-pin" ? null : home;
  if (home === "child-pin") return area === "child-pin" ? null : home;
  // Staff pages are for their role; staff have no family, so theirs are the only ones.
  if (area === "review") return home === "review" ? null : home;
  if (area === "admin") return home === "admin" ? null : home;
  if (area === "content") return home === "admin/content" ? null : home;
  if (area === "teacher") return hasRole(session, "teacher") ? null : home;
  if (home !== "dashboard" && !session.account.roles.includes("parent")) return home;
  // The child area opens only after the child's correct PIN; without it, the parent's dashboard.
  if (area === "child" && !session.activeChild) return "dashboard";
  return null;
}

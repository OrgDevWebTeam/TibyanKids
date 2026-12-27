import { type Session } from "./session-store";

/** The app's route areas so far. The other staff areas come with their tasks. */
export type Area = "review" | "family" | "child" | "teacher" | "admin" | "content";

/** Where a page of the app sends a visitor instead of an area's pages. */
export type AreaTarget =
  "review" | "sign-in" | "dashboard" | "teacher" | "admin" | "admin/content" | "today";

const hasRole = (
  session: Session,
  role: "reviewer" | "teacher" | "platform_admin" | "content_admin",
) => session.status === "signed-in" && session.account.roles.includes(role);

/**
 * The first page after sign-in: the admin console for a platform admin (FE-14), the content
 * workspace for a content admin (tibyan v2, "content admin"), the teacher's pages for a teacher,
 * else the family dashboard.
 */
export function homeOf(
  session: Session,
): "dashboard" | "teacher" | "admin" | "admin/content" | "review" {
  if (hasRole(session, "reviewer")) return "review";
  if (hasRole(session, "platform_admin")) return "admin";
  if (hasRole(session, "content_admin")) return "admin/content";
  return hasRole(session, "teacher") ? "teacher" : "dashboard";
}

/**
 * Where a visitor goes instead of an area's pages, or null to stay. This only shapes the page:
 * the API checks every permission itself (ADR-0006).
 */
export function areaRedirect(area: Area, session: Session): AreaTarget | null {
  // A visitor without a session logs in first (G06).
  if (session.status !== "signed-in") return "sign-in";
  // A child signed in with the parent's QR sees only their own day, never the family's pages.
  if (session.childLogin) return area === "child" ? null : "today";
  const home = homeOf(session);
  // Staff pages are for their role; staff have no family, so theirs are the only ones.
  if (area === "review") return home === "review" ? null : home;
  if (area === "admin") return home === "admin" ? null : home;
  if (area === "content") return home === "admin/content" ? null : home;
  if (area === "teacher") return hasRole(session, "teacher") ? null : home;
  if (home !== "dashboard" && !session.account.roles.includes("parent")) return home;
  // The child area opens only after the child's correct PIN, which the dashboard's "Enter child
  // interface" asks for; without it, the parent's dashboard.
  if (area === "child" && !session.activeChild) return "dashboard";
  return null;
}

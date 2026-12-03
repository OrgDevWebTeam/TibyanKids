import { type Session } from "./session-store";

/** The app's route areas so far. The staff areas come with their tasks. */
export type Area = "family" | "child" | "teacher";

/** Where a page of the app sends a visitor instead of an area's pages. */
export type AreaTarget = "sign-in" | "profiles" | "dashboard" | "teacher";

const isTeacher = (session: Session) =>
  session.status === "signed-in" && session.account.roles.includes("teacher");

/** The first page after sign-in: the teacher's pages for a teacher, else the family dashboard. */
export function homeOf(session: Session): "dashboard" | "teacher" {
  return isTeacher(session) ? "teacher" : "dashboard";
}

/**
 * Where a visitor goes instead of an area's pages, or null to stay. This only shapes the page:
 * the API checks every permission itself (ADR-0006).
 */
export function areaRedirect(area: Area, session: Session): AreaTarget | null {
  // A visitor without a session logs in first (G06).
  if (session.status !== "signed-in") return "sign-in";
  // The teacher's pages are for teachers; a teacher has no family, so theirs are the only ones.
  if (area === "teacher") return isTeacher(session) ? null : "dashboard";
  if (isTeacher(session) && !session.account.roles.includes("parent")) return "teacher";
  // The child area opens only after a correct PIN on the profile picker (G08).
  if (area === "child" && !session.activeChild) return "profiles";
  return null;
}

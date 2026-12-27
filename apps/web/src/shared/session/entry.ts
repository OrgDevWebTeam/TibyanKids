import { homeOf } from "./area-access";
import { type Session, getSession, isReturningDevice } from "./session-store";

// Where the site opens when someone comes to it (the address typed, a bookmark, a reload of the
// landing page): with a session kept on this device, its home (the parent's dashboard, the
// teacher's or admin's pages, a child's day); on a device someone has signed in on before, the
// sign-in page; otherwise the landing page (Osama, 13/12). A link inside the site (the sign-in
// page's logo) still opens the landing page, until the visitor is signed in: then it opens their
// home (Osama, 14/12).

let firstPage = true;

/** Called once the first page is on screen: later loads come from inside the site. */
export function markEntered() {
  firstPage = false;
}

/** True while the first page this tab opens is loading. */
export function isEntering(): boolean {
  return firstPage;
}

/** The home of whoever is signed in; the landing page without a session. */
export function homePage(session: Session): string {
  if (session.status !== "signed-in") return "";
  return session.activeChild ? "today" : homeOf(session);
}

/** The page under a language that someone coming to the site opens: "" is the landing page. */
export function entryPage(): string {
  const session = getSession();
  if (session.status === "signed-in") return homePage(session);
  return isReturningDevice() ? "sign-in" : "";
}

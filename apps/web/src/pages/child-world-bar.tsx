import { useState } from "react";
import { getSession } from "@/lib/session/session-store";
import { ChildMenu } from "./child-menu";

/**
 * The top bar of the Child World screens (Figma "Child World · 6–8", Home nav bar and CW/Mobile
 * nav bar): the child's avatar and name in a glass pill at the start, which opens the menu with
 * the way out. Controls are 40px (in 44px tap targets) on a phone, 48 on a tablet and 56 on a
 * desktop. The level, XP, bell and language switch of the design come with their APIs.
 */
export function ChildWorldBar() {
  // The child the page opened with: logging out clears the session's child while the goodbye shows.
  const [child] = useState(() => {
    const session = getSession();
    return session.status === "signed-in" ? session.activeChild : undefined;
  });

  return (
    <header className="relative z-10 flex items-center justify-between gap-4 px-12 pt-3 pb-4 tablet:px-10 tablet:pt-[26px] desktop:px-16 desktop:pt-8">
      {child && <ChildMenu child={child} />}
    </header>
  );
}

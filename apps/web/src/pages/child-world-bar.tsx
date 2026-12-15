import { useState } from "react";
import { getSession } from "@/lib/session/session-store";
import { ChildBell } from "./child-bell";
import { ChildMenu } from "./child-menu";
import { type ChildLessonReminder } from "./use-child-lesson";

/**
 * The top bar of the Child World screens (Figma "Child World · 6–8", Home nav bar and CW/Mobile
 * nav bar): the child's avatar and name in a glass pill at the start, which opens the menu with
 * the way out. Controls are 40px (in 44px tap targets) on a phone, 48 on a tablet and 56 on a
 * desktop. The bell sits at the end; the level, XP and language switch come with their APIs.
 */
export function ChildWorldBar({ reminder }: { reminder?: ChildLessonReminder | undefined }) {
  // The child the page opened with: logging out clears the session's child while the goodbye shows.
  const [child] = useState(() => {
    const session = getSession();
    return session.status === "signed-in" ? session.activeChild : undefined;
  });

  return (
    <header className="relative z-10 flex items-center justify-between gap-4 px-12 pt-3 pb-4 tablet:px-10 tablet:pt-[26px] desktop:px-16 desktop:pt-8">
      {child && <ChildMenu child={child} />}
      {child && <ChildBell reminder={reminder} />}
    </header>
  );
}

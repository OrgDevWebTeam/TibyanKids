import { SkeletonText } from "@tibyan/ui";
import { Outlet, useMatches, useNavigation } from "react-router";
import { type Area } from "@/shared/session/area-access";
import { ChildModeBar } from "./child-mode-bar";
import { ChildBackGate } from "@/features/child/components/child-back-gate";

/** The page frame of one area. */
export function AreaShell({ area }: { area: Area }) {
  // A bare page (the lesson journey) draws its whole screen itself
  const isLoading = useNavigation().state === "loading";
  const bare = useMatches().some((match) => (match.handle as { bare?: boolean })?.bare === true);

  // In child mode, Back out of the child's pages asks for the parent's password first
  const gate = area === "child" && <ChildBackGate />;

  if (bare)
    return (
      <>
        <Outlet />
        {gate}
      </>
    );

  return (
    <div data-area={area} className="flex flex-1 flex-col">
      {area === "child" && <ChildModeBar />}
      {gate}
      <main
        aria-busy={isLoading}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6"
      >
        {isLoading ? <SkeletonText lines={4} /> : <Outlet />}
      </main>
    </div>
  );
}

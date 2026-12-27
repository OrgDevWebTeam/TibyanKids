import { useOutletContext } from "react-router";
import { type ChildDetails } from "@/features/children/children-api";
import { type ChildPhotos } from "@/features/children/child-photos";
import { type useFamilyConsent } from "@/features/consent/use-family-consent";
import { type PlanetPage } from "@/features/dashboard/dashboard-planets";
import { type FamilyPlan } from "@/features/subscription/family-plan";
import { type LiveLesson } from "./live-lesson";

/**
 * What the dashboard frame gives its pages: the children the plan has a place for (youngest first) and the one
 * chosen in the sidebar (none before the first child is added). The chosen child's id is in the
 * address (`?child=`, see `childPage`), so a page opens another child's page by its address. Also
 * the family's consent (section 15), the children's photos, and the phone's menu of children (`openChildren`, its id `menuId`).
 */
export type DashboardContext = {
  kids: ChildDetails[];
  /** All the family's children, also the ones locked because the plan has no place for them. */
  allKids: ChildDetails[];
  child?: ChildDetails;
  consent: ReturnType<typeof useFamilyConsent>;
  photos: ChildPhotos;
  /** What the family's plan allows now; undefined while it is not known. */
  plan: FamilyPlan | undefined;
  openChildren: () => void;
  /** The lessons about to start or under way, by their notice's id, at the time `now`. */
  lessonNotices: {
    lessons: ReadonlyMap<string, LiveLesson>;
    now: Date;
    /** What the last look at the inbox counted; undefined before the first one. */
    inbox?: { unread: number } | undefined;
  };
  menuId: string;
  /** A state of the page with its own planets in the design (undefined: the page's own). */
  setPlanets: (page: PlanetPage | undefined) => void;
};

export function useDashboard(): DashboardContext {
  return useOutletContext<DashboardContext>();
}

/** The chosen child's name where it must be clear whose task it is: with several children. */
export function useNameAmongSeveral(): string | undefined {
  const { kids, child } = useDashboard();
  return kids.length > 1 ? child?.name : undefined;
}

/**
 * The child chosen in the sidebar, for the pages about one child. A family without children sees
 * the frame's empty dashboard instead of these pages, so they always have one.
 */
export function useSelectedChild(): ChildDetails {
  const { child } = useDashboard();
  if (!child) throw new Error("A child page opened without a child");
  return child;
}

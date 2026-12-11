import { useOutletContext } from "react-router";
import { type ChildDetails } from "@/features/children/children-api";
import { type ChildPhotos } from "@/features/children/child-photos";
import { type useFamilyConsent } from "@/features/consent/use-family-consent";

/**
 * What the dashboard frame gives its pages: the family's children (youngest first), the one chosen
 * in the sidebar (none before the first child is added) and a way to choose one. The choice stays
 * in memory, never in the address (privacy rules). Also the family's consent (section 15), a way to
 * open its pop-up again ("Review and accept"), and the children's photos.
 */
export type DashboardContext = {
  kids: ChildDetails[];
  child?: ChildDetails;
  selectChild: (childId: string) => void;
  consent: ReturnType<typeof useFamilyConsent>;
  reviewChoice: () => void;
  photos: ChildPhotos;
};

export function useDashboard(): DashboardContext {
  return useOutletContext<DashboardContext>();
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

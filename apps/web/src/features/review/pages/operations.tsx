import { useLocation } from "react-router";
import { Taxonomy } from "@/features/review/components/taxonomy";
import { Queue } from "@/features/review/components/publish";
import { Statistics } from "@/features/review/components/statistics";
/** The page of the address: publishing, statistics or taxonomy. */
export function Component() {
  const { pathname } = useLocation();
  if (pathname.endsWith("/taxonomy")) return <Taxonomy />;
  if (pathname.endsWith("/publish")) return <Queue />;
  return <Statistics />;
}

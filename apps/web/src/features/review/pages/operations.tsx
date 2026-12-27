import { useLocation } from "react-router";
import { Taxonomy } from "@/features/review/components/taxonomy";
import { Queue } from "@/features/review/components/publish";
import { Statistics } from "@/features/review/components/statistics";
export function Component() {
  const { pathname } = useLocation();
  if (pathname.endsWith("/taxonomy")) return <Taxonomy />;
  if (pathname.endsWith("/publish")) return <Queue />;
  return <Statistics />;
}

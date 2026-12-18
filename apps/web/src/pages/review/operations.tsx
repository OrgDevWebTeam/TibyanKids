import { useLocation } from "react-router";
import { Taxonomy } from "./taxonomy";
import { Queue } from "./publish";
import { Statistics } from "./statistics";
export function Component() {
  const { pathname } = useLocation();
  if (pathname.endsWith("/taxonomy")) return <Taxonomy />;
  if (pathname.endsWith("/publish")) return <Queue />;
  return <Statistics />;
}

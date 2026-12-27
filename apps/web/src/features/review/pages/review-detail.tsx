import { useLocation, Navigate } from "react-router";
import { Detail } from "@/features/review/components/content-detail";

/** One content item to review. */
export function Component() {
  const id = (useLocation().state as { id?: string } | null)?.id;
  return id && /^[a-f0-9]{24}$/i.test(id) ? (
    <Detail key={id} id={id} />
  ) : (
    <Navigate to="../queue" replace />
  );
}

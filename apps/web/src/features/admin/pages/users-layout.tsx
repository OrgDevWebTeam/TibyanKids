import { useState } from "react";
import { NavLink, Outlet } from "react-router";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";

const tabs = ["customers", "staff"] as const;

// Keep search terms and pagination inside the workspace, out of shared URLs.
function useAssignmentFilters() {
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<"child" | "teacher">("child");
  const [page, setPage] = useState(1);
  return { search, setSearch, order, setOrder, page, setPage };
}
export type AssignmentFilters = ReturnType<typeof useAssignmentFilters>;

/** The tabs of the accounts pages. */
export function Component() {
  const t = useI18n().dict.admin.pages;
  const filters = useAssignmentFilters();
  return (
    <>
      <nav
        aria-label={t.users}
        className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface p-2"
      >
        <strong className="px-3 text-lg">{t.users}</strong>
        {tabs.map((tab) => (
          <NavLink
            key={tab}
            to={tab}
            className={({ isActive }) =>
              [
                FOCUS_RING,
                "rounded-control px-4 py-3 font-bold",
                isActive
                  ? "bg-secondary text-on-secondary"
                  : "text-ink-muted hover:bg-surface-muted",
              ].join(" ")
            }
          >
            {t[tab]}
          </NavLink>
        ))}
      </nav>
      <Outlet context={filters} />
    </>
  );
}

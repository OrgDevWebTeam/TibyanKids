import type { Dispatch, SetStateAction } from "react";
import type { Dictionary } from "@/shared/i18n/locale-data";
import { SearchIcon } from "@/shared/components/dashboard-icons";
import { Select, field } from "./controls";
import type { Data } from "./taxonomy-rules";

type TaxonomyFiltersProps = {
  t: Dictionary["reviewAdmin"];
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  data: Data | undefined;
  type: string;
  setType: Dispatch<SetStateAction<string>>;
  state: string;
  setState: Dispatch<SetStateAction<string>>;
};

/** The search and the filters. */
export function TaxonomyFilters({
  t,
  search,
  setSearch,
  data,
  type,
  setType,
  state,
  setState,
}: TaxonomyFiltersProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
      <label className="min-w-0 text-sm font-bold">
        {t.lookup}
        <span className="relative mt-1 block">
          <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            placeholder={t.nameOrCode}
            className={field + " ps-9"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </span>
      </label>
      <Select
        title={t.type}
        options={[...new Set(data?.content.map((item) => item.type))]}
        value={type}
        change={setType}
        allLabel={t.allTypes}
      />
      <Select
        title={t.state}
        options={["active", "deactivated"]}
        value={state}
        change={setState}
        allLabel={t.allStatuses}
      />
    </div>
  );
}

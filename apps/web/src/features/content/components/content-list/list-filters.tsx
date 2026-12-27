import { Button, buttonClasses } from "@tibyan/ui";
import { useEffect, useId, useRef, useState } from "react";
import {
  AGE_BANDS,
  EDITED,
  type Filters,
  LEVELS,
  STATUSES,
  filterCount,
  filtersFrom,
  ageLabel,
  listContent,
  paramsOf,
} from "@/features/content/utils/content-list";
import { SearchIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { FilterSelect } from "@/shared/components/filter-select";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { COMPETENCIES, useWords, CARD, LINK } from "./list-basics";

/** Search and the filters; on phones, search and a button that opens them in a sheet. */
export function FilterCard({
  filters,
  total,
  onChange,
  disabled = false,
}: {
  filters: Filters;
  total: number | undefined;
  onChange: (next: Filters) => void;
  disabled?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const [search, setSearch] = useState(filters.search ?? "");
  const [sheet, setSheet] = useState(false);
  const count = filterCount(filters);
  const { scope } = useWords();

  // The address changed (Clear filters, back): the field follows it.
  useEffect(() => setSearch(filters.search ?? ""), [filters.search]);

  // The search runs a moment after typing stops.
  useEffect(() => {
    const value = search.trim();
    if (value === (filters.search ?? "")) return;
    const timer = window.setTimeout(
      () => onChange({ ...filters, search: value || undefined }),
      300,
    );
    return () => window.clearTimeout(timer);
  });

  const summary =
    count > 0 && total !== undefined
      ? t.filtersOn
          .replace("{filters}", plural(locale, count, t.filtersCount))
          .replace("{results}", plural(locale, total, t.results))
      : undefined;
  // On phones the line names the filters that are on: "Story · 12–14".
  const chosen = [
    filters.kind && t.kinds[filters.kind],
    filters.age && ageLabel(filters.age, locale),
    filters.pillar && t.pillars[filters.pillar as keyof typeof t.pillars],
    filters.level && t.levels[filters.level],
    filters.status && t.statuses[filters.status],
    filters.edited && t.editedOptions[filters.edited],
  ].filter(Boolean);

  return (
    <section className={`${CARD} flex flex-col gap-4 p-4 md:p-5`}>
      <div className="flex flex-col gap-2">
        <label htmlFor="content-search" className="leading-6 font-bold text-ink">
          {t.search}
        </label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
          <input
            id="content-search"
            type="search"
            value={search}
            maxLength={100}
            disabled={disabled}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t.searchHint}
            className={`min-h-16 w-full rounded-control border-2 border-control bg-surface ps-12 pe-4 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover disabled:border-transparent disabled:bg-surface-muted ${FOCUS_RING}`}
          />
        </div>
      </div>

      <div
        className={`hidden gap-3 md:grid ${scope === "all" ? "md:grid-cols-3" : "md:grid-cols-2"}`}
      >
        <FilterFields filters={filters} onChange={onChange} disabled={disabled} />
      </div>
      {summary && (
        <div className="hidden items-center justify-between gap-4 md:flex">
          <p className="text-sm leading-5 font-medium text-ink-muted" aria-live="polite">
            {summary}
          </p>
          <button
            type="button"
            className={`${LINK} text-sm leading-5`}
            onClick={() => onChange({})}
          >
            {t.clear}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 md:hidden">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setSheet(true)}
          className={`${buttonClasses("secondary")} w-full`}
        >
          {count > 0 ? t.filtersButton.replace("{count}", formatNumber(locale, count)) : t.filters}
        </button>
        {count > 0 && (
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm leading-5 font-medium text-ink-muted">{chosen.join(" · ")}</p>
            <button
              type="button"
              className={`${LINK} text-sm leading-5`}
              onClick={() => onChange({})}
            >
              {t.clear}
            </button>
          </div>
        )}
      </div>

      {sheet && (
        <FilterSheet
          filters={filters}
          onClose={() => setSheet(false)}
          onApply={(next) => {
            setSheet(false);
            onChange(next);
          }}
        />
      )}
    </section>
  );
}

/** The filters as lists. */
function FilterFields({
  filters,
  onChange,
  disabled = false,
}: {
  filters: Filters;
  onChange: (next: Filters) => void;
  disabled?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const words = useWords();
  const kind = (
    <FilterSelect
      label={words.kind}
      any={words.anyKind}
      value={filters.kind ?? null}
      options={words.kinds.map((value) => ({ value, label: t.kinds[value] }))}
      onChange={(next) => onChange({ ...filters, kind: next ?? undefined })}
      disabled={disabled}
    />
  );
  const age = (
    <FilterSelect
      label={t.age}
      any={t.allAges}
      value={filters.age ?? null}
      options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
      onChange={(next) => onChange({ ...filters, age: next ?? undefined })}
    />
  );
  const level = (
    <FilterSelect
      label={t.level}
      any={t.allLevels}
      value={filters.level ?? null}
      options={LEVELS.map((value) => ({ value, label: t.levels[value] }))}
      onChange={(next) => onChange({ ...filters, level: next ?? undefined })}
    />
  );
  const edited = (
    <FilterSelect
      label={words.edited}
      any={t.anyTime}
      value={filters.edited ?? null}
      options={EDITED.map((value) => ({ value, label: t.editedOptions[value] }))}
      onChange={(next) => onChange({ ...filters, edited: next ?? undefined })}
      disabled={disabled}
    />
  );
  const status = (
    <FilterSelect
      label={t.status}
      any={t.allStatuses}
      value={filters.status ?? null}
      options={STATUSES.map((value) => ({ value, label: t.statuses[value] }))}
      onChange={(next) => onChange({ ...filters, status: next ?? undefined })}
    />
  );
  const competency = (
    <FilterSelect
      label={t.competency}
      any={t.allCompetencies}
      value={filters.pillar ?? null}
      options={COMPETENCIES.map((value) => ({ value, label: t.pillars[value] }))}
      onChange={(pillar) => onChange({ ...filters, pillar: pillar ?? undefined })}
    />
  );
  // Drafts: Content type and Last edited; In review: Content type and Submitted
  if (words.short) {
    return (
      <>
        {kind}
        {edited}
      </>
    );
  }
  return (
    <>
      {kind}
      {status}
      {age}
      {competency}
      {level}
      {edited}
    </>
  );
}

/**
 * Filter sheet (phones): the type as chips, then the other filters, and "Show N results", which
 * counts what the chosen filters would show before they are applied.
 */
function FilterSheet({
  filters,
  onClose,
  onApply,
}: {
  filters: Filters;
  onClose: () => void;
  onApply: (next: Filters) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState<Filters>(filters);
  const [count, setCount] = useState<number | undefined>();
  const draftKey = paramsOf(draft).toString();
  const words = useWords();
  const { scope } = words;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    setCount(undefined);
    const asked = filtersFrom(new URLSearchParams(draftKey), scope);
    void listContent(session.token, asked, 1, 1, scope).then((result) => {
      if (live && result.ok) setCount(result.data.total);
    });
    return () => {
      live = false;
    };
  }, [draftKey, scope]);

  const chip = (selected: boolean) =>
    `min-h-12 rounded-full border-2 px-4 leading-6 font-bold ${FOCUS_RING} ${
      selected
        ? "border-primary bg-secondary text-on-secondary"
        : "border-control bg-surface text-ink"
    }`;

  return (
    // The backdrop closes the sheet, as Escape does.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) ref.current?.close();
      }}
      className={[
        "fixed start-0 end-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto",
        "rounded-t-[28px] border-0 bg-surface p-0 text-ink",
        "shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent)]",
        "backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]",
      ].join(" ")}
    >
      <div className="flex flex-col gap-5 p-6">
        <span
          aria-hidden="true"
          className="-mt-3 h-1 w-12 self-center rounded-full bg-[var(--tibyan-border)]"
        />
        <h2 id={titleId} className="text-xl leading-7 font-bold">
          {t.filters}
        </h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 leading-6 font-bold text-ink">{words.kind}</legend>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={!draft.kind}
              onClick={() => setDraft({ ...draft, kind: undefined })}
              className={chip(!draft.kind)}
            >
              {words.anyKind}
            </button>
            {words.kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={draft.kind === kind}
                onClick={() => setDraft({ ...draft, kind })}
                className={chip(draft.kind === kind)}
              >
                {t.kinds[kind]}
              </button>
            ))}
          </div>
        </fieldset>
        {!words.short && (
          <div className="grid grid-cols-2 gap-3">
            <FilterSelect
              label={t.age}
              any={t.allAges}
              value={draft.age ?? null}
              options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
              onChange={(age) => setDraft({ ...draft, age: age ?? undefined })}
            />
            <FilterSelect
              label={t.level}
              any={t.allLevels}
              value={draft.level ?? null}
              options={LEVELS.map((value) => ({ value, label: t.levels[value] }))}
              onChange={(level) => setDraft({ ...draft, level: level ?? undefined })}
            />
          </div>
        )}
        {!words.short && (
          <FilterSelect
            label={t.competency}
            any={t.allCompetencies}
            value={draft.pillar ?? null}
            options={COMPETENCIES.map((value) => ({ value, label: t.pillars[value] }))}
            onChange={(pillar) => setDraft({ ...draft, pillar: pillar ?? undefined })}
          />
        )}
        {scope === "all" && (
          <FilterSelect
            label={t.status}
            any={t.allStatuses}
            value={draft.status ?? null}
            options={STATUSES.map((value) => ({ value, label: t.statuses[value] }))}
            onChange={(status) => setDraft({ ...draft, status: status ?? undefined })}
          />
        )}
        <FilterSelect
          label={words.edited}
          any={t.anyTime}
          value={draft.edited ?? null}
          options={EDITED.map((value) => ({ value, label: t.editedOptions[value] }))}
          onChange={(edited) => setDraft({ ...draft, edited: edited ?? undefined })}
        />
        <Button onClick={() => onApply(draft)} disabled={count === undefined}>
          {count === undefined ? t.loading : plural(locale, count, t.show)}
        </Button>
      </div>
    </dialog>
  );
}

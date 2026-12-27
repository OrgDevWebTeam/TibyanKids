import { buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { PAGE_SIZE } from "@/features/content/utils/content-list";
import { ChevronBackIcon, ChevronForwardIcon, PlusIcon } from "@/shared/components/dashboard-icons";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useWords, LINK } from "./list-basics";

/** Where the Quran and Arabic lessons are: they come with the app, so this list has none of them. */
export function PlanetsNote() {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.planets;
  return (
    <p className="text-sm leading-5 font-medium text-ink-muted">
      {t.note}{" "}
      <Link to={`/${locale}/admin/planets-content`} className={LINK}>
        {t.openPlanets}
      </Link>
    </p>
  );
}

/** "+ Add content": opens Add content (16 · Add content). */
export function AddContent({ className = "" }: { className?: string }) {
  const { locale } = useI18n();
  const words = useWords();
  return (
    <Link
      to={`/${locale}/admin/${words.addPath}`}
      className={`${buttonClasses("primary")} gap-2 ${className}`}
    >
      <PlusIcon className="size-5 shrink-0" />
      {words.add}
    </Link>
  );
}

/** "Showing 1–8 of 24" and the round arrows. */
export function Pager({
  page,
  pages,
  total,
  shown,
  onPage,
  locale,
}: {
  page: number;
  pages: number;
  total: number;
  shown: number;
  onPage: (page: number) => void;
  locale: "en" | "ar";
}) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.content;
  const from = (page - 1) * PAGE_SIZE + 1;
  const number = (value: number) => formatNumber(locale, value);
  const arrow = `${buttonClasses("secondary")} size-12 min-h-12 rounded-full px-0!`;

  return (
    <div className="flex items-center justify-between gap-4 border-line py-4 md:border-t md:px-4">
      <p className="text-[13px] leading-5 font-medium text-ink-muted" aria-live="polite">
        {t.showing
          .replace("{from}", number(from))
          .replace("{to}", number(from + shown - 1))
          .replace("{total}", number(total))}
      </p>
      <nav aria-label={t.pagesLabel} className="flex items-center gap-2">
        <button
          type="button"
          aria-label={t.previous}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className={arrow}
        >
          <ChevronBackIcon className="size-5" />
        </button>
        <button
          type="button"
          aria-label={t.next}
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          className={arrow}
        >
          <ChevronForwardIcon className="size-5" />
        </button>
      </nav>
    </div>
  );
}

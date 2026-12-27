import type { RefObject, ReactNode } from "react";
import { Link } from "react-router";
import { PencilIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

/** The breadcrumb sign: it turns round by itself in Arabic. */
const CRUMB_SIGN = "›";

type AddContentHeaderProps = {
  top: RefObject<HTMLDivElement | null>;
  page: { title: string; subtitle: string; crumb: string; from: string; back: string };
  saved: string | null;
  waiting: boolean;
  isStory: boolean;
  isPlan: boolean;
  actions: ReactNode;
};

/** Where the page is, its title and its buttons. */
export function AddContentHeader({
  top,
  page,
  saved,
  waiting,
  isStory,
  isPlan,
  actions,
}: AddContentHeaderProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  return (
    <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
      <header className="flex min-w-0 flex-1 flex-col gap-1">
        <nav aria-label={dict.contentAdmin.pagesLabel}>
          <ol className="flex items-center gap-1.5 text-[13px] leading-5 font-medium text-ink-muted">
            <li>
              <Link
                to={`/${locale}/admin/${page.back}`}
                className={`rounded-sm hover:text-ink ${FOCUS_RING}`}
              >
                {page.from}
              </Link>
            </li>
            <li aria-hidden="true">{CRUMB_SIGN}</li>
            <li aria-current="page">{page.crumb}</li>
          </ol>
        </nav>
        <h1 className="text-[2rem] leading-10 font-bold text-ink">{page.title}</h1>
        {saved ? (
          <p className="flex items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
            <span className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5">
              <PencilIcon className="size-3.5" />
              {waiting ? dict.contentAdmin.content.statuses.pending : t.draft}
            </span>
            {(isStory ? t.story.autosaved : t.savedAt).replace(
              "{time}",
              formatDate(locale, new Date(saved), { hour: "2-digit", minute: "2-digit" }),
            )}
          </p>
        ) : (
          <p className="text-[13px] leading-5 font-medium text-ink-muted">{page.subtitle}</p>
        )}
      </header>
      {!isPlan && <div className="hidden gap-3 md:flex">{actions}</div>}
    </div>
  );
}

import type { RefObject, ReactNode } from "react";
import { Link } from "react-router";
import type { EditorMeta } from "@/features/content/utils/story-editor";
import { PencilIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";

const CRUMB_SIGN = "›";

type EditorHeaderProps = {
  top: RefObject<HTMLDivElement | null>;
  savedTitle: string;
  status: string;
  beforeName: string;
  meta: EditorMeta;
  afterName: string;
  actions: false | ReactNode;
};

/** Where the page is, and its title. */
export function EditorHeader({
  top,
  savedTitle,
  status,
  beforeName,
  meta,
  afterName,
  actions,
}: EditorHeaderProps) {
  const { dict, locale } = useI18n();
  return (
    <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
      <header className="flex min-w-0 flex-1 flex-col gap-1">
        <nav aria-label={dict.contentAdmin.pagesLabel}>
          <ol className="flex items-center gap-1.5 text-[13px] leading-5 font-medium text-ink-muted">
            <li>
              <Link
                to={`/${locale}/admin/content`}
                className={`rounded-sm hover:text-ink ${FOCUS_RING}`}
              >
                {dict.contentAdmin.pages.content}
              </Link>
            </li>
            <li aria-hidden="true">{CRUMB_SIGN}</li>
            <li aria-current="page">{dict.contentAdmin.content.kinds.story}</li>
          </ol>
        </nav>
        <h1 className="text-[2rem] leading-10 font-bold break-words text-ink">{savedTitle}</h1>
        <p className="flex flex-wrap items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
          <span className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5">
            <PencilIcon className="size-3.5" />
            {status}
          </span>
          <span>
            {beforeName}
            {meta.updatedBy && <bdi>{meta.updatedBy}</bdi>}
            {afterName}
          </span>
        </p>
      </header>
      {actions && <div className="hidden gap-3 md:flex">{actions}</div>}
    </div>
  );
}

import { pageList } from "@/features/admin/utils/audit-format";
import { ChevronBackIcon, ChevronForwardIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Page, type empty, dash, tool } from "./account-look";

const divider = " / ";

type AccountPagesProps = {
  range: { from: number; to: number };
  data: Page;
  page: number;
  update: (values: Partial<typeof empty>) => void;
};

/** The pages of the list. */
export function AccountPages({ range, data, page, update }: AccountPagesProps) {
  const { dict, locale } = useI18n();
  const { audit } = dict.admin;
  const n = (v: number) => v.toLocaleString(locale);
  return (
    <nav aria-label={audit.pagesLabel} className="flex flex-wrap items-center gap-1 p-4">
      <bdi className="me-auto">
        {[n(range.from), n(range.to)].join("–") + divider + n(data.total)}
      </bdi>
      <button
        className={tool}
        disabled={page <= 1}
        aria-label={audit.previous}
        onClick={() => update({ page: page - 1 })}
      >
        <ChevronBackIcon className="size-4" />
      </button>
      {pageList(page, data.pages).map((p, i) =>
        p === "gap" ? (
          <span key={"gap" + i}>{dash}</span>
        ) : (
          <button
            className={tool + " aria-current:bg-secondary"}
            key={p}
            aria-current={page === p ? "page" : undefined}
            onClick={() => update({ page: p })}
          >
            {n(p)}
          </button>
        ),
      )}
      <button
        className={tool}
        disabled={page >= data.pages}
        aria-label={audit.next}
        onClick={() => update({ page: page + 1 })}
      >
        <ChevronForwardIcon className="size-4" />
      </button>
    </nav>
  );
}

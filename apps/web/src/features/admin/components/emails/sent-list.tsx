import { useId } from "react";
import { leftOut, outcomeOf, type SentNews } from "@/features/admin/utils/emails";
import { fill } from "@/shared/utils/auth-rules";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { DOT, PANEL, LINK, LOOKS } from "./email-look";

/** The news that was sent. */
export function SentList({ news, onRefresh }: { news: SentNews[]; onRefresh: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.emails.sent;
  const a = dict.admin.emails.audience;
  const id = useId();
  const n = (value: number) => formatNumber(locale, value);
  return (
    <section aria-labelledby={id} className={PANEL}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-extrabold">
          {t.title}
        </h2>
        {news.length > 0 && (
          <button type="button" className={LINK} onClick={onRefresh}>
            {t.refresh}
          </button>
        )}
      </div>
      <p className="text-sm text-ink-muted">{t.help}</p>
      {news.length === 0 ? (
        <p className="text-ink-muted">{t.empty}</p>
      ) : (
        <ul aria-labelledby={id} className="divide-y divide-line">
          {news.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <div className="min-w-0 grow">
                <p className="font-bold [overflow-wrap:anywhere] text-ink">
                  <bdi>{item.subject}</bdi>
                </p>
                <p className="text-sm text-ink-muted">
                  {formatDate(locale, new Date(item.createdAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                  {DOT}
                  {item.kind === "news"
                    ? a.kinds.news +
                      DOT +
                      (item.audience === "all" ? t.newsReaders : a.tos[item.audience])
                    : a.kinds[item.kind] +
                      (item.kind === "offer" ? DOT + a.tos[item.audience] : "")}
                  {item.coupon && (
                    <>
                      {DOT}
                      <bdi>{item.coupon}</bdi>
                    </>
                  )}
                </p>
              </div>
              <p className="text-sm text-ink">
                {fill(t.count, { sent: n(item.sent), total: n(item.total) })}
                {item.failed > 0 && (
                  <span className="block text-danger">
                    {fill(t.failed, { count: n(item.failed) })}
                  </span>
                )}
                {leftOut(item) > 0 && (
                  <span className="block text-ink-muted">
                    {fill(t.leftOut, { count: n(leftOut(item)) })}
                  </span>
                )}
              </p>
              <span
                className={`rounded-full px-3 py-1 text-xs leading-5 font-bold ${LOOKS[outcomeOf(item)]}`}
              >
                {t.states[outcomeOf(item)]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

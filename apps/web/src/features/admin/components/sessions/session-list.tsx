import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { field } from "@/features/admin/components/customer-actions";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { InboxIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  path,
  tones,
  type Item,
  type Page,
  type Detail,
  empty,
  size,
  dot,
  slash,
  dash,
  panel,
  link,
  useData,
  Badge,
  Pager,
  ChildrenCount,
  showParents,
  Parents,
  SessionLink,
} from "./session-parts";

export function Sessions({ token }: { token: string }) {
  const { dict, locale } = useI18n();
  const { sessionMonitor: t, pages, customers, audit, staffModule } = dict.admin;
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const id =
    typeof state?.sessionKey === "string" &&
    /^[a-f0-9]{24}(_\d{4}-\d{2}-\d{2})?$/.test(state.sessionKey)
      ? state.sessionKey
      : "";
  const [filters, apply] = useState(empty);
  const { teacher, title, state: status, page } = filters;
  const params = new URLSearchParams({ page: String(page), limit: String(size) });
  if (teacher.trim()) params.set("teacher", teacher.trim());
  if (title.trim()) params.set("title", title.trim());
  if (status) params.set("state", status);
  const { data, retry } = useData<Page>(id ? "" : path + "?" + params, token);
  const detail = useData<Detail>(id ? path + "/" + id : "", token);
  const row = detail.data?.session;
  const n = (value: number) => value.toLocaleString(locale);
  const date = (value: string) =>
    new Date(value).toLocaleString(locale, {
      timeZone: id ? detail.data?.timeZone : data?.timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  const chips = [teacher.trim(), title.trim(), status ? t[status as Item["state"]] : ""].filter(
    Boolean,
  );
  const error = (again: () => void) => (
    <AlertBanner tone="danger">
      <strong>{t.error}</strong>
      <button className={"ms-3 " + link} onClick={again}>
        {audit.retry}
      </button>
    </AlertBanner>
  );
  const clear = (
    <button className={link} onClick={() => apply(empty)}>
      {customers.clear}
    </button>
  );
  if (id)
    return (
      <>
        <PageTitle title={t.details} />
        <div>
          <button className={link} onClick={() => void navigate(-1)}>
            {pages.sessions}
          </button>
          {row && (
            <bdi>
              {dot}
              {row.title ?? t.unknown}
            </bdi>
          )}
        </div>
        {detail.data === null ? (
          error(detail.retry)
        ) : !row ? (
          <Skeleton className="h-64" />
        ) : (
          <>
            <header className="space-y-2">
              <h1 className="text-[2rem] font-bold break-words">
                <bdi>{row.title ?? t.unknown}</bdi>
              </h1>
              <Badge row={row} />
              {dot}
              {t[row.type]}
              {dot}
              {t.children} {n(row.children)}
            </header>
            <section className={panel}>
              <h2 className="text-lg font-bold">{t.details}</h2>
              <dl className="grid grid-cols-[32%_1fr] gap-4 text-sm">
                {[
                  [t.type, t[row.type]],
                  [t.reference, row.id],
                  [t.teacher, row.teacher ?? customers.unavailable],
                  [t.date, date(row.startsAt) + " " + detail.data?.timeZone],
                  [t.duration, n(row.minutes) + " " + t.minutes],
                ].map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-ink-muted">{label}</dt>
                    <dd className="font-semibold break-words">
                      <bdi>{value}</bdi>
                    </dd>
                  </div>
                ))}
                <dt className="text-ink-muted">{t.children}</dt>
                <dd>
                  <ChildrenCount row={row} onOpen={showParents} />
                </dd>
                <dt className="text-ink-muted">{t.links}</dt>
                <dd>
                  <SessionLink row={row} token={token} />
                </dd>
              </dl>
              <p className="text-xs text-ink-muted">{t.timing}</p>
            </section>
            <Parents key={row.id} row={row} token={token} jump={state?.parents === true} />
            <section className={panel}>
              <h2 className="text-lg font-bold">{staffModule.activity}</h2>
              {detail.data?.activity.map((event, i) => (
                <div key={i} className="text-sm">
                  <strong>{t[event.event]}</strong>
                  <p className="text-ink-muted">{date(event.at)}</p>
                </div>
              ))}
            </section>
          </>
        )}
      </>
    );
  return (
    <>
      <PageTitle title={pages.sessions} />
      <header>
        <h1 className="text-[2rem] font-bold">{pages.sessions}</h1>
        <p aria-live="polite" className="text-sm text-ink-muted">
          {data ? [n(data.filtered), n(data.total)].join(slash) : dash} {t.total}
          {dot}
          {t.timing}
        </p>
      </header>
      <div className="grid grid-cols-[2fr_2fr_1.3fr] gap-3 text-sm font-bold">
        {(["teacher", "title"] as const).map((key) => (
          <label key={key}>
            {t[key]}
            <input
              type="search"
              dir="auto"
              autoComplete="off"
              className={field}
              maxLength={100}
              placeholder={key === "teacher" ? t.teacherHint : t.titleHint}
              value={filters[key]}
              onChange={(e) => apply({ ...filters, [key]: e.target.value, page: 1 })}
            />
          </label>
        ))}
        <label>
          {t.state}
          <select
            className={field}
            value={status}
            onChange={(e) => apply({ ...filters, state: e.target.value, page: 1 })}
          >
            <option value="">{t.all}</option>
            {Object.keys(tones).map((key) => (
              <option key={key} value={key}>
                {t[key as Item["state"]]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {chips.map((v, i) => (
            <bdi
              key={i}
              className="max-w-full truncate rounded-full border border-primary bg-secondary px-3 py-2 text-on-secondary"
            >
              {v}
            </bdi>
          ))}
          {clear}
        </div>
      )}
      {data === null && error(retry)}
      {data?.filtered === 0 ? (
        <section className={panel + " grid justify-items-center py-14 text-center"}>
          <InboxIcon className="size-12 rounded-full bg-secondary p-2 text-primary" />
          <h2 className="text-lg font-bold">{chips.length ? t.empty : t.none}</h2>
          {chips.length > 0 && (
            <>
              <p>{t.hint}</p>
              <Button onClick={() => apply(empty)}>{customers.clear}</Button>
            </>
          )}
        </section>
      ) : (
        <section
          className="min-w-0 overflow-hidden rounded-card border border-line bg-surface text-sm"
          aria-busy={data === undefined}
        >
          <ResizableTable
            name="sessions"
            className="w-full min-w-[620px] max-lg:text-xs [&_td]:p-1.5 [&_td]:py-5 lg:[&_td]:p-3 lg:[&_td]:py-5 [&_th]:p-1.5 [&_th]:text-start lg:[&_th]:p-3"
          >
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                {[t.title, t.type, t.teacher, t.children, t.date, t.state, t.links].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data === undefined &&
                Array.from({ length: size }, (_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 7 }, (_, j) => (
                      <td key={j}>
                        <Skeleton className="h-4 w-full" />
                      </td>
                    ))}
                  </tr>
                ))}
              {data?.items.map((item) => (
                <tr key={item.id} className="hover:bg-surface-muted">
                  <td>
                    <button
                      className={
                        "max-w-56 text-start font-bold break-words hover:underline " + FOCUS_RING
                      }
                      onClick={() => void navigate(pathname, { state: { sessionKey: item.id } })}
                    >
                      <bdi>{item.title ?? t.unknown}</bdi>
                    </button>
                  </td>
                  <td>{t[item.type]}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      {item.teacher && <Avatar name={item.teacher} size="top" letters={2} />}
                      <bdi className="max-w-36 break-words">
                        {item.teacher ?? customers.unavailable}
                      </bdi>
                    </div>
                  </td>
                  <td>
                    <ChildrenCount
                      row={item}
                      onOpen={() =>
                        void navigate(pathname, { state: { sessionKey: item.id, parents: true } })
                      }
                    />
                  </td>
                  <td>
                    <time dateTime={item.startsAt}>{date(item.startsAt)}</time>
                  </td>
                  <td>
                    <Badge row={item} />
                  </td>
                  <td>
                    <SessionLink row={item} token={token} />
                  </td>
                </tr>
              ))}
            </tbody>
          </ResizableTable>
          {data && (
            <Pager
              page={page}
              pages={data.pages}
              total={data.filtered}
              onPage={(next) => apply({ ...filters, page: next })}
            />
          )}
        </section>
      )}
    </>
  );
}

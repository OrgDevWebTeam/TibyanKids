import type { NavigateFunction } from "react-router";
import type { Dispatch, SetStateAction } from "react";
import { field } from "@/features/admin/components/customers/action-fields";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  tones,
  type Item,
  type Detail,
  dot,
  panel,
  Badge,
  ChildrenCount,
  showParents,
  Parents,
  SessionLink,
} from "./session-parts";

type SessionFactsProps = {
  row: Item;
  date: (value: string) => string;
  detail: { data: Detail | null | undefined; retry: () => void };
  token: string;
  state: { parents?: boolean } | null;
};

/** One session's details. */
export function SessionFacts({ row, date, detail, token, state }: SessionFactsProps) {
  const { dict, locale } = useI18n();
  const { sessionMonitor: t, customers, staffModule } = dict.admin;
  const n = (value: number) => value.toLocaleString(locale);
  return (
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
  );
}

type SessionFiltersProps = {
  filters: { title: string; teacher: string; state: string; page: number };
  apply: Dispatch<SetStateAction<{ title: string; teacher: string; state: string; page: number }>>;
  status: string;
};

/** The search and the state. */
export function SessionFilters({ filters, apply, status }: SessionFiltersProps) {
  const { dict } = useI18n();
  const { sessionMonitor: t } = dict.admin;
  return (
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
  );
}

type SessionRowProps = {
  item: Item;
  navigate: NavigateFunction;
  pathname: string;
  date: (value: string) => string;
  token: string;
};

/** One session of the table. */
export function SessionRow({ item, navigate, pathname, date, token }: SessionRowProps) {
  const { dict } = useI18n();
  const { sessionMonitor: t, customers } = dict.admin;
  return (
    <tr className="hover:bg-surface-muted">
      <td>
        <button
          className={"max-w-56 text-start font-bold break-words hover:underline " + FOCUS_RING}
          onClick={() => void navigate(pathname, { state: { sessionKey: item.id } })}
        >
          <bdi>{item.title ?? t.unknown}</bdi>
        </button>
      </td>
      <td>{t[item.type]}</td>
      <td>
        <div className="flex items-center gap-2">
          {item.teacher && <Avatar name={item.teacher} size="top" letters={2} />}
          <bdi className="max-w-36 break-words">{item.teacher ?? customers.unavailable}</bdi>
        </div>
      </td>
      <td>
        <ChildrenCount
          row={item}
          onOpen={() => void navigate(pathname, { state: { sessionKey: item.id, parents: true } })}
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
  );
}

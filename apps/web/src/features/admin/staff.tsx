import { ReauthDialog } from "./reauth-dialog";
import { FlagLinks } from "./support-flags";
import { useEffect, useState, type FormEvent } from "react";

import { Button, Dialog, AlertBanner, Skeleton } from "@tibyan/ui";
import { useI18n } from "@/i18n/locale-data";
import { apiRequest } from "@/lib/api/client";
import type { ReactNode } from "react";
import {
  staffRoles,
  usersPath,
  field,
  type Customer,
  type Outcome,
  type Action,
} from "./customer-actions";
import type { AuditEvent } from "./admin-api";

type Role = (typeof staffRoles)[number];
type Experience = {
  title: string;
  organization: string;
  location: string;
  from: string;
  to: string;
  current: boolean;
  taught: string;
};
type Detail = Customer & {
  joinedAt: string;
  invitedBy: string | null;
  children: number;
  upcomingGroups: number;
  activity: Pick<AuditEvent, "action" | "result" | "createdAt">[];
  profile: null | {
    nationality: string | null;
    subjects: ("arabic" | "quran")[];
    yearsOfExperience: number | null;
    qualifications?: {
      name: string;
      institution: string;
      year: number;
      subjects: ("arabic" | "quran")[];
    }[];
    experiences: Experience[];
    heldThisWeek: null;
  };
};
const card =
  "rounded-card border border-line bg-surface p-5 space-y-4 text-sm [overflow-wrap:anywhere]";
const dot = " · ";
const arrow = " → ";
const columns = ["child", "parent", ...staffRoles] as const;
// Reflect the routes on this branch. These labels never authorize an operation.
const rules = [
  ["learn", "allowed", "family", "no", "no", "no", "no"],
  ["progress", "own", "family", "assigned", "no", "no", "observations"],
  ["consent", "no", "allowed", "no", "no", "no", "no"],
  ["message", "no", "linked", "linked", "no", "no", "no"],
  ["edit", "no", "no", "no", "allowed", "no", "allowed"],
  ["approve", "no", "no", "no", "no", "reviewRules", "reviewRules"],
  ["publish", "no", "no", "no", "eligible", "no", "eligible"],
  ["reports", "no", "no", "no", "allowed", "allowed", "allowed"],
  ["other", "no", "no", "no", "allowed", "allowed", "allowed"],
  ["manage", "no", "no", "no", "no", "no", "restricted"],
  ["settings", "no", "no", "no", "no", "no", "no"],
  ["log", "no", "no", "no", "no", "no", "allowed"],
] as const;
function useLabels() {
  const { dict, locale } = useI18n();
  const { customers: t, staffModule: s, audit, pages } = dict.admin;
  return {
    t,
    s,
    audit,
    locale,
    pages,
    recovery: dict.admin.recovery,
    roles: { ...audit.roles, reviewer: t.reviewer, child: s.child },
  };
}
export function Permissions() {
  const { s, roles } = useLabels();
  return (
    <section className="min-w-0 space-y-3">
      <h2 className="text-xl font-bold">{s.matrix}</h2>
      <p className="text-sm">{["✓ " + s.allowed, "ⓘ " + s.limited, "— " + s.no].join(dot)}</p>
      <div className="overflow-x-auto rounded-card bg-surface">
        <table
          aria-label={s.matrix}
          className="w-full min-w-[780px] text-center text-xs [&_td]:p-3 [&_th]:p-4"
        >
          <thead className="bg-surface-muted">
            <tr>
              <th className="text-start">{s.permission}</th>
              {columns.map((c) => (
                <th key={c}>{roles[c]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rules.map(([key, ...cells]) => (
              <tr key={key} className="border-t border-line">
                <th scope="row" className="text-start">
                  {s[key]}
                </th>
                {cells.map((value, i) => (
                  <td
                    key={i}
                    className={
                      value === "allowed"
                        ? "text-success"
                        : value === "no"
                          ? "text-ink-muted"
                          : "text-primary"
                    }
                  >
                    <span className="sr-only">
                      {value === "allowed" || value === "no" ? s[value] : s.limited}
                    </span>
                    <span aria-hidden>
                      {value === "allowed" ? "✓" : value === "no" ? "—" : "ⓘ"}
                    </span>
                    {value !== "allowed" && value !== "no" && (
                      <small className="block">{s[value]}</small>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function useDetail(token: string, id?: string, customer = false) {
  const [revision, retry] = useState(0);
  const [loaded, set] = useState<{ id: string; revision: number; value: Detail | null }>();
  useEffect(() => {
    if (!id) return;
    let live = true;
    void apiRequest<{ user: Detail }>(
      usersPath + "/" + id + (customer ? "?scope=customers" : "?scope=staff"),
      { token },
    ).then((r) => {
      if (live) set({ id, revision, value: r.ok && r.data.user.id === id ? r.data.user : null });
    });
    return () => {
      live = false;
    };
  }, [token, id, revision, customer]);
  return {
    user: loaded && loaded.id === id && loaded.revision === revision ? loaded.value : undefined,
    retry: () => retry((v) => v + 1),
  };
}
export function StaffDetail({
  origin,
  teacherOnly,
  customer = false,
  token,
  id,
  self,
  back,
  act,
  avatar,
  recover,
}: {
  token: string;
  id: string;
  self: string;
  back: () => void;
  origin: string;
  teacherOnly: boolean;
  customer?: boolean;
  avatar: (name: string) => ReactNode;
  act: (a: Action) => void;
  /** Opens account recovery, for a parent who can sign in. */
  recover?: () => void;
}) {
  const { s, t, audit, roles, locale, pages, recovery } = useLabels();
  const { user, retry } = useDetail(token, id, customer);
  const u = teacherOnly && user && user.role !== "teacher" ? null : user;
  if (!u)
    return (
      <>
        <button className="text-start text-primary underline" onClick={back}>
          {origin}
        </button>
        {u === null ? (
          <AlertBanner tone="danger">
            {s.error}
            <Button onClick={retry}>{audit.retry}</Button>
          </AlertBanner>
        ) : (
          <Skeleton className="h-64" />
        )}
      </>
    );
  const p = u.profile;
  const name = u.name || u.email;
  const kind = u.status === "suspended" ? "reactivate" : "suspend";
  const rows = [
    [t.name, name],
    [t.email, u.email],
    [t.id, u.id],
    [t.role, roles[u.role]],
    [t.state, t[u.status]],
    ...(p
      ? [
          [
            s.nationality,
            p.nationality
              ? new Intl.DisplayNames(locale, { type: "region" }).of(p.nationality)
              : null,
          ],
          [s.subjects, p.subjects.map((v) => s[v]).join(dot)],
          [s.years, p.yearsOfExperience],
          [s.held, p.heldThisWeek],
          [t.last, null],
          [t.teacherImpact, u.children],
          [s.groups, u.upcomingGroups],
          [s.inviter, u.invitedBy],
        ]
      : []),
    [s.joined, new Date(u.joinedAt).toLocaleDateString(locale)],
  ];
  return (
    <>
      <div>
        <button onClick={back} className="text-primary underline">
          {origin}
        </button>
        {dot}
        <bdi>{name}</bdi>
      </div>
      <header className="flex flex-wrap items-center gap-4">
        {avatar(name)}
        <div className="min-w-0 flex-1 break-words">
          <h1 className="text-2xl font-bold">{name}</h1>
          <span className="rounded-control bg-secondary px-2 text-on-secondary">{t[u.status]}</span>
          {dot}
          {roles[u.role]}
          {dot}
          <bdi>{u.email}</bdi>
          {dot}
          <bdi>{u.id}</bdi>
        </div>
        {recover && u.role === "parent" && u.status === "active" && (
          <Button variant="secondary" onClick={recover}>
            {recovery.open}
          </Button>
        )}
        {id !== self && <Button onClick={() => act({ kind, rows: [u] })}>{t[kind]}</Button>}
      </header>
      <section className={card}>
        <h2 className="text-lg font-bold">{s.profile}</h2>
        <dl className="grid grid-cols-[35%_1fr] gap-3">
          {rows.map(([label, value]) => (
            <div className="contents" key={label}>
              <dt className="text-ink-muted">{label}</dt>
              <dd className="font-semibold">
                <bdi>{value === "" ? t.unavailable : (value ?? t.unavailable)}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={card}>
        <h2 className="text-lg font-bold">{pages.supportFlags}</h2>
        <FlagLinks flags={u.flags} />
      </section>
      {p && (
        <>
          <section className={card}>
            <h2 className="text-lg font-bold">{s.qualifications}</h2>
            {!p.qualifications?.length && t.unavailable}
            {p.qualifications?.map((q, i) => (
              <article key={i} className="border-t border-line pt-3">
                <h3 className="font-bold">{q.name}</h3>
                <p>
                  {[q.institution, q.year, ...q.subjects.map((v) => s[v])]
                    .filter(Boolean)
                    .join(dot)}
                </p>
              </article>
            ))}
          </section>
          <section className={card}>
            <h2 className="text-lg font-bold">{s.experience}</h2>
            {!p.experiences.length && t.unavailable}
            {p.experiences.map((e, i) => (
              <article key={i} className="border-t border-line pt-3">
                <h3 className="font-bold">{e.title}</h3>
                <p>{e.organization}</p>
                <p className="text-ink-muted">
                  {[e.from, e.current ? s.present : e.to, e.location].filter(Boolean).join(dot)}
                </p>
                <p>{e.taught}</p>
              </article>
            ))}
          </section>

          <section className={card}>
            <h2 className="text-lg font-bold">{s.activity}</h2>
            {!u.activity.length && t.unavailable}
            {u.activity.map((e, i) => (
              <p key={i}>
                {audit.actions[e.action as keyof typeof audit.actions]}
                {dot}
                {audit.results[e.result]}
                {dot}
                {new Date(e.createdAt).toLocaleString(locale)}
              </p>
            ))}
          </section>
        </>
      )}
    </>
  );
}

export function RoleDialog({
  token,
  self,
  initial,
  close,
  finish,
}: {
  token: string;
  self: string;
  initial: { row?: Customer; role?: string };
  close: () => void;
  finish: (v: Outcome) => void;
}) {
  const { s, t, roles, locale, audit } = useLabels();
  const [search, query] = useState("");
  const [matches, setMatches] = useState<Customer[] | null>();
  const [id, select] = useState(initial.row?.id);
  const [role, choose] = useState(initial.role || "");
  const [review, setReview] = useState(false);
  const [confirm, request] = useState(false);
  const { dict } = useI18n();
  const auth = dict.admin.reauth;
  const [revision, reload] = useState(0);
  const { user, retry } = useDetail(token, id);
  useEffect(() => {
    if (id) return;
    let live = true;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ scope: "staff", limit: "10" });
      if (search.trim()) params.set("search", search.trim());
      void apiRequest<{ users: Customer[] }>(usersPath + "?" + params, { token }).then((r) => {
        if (live) setMatches(r.ok ? r.data.users.filter((v) => v.id !== self) : null);
      });
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [search, id, token, self, revision]);

  const denied = role === "platform_admin";
  const blocked = user?.role === "teacher" && (user.children > 0 || user.upcomingGroups > 0);
  const ready = user && role && role !== user.role && !blocked && !denied && id !== self;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ready || !user) return;
    if (!review) {
      setReview(true);
      return;
    }
    request(true);
  }
  const from = user ? columns.indexOf(user.role) + 1 : 0;
  const to = columns.indexOf(role as Role) + 1;
  if (confirm && user)
    return (
      <ReauthDialog
        token={token}
        close={close}
        operations={[
          { path: "/users/" + user.id + "/role", values: { role, fromRole: user.role } },
        ]}
        title={[auth.role, user.name || user.email].join(dot)}
        summary={
          <>
            {roles[user.role]}
            {locale === "ar" ? " ← " : arrow}
            {roles[role as Role]}
          </>
        }
        risk={
          <>
            {auth.revoke}
            <div className="max-h-28 overflow-auto">
              {" "}
              {rules.map((row) => {
                const before = row[from],
                  after = row[to];
                return before && after && before !== after ? (
                  <p key={row[0]}>
                    {s[row[0]]}
                    {dot}
                    {s[before]}
                    {locale === "ar" ? " ← " : arrow}
                    {s[after]}
                  </p>
                ) : null;
              })}
            </div>
          </>
        }
        success={[user.name || user.email, s.success, roles[role as Role]].join(dot)}
        finish={({ auditId }) =>
          finish({
            ok: true,
            auditId,
            text: [user.name || user.email, s.success, roles[role as Role]].join(dot),
          })
        }
      />
    );
  return (
    <Dialog
      open
      key={String(review) + String(denied)}
      title={denied ? s.forbidden : review ? s.confirm : s.assign}
      closeLabel={t.cancel}
      onClose={close}
    >
      {denied ? (
        <>
          {user && (
            <p className="mb-3 break-all">{[user.name, user.email, roles[user.role]].join(dot)}</p>
          )}
          <AlertBanner tone="danger">{s.owner}</AlertBanner>
          <Button onClick={close}>{s.back}</Button>
        </>
      ) : !id ? (
        <div className="grid gap-3">
          <label>
            {t.search}
            <input
              type="search"
              className={field}
              placeholder={t.hint}
              maxLength={100}
              value={search}
              onChange={(e) => {
                query(e.target.value);
                setMatches(undefined);
              }}
            />
          </label>
          <strong>{s.select}</strong>
          {search.trim().length === 1 ? (
            t.min
          ) : matches === null ? (
            <button onClick={() => reload((r) => r + 1)}>{audit.retry}</button>
          ) : !matches ? (
            <Skeleton className="h-16" />
          ) : !matches.length ? (
            s.empty
          ) : (
            matches.map((m) => (
              <button
                key={m.id}
                className="rounded-control bg-surface-muted p-2 text-start break-all hover:bg-secondary"
                onClick={() => select(m.id)}
              >
                {[m.name, m.email, roles[m.role]].join(dot)}
              </button>
            ))
          )}
        </div>
      ) : !user ? (
        user === null ? (
          <Button onClick={retry}>{audit.retry}</Button>
        ) : (
          <Skeleton className="h-20" />
        )
      ) : (
        <form className="grid gap-4 text-sm" onSubmit={(e) => void submit(e)}>
          <strong className="break-all">{[user.name, user.email, t[user.status]].join(dot)}</strong>
          <div className="grid grid-cols-2 gap-3">
            <div>
              {s.current}
              <b className={field}>{roles[user.role]}</b>
            </div>
            <label>
              {s.next}
              <select
                className={field}
                value={role}
                required
                disabled={review}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">{s.change}</option>
                {staffRoles.map((r) => (
                  <option key={r} value={r} disabled={r === user.role}>
                    {roles[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {user.role === "teacher" && (
            <div>
              {t.teacherImpact} {user.children}
              {dot}
              {s.groups} {user.upcomingGroups}
              {blocked && <AlertBanner tone="warning">{s.busy}</AlertBanner>}
            </div>
          )}
          {role && (
            <section className="space-y-1 rounded-control bg-surface-muted p-3">
              <strong>{s.changes}</strong>
              {rules.map((row) => {
                const before = row[from],
                  after = row[to];
                return before && after && before !== after ? (
                  <p key={row[0]}>
                    {s[row[0]]}
                    {dot}
                    {s[before]}
                    {locale === "ar" ? " ← " : arrow}
                    {s[after]}
                  </p>
                ) : null;
              })}
            </section>
          )}
          {review && (
            <>
              {[s.ack, s.informed].map((v) => (
                <label key={v}>
                  <input className="me-2 accent-primary" type="checkbox" required />
                  {v}
                </label>
              ))}
            </>
          )}

          <div className="flex items-center justify-end gap-4">
            <button
              type="button"

              onClick={() => {
                if (review) {
                  setReview(false);
                } else close();
              }}
            >
              {review ? s.back : t.cancel}
            </button>
            <Button type="submit" disabled={!ready}>
              {review ? s.verify : s.review}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

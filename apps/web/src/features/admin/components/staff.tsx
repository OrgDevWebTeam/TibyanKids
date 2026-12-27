import { ReauthDialog } from "./reauth-dialog";
import { FlagLinks } from "./support-flags";
import { useEffect, useState, type FormEvent } from "react";

import {
  AlertBanner,
  Button,
  CircleAlertIcon,
  CircleCheckIcon,
  Dialog,
  Skeleton,
} from "@tibyan/ui";
import type { Locale } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import type { ReactNode } from "react";
import {
  staffRoles,
  usersPath,
  field,
  changesOf,
  type Customer,
  type Outcome,
  type Action,
} from "./customer-actions";
import type { AuditEvent } from "@/features/admin/api/admin-api";
import type { AccountRow } from "@/features/admin/utils/subscriptions";
import { formatDate } from "@/shared/i18n/format";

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
  /** A parent's only. */
  plan?: Pick<AccountRow, "type" | "state"> & { name?: { en: string; ar: string } };
  joinedAt: string;
  /** What a parent accepted at sign-up. null: there is no record of it. */
  terms?: { version: string | null; at: string } | null;
  childConsentAt?: string | null;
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
export const showLastActive = (locale: Locale, at: string) =>
  formatDate(locale, new Date(at), { dateStyle: "medium", timeStyle: "short" });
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
    billing: dict.admin.subscriptions,
    planNames: {
      ...dict.subscription.names,
      ...dict.admin.subscriptions.types,
    } as Record<string, string>,
    roles: { ...audit.roles, reviewer: t.reviewer },
  };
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
  customer = false,
  token,
  id,
  self,
  back,
  act,
  avatar,
  recover,
  invite,
  inviting,
}: {
  token: string;
  id: string;
  self: string;
  back: () => void;
  origin: string;
  customer?: boolean;
  avatar: (name: string) => ReactNode;
  act: (a: Action) => void;
  /** Opens account recovery, for a parent who can sign in. */
  recover?: () => void;
  /** Sends a new setup code to a staff member who has no password yet. */
  invite?: (row: Customer) => void;
  inviting?: boolean;
}) {
  const { s, t, audit, roles, locale, pages, recovery, billing, planNames } = useLabels();
  const { user: u, retry } = useDetail(token, id, customer);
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
  const rows = [
    [t.name, name],
    [t.email, u.email],
    [t.id, u.id],
    ...(customer ? [] : [[t.role, roles[u.role]]]),
    [t.state, t[u.status]],
    ...(customer ? [[t.children, u.children.toLocaleString(locale)]] : []),
    ...(u.plan
      ? [
          [
            billing.type,
            [
              u.plan.name?.[locale] ?? planNames[u.plan.type],
              u.plan.state && u.plan.state !== "active" && billing.states[u.plan.state],
            ]
              .filter(Boolean)
              .join(dot),
          ],
        ]
      : []),
    [t.last, u.lastActiveAt ? showLastActive(locale, u.lastActiveAt) : null],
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
          [t.teacherImpact, u.children],
          [s.groups, u.upcomingGroups],
          [s.inviter, u.invitedBy],
        ]
      : []),
    [s.joined, new Date(u.joinedAt).toLocaleDateString(locale)],
    // Only parents are asked: an admin makes the other accounts
    ...(u.role === "parent"
      ? [
          [s.terms, <Agreed key="terms" at={u.terms?.at} version={u.terms?.version} />],
          [s.childConsent, <Agreed key="consent" at={u.childConsentAt} />],
        ]
      : []),
  ] as [string, ReactNode][];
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
          {!customer && roles[u.role] + dot}
          <bdi>{u.email}</bdi>
          {dot}
          <bdi>{u.id}</bdi>
        </div>
        {recover && u.role === "parent" && u.status === "active" && (
          <Button variant="secondary" onClick={recover}>
            {recovery.open}
          </Button>
        )}
        {invite && u.status === "pending" && (
          <Button variant="secondary" loading={inviting} onClick={() => invite(u)}>
            {t.invite}
          </Button>
        )}
        <Button variant="secondary" onClick={() => act({ kind: "export", rows: [u] })}>
          {t.export}
        </Button>
        {id !== self &&
          changesOf[u.status].map((kind) => (
            <Button
              key={kind}
              variant={
                kind === "deactivate" ? "secondary" : kind === "delete" ? "danger" : undefined
              }
              onClick={() => act({ kind, rows: [u] })}
            >
              {t[kind]}
            </Button>
          ))}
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
                <p>{[q.institution, q.year].filter(Boolean).join(dot)}</p>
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

/** A check mark with the day a parent agreed to something, or that nothing is recorded. */
function Agreed({ at, version }: { at?: string | null; version?: string | null }) {
  const { s, locale } = useLabels();
  if (!at)
    return (
      <span className="inline-flex items-center gap-2 text-warning">
        <CircleAlertIcon className="size-5 shrink-0" />
        {s.notAgreed}
      </span>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <CircleCheckIcon className="size-5 shrink-0 text-success" />
      <span className="text-success">{s.agreed}</span>
      <time dateTime={at} className="font-normal text-ink-muted">
        {new Date(at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
      </time>
      {version && (
        <span className="font-normal text-ink-muted">
          {s.termsVersion} <bdi>{version}</bdi>
        </span>
      )}
    </span>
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
  initial: { row: Customer; role: string };
  close: () => void;
  finish: (v: Outcome) => void;
}) {
  const { s, t, roles, locale, audit } = useLabels();
  const id = initial.row.id;
  const [role, choose] = useState(initial.role);
  const [review, setReview] = useState(false);
  const [confirm, request] = useState(false);
  const { dict } = useI18n();
  const auth = dict.admin.reauth;
  const { user, retry } = useDetail(token, id);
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
      title={denied ? s.forbidden : review ? s.confirm : s.change}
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

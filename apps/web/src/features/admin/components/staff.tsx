import { FlagLinks } from "./support-flags";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import type { ReactNode } from "react";
import type { Action } from "./customer-actions";
import type { Customer } from "@/features/admin/components/customers/action-fields";
import { card, dot, showLastActive, useLabels, useDetail } from "./staff-parts";
import { Agreed } from "./staff-role-dialog";
import { StaffHeader } from "./staff-header";

/** One person's account and what can be done with it. */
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
  const { s, t, audit, roles, locale, pages, billing, planNames } = useLabels();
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
      <StaffHeader
        avatar={avatar}
        name={name}
        u={u}
        customer={customer}
        recover={recover}
        invite={invite}
        inviting={inviting}
        act={act}
        id={id}
        self={self}
      />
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

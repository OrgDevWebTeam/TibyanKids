import { useState } from "react";
import { Link } from "react-router";
import { AlertBanner, Button, buttonClasses } from "@tibyan/ui";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  ListChecksIcon,
  ShieldCheckIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar } from "@/shared/components/frame-look";
import { shortId } from "@/features/admin/utils/audit-format";
import { field } from "@/features/admin/components/customers/action-fields";
import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import { type RecoveryCase, panel, link, dot, point, useText, Tag } from "./recovery-parts";

/** The last look before the email is changed. */
export function Review({
  token,
  found,
  busy,
  back,
  settled,
}: {
  token: string;
  found: RecoveryCase;
  busy: boolean;
  back: () => void;
  settled: () => void;
}) {
  const { t, n, admin } = useText();
  const [agreed, agree] = useState(false);
  const [note, write] = useState("");
  const [confirming, confirm] = useState(false);
  const needsNote = !!found.flag && found.flag.status !== "resolved";
  const rows = [
    [t.newEmail, found.newEmail],
    [t.password, t.passwordChange],
    [t.devices, t.devicesChange],
    [t.google, t.googleChange],
    [t.twoStep, t.twoStepChange],
    [t.children, t.childrenChange + " " + n(found.account?.children ?? 0)],
  ];
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">{n(3) + point + t.reviewTitle}</h2>
      <dl className="grid gap-x-4 gap-y-3 rounded-card bg-surface-muted p-4 sm:grid-cols-[35%_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="font-bold">
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <AlertBanner tone="warning" title={t.checkTitle}>
        {t.checkHelp}
      </AlertBanner>
      <label className="flex items-start gap-3 font-semibold">
        <input
          type="checkbox"
          className="mt-0.5 size-5 shrink-0 accent-primary"
          checked={agreed}
          onChange={(e) => agree(e.target.checked)}
        />
        {t.agree}
      </label>
      {needsNote && (
        <label className="block font-semibold">
          {t.flagNote}
          <textarea
            className={field}
            rows={2}
            maxLength={2000}
            value={note}
            onChange={(e) => write(e.target.value)}
          />
        </label>
      )}
      <p className="flex gap-2 text-xs text-ink-muted">
        <ShieldCheckIcon className="size-4 shrink-0" />
        {t.next}
      </p>
      <div className="flex flex-wrap items-center justify-end gap-4">
        <Button variant="ghost" onClick={back}>
          {t.back}
        </Button>
        <Button
          disabled={busy || !agreed || (needsNote && !note.trim())}
          onClick={() => confirm(true)}
        >
          <ShieldCheckIcon className="size-5" />
          {t.confirmRecovery}
        </Button>
      </div>
      {confirming && found.account && (
        <ReauthDialog
          token={token}
          operations={[
            {
              path: "/recovery/" + found.id + "/confirm",
              values: {
                version: found.version,
                userId: found.account.id,
                email: found.newEmail,
                ...(needsNote ? { note: note.trim() } : {}),
              },
            },
          ]}
          title={t.confirmRecovery}
          summary={
            <>
              <bdi>{found.account.name ?? found.account.email}</bdi>
              {dot}
              <bdi>{found.newEmail}</bdi>
            </>
          }
          risk={admin.reauth.revoke}
          success={t.complete}
          close={() => {
            confirm(false);
            settled();
          }}
          finish={() => {
            confirm(false);
            settled();
          }}
        />
      )}
    </section>
  );
}

/** The recovery is done. */
export function Completed({
  found,
  back,
  again,
}: {
  found: RecoveryCase;
  back: () => void;
  again: () => void;
}) {
  const { t, locale, date, admin } = useText();
  const result = found.result;
  if (!result) return null;
  return (
    <section className={panel + " grid justify-items-center py-10 text-center"}>
      <CircleCheckIcon className="size-16 rounded-full bg-success-tint p-3 text-success" />
      <h2 className="text-xl font-bold">{t.complete}</h2>
      <p className="max-w-md text-ink-muted">
        {t.signInWith} <bdi>{found.account?.email}</bdi>
        {point + t.reset[result.reset]}{" "}
        {found.flag && result.flagResolved && (
          <>
            {t.flagResolved} <bdi>{found.flag.reference.split("-").slice(0, 2).join("-")}</bdi>
          </>
        )}
      </p>
      <p className="flex flex-wrap items-center justify-center gap-2 text-ink-muted">
        <Tag tone="success">{admin.audit.results.success}</Tag>
        {t.logged} <bdi>{shortId(result.auditId)}</bdi>
        {dot}
        {date(result.at)}
        {dot}
        <bdi>{result.by ?? admin.audit.roles.platform_admin}</bdi>
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Link
          className={buttonClasses("secondary")}
          to={"/" + locale + "/admin/audit"}
          state={{ auditId: result.auditId }}
        >
          <ListChecksIcon className="size-5" />
          {admin.staffModule.record}
        </Link>
        <Button onClick={back}>{t.backToUser}</Button>
      </div>
      <button className={link} onClick={again}>
        {t.another}
      </button>
    </section>
  );
}

/** The answers and the account side by side. */
export function Details({ found }: { found: RecoveryCase }) {
  const { t, admin, n, date } = useText();
  const { identity, account } = found;
  const completed = found.status === "completed";
  const name = account?.name ?? account?.email ?? "";
  const items = [
    [true, t.sourceLine[found.source], t.reasons[found.reason] + dot + date(found.openedAt)],
    [
      identity.matched >= identity.required,
      t.identity,
      n(identity.matched) + " / " + n(identity.required) + " " + t.required,
    ],
    [
      !!found.newEmail || completed,
      t.newEmail,
      found.newEmail ?? (completed ? t.done : t.notEntered),
    ],
    [completed, t.adminAuth, completed ? t.done : t.atConfirm],
  ] as const;
  return (
    <aside aria-label={t.details} className={panel}>
      <h2 className="text-lg font-bold">{t.details}</h2>
      <div className="flex items-center gap-3">
        <Avatar name={name} size="top" letters={2} />
        <div>
          <bdi className="block font-bold">{name}</bdi>
          <span className="text-ink-muted">
            {typeof account?.children !== "number"
              ? admin.audit.roles.parent
              : t.childCount + " " + n(account.children)}
          </span>
        </div>
      </div>
      <ul className="space-y-5">
        {items.map(([ok, label, value]) => {
          const Icon = ok ? CircleCheckIcon : CircleAlertIcon;
          return (
            <li key={label} className="flex gap-3">
              <Icon
                className={
                  "size-8 shrink-0 rounded-full p-1.5 text-ink " +
                  (ok ? "bg-success-fill" : "bg-warning-fill")
                }
              />
              <div>
                <strong className="block">{label}</strong>
                <span className="text-ink-muted">{value}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

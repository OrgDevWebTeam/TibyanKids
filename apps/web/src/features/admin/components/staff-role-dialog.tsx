import { ReauthDialog } from "./reauth-dialog";
import { useState, type FormEvent } from "react";
import {
  AlertBanner,
  Button,
  CircleAlertIcon,
  CircleCheckIcon,
  Dialog,
  Skeleton,
} from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Outcome } from "./customer-actions";
import {
  staffRoles,
  field,
  type Customer,
} from "@/features/admin/components/customers/action-fields";
import { type Role, dot, arrow, columns, rules, useLabels, useDetail } from "./staff-parts";

/** A check mark with the day a parent agreed to something, or that nothing is recorded. */
export function Agreed({ at, version }: { at?: string | null; version?: string | null }) {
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

/** Gives a staff member another role. */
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

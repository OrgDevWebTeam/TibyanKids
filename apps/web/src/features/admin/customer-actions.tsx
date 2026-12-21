import type { Summary } from "./support-flags";
import { useEffect, useState, type FormEvent } from "react";
import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { apiRequest, type ApiError } from "@/lib/api/client";
import { ReauthDialog } from "./reauth-dialog";
import { useI18n } from "@/i18n/locale-data";

export const staffRoles = ["teacher", "content_admin", "reviewer", "platform_admin"] as const;
const reasons = [
  "shared_login",
  "security",
  "broke_rules",
  "left_the_team",
  "asked_by_owner",
  "other",
] as const;
export const usersPath = "/api/v1/admin/users";
export const field =
  "block mt-1 min-w-0 w-full rounded-control border border-ink-muted bg-surface px-3 py-3 font-medium text-ink";
export type Customer = {
  flags?: Summary[];
  id: string;
  name: string | null;
  email: string;
  role: "parent" | (typeof staffRoles)[number];
  status: "pending" | "active" | "suspended" | "deactivated";
  /** null: not used since this was first kept. */
  lastActiveAt?: string | null;
};
type Change = "suspend" | "deactivate" | "reactivate";
export type Action = { kind: "create" | "export" | Change; rows: Customer[] };
/** What an admin can do to an account in each state. */
export const changesOf: Record<Customer["status"], Change[]> = {
  active: ["suspend", "deactivate"],
  pending: ["suspend", "deactivate"],
  suspended: ["reactivate", "deactivate"],
  deactivated: ["reactivate"],
};
export type Outcome = { ok: boolean; text: string; auditId?: string; hasDependencies?: boolean };

export function CustomerActions({
  action,
  token,
  close,
  staff = false,
  finish,
}: {
  /** An export has a dialog of its own (ExportAccounts). */
  action: Action & { kind: "create" | Change };
  staff?: boolean;
  token: string;
  close: () => void;
  finish: (result: Outcome) => void;
}) {
  const { dict, locale } = useI18n();
  const { customers: t, audit } = dict.admin;
  const { kind, rows } = action;
  // Both shut people out, so both show who is affected and need a reason
  const closes = kind === "suspend" || kind === "deactivate";
  const warning =
    kind === "suspend" ? t.warning : kind === "deactivate" ? t.deactivateWarning : t.restore;
  const [values, confirm] = useState<Record<string, string>>();
  const [groups, setGroups] = useState<number[]>([]);
  const [linked, setLinked] = useState<number[] | null>();
  const [revision, retry] = useState(0);
  useEffect(() => {
    if (!closes) return;
    let live = true;
    void Promise.all(
      rows.map((row) =>
        apiRequest<{ user: Customer & { children: number; upcomingGroups?: number } }>(
          usersPath + "/" + row.id + (row.role === "teacher" ? "?scope=staff" : ""),
          { token },
        ),
      ),
    ).then((results) => {
      if (!live) return;
      const counts = results.map((r, i) =>
        r.ok &&
        r.data.user.id === rows[i]?.id &&
        r.data.user.status === rows[i]?.status &&
        r.data.user.role === rows[i]?.role
          ? r.data.user.children
          : -1,
      );
      const groupCounts = results.map((r, i) =>
        rows[i]?.role !== "teacher" ? 0 : r.ok ? (r.data.user.upcomingGroups ?? -1) : -1,
      );
      setGroups(groupCounts);
      setLinked(
        [...groupCounts, ...counts].every((n) => Number.isInteger(n) && n >= 0) ? counts : null,
      );
    });
    return () => {
      live = false;
    };
  }, [closes, rows, token, revision]);
  function problem(e: ApiError) {
    if (e.code === "wrong_password") return t.wrong;
    if (e.kind === "rate-limited") return t.limited;
    if (e.kind === "invalid") return t.invalid;
    if (e.kind === "conflict") return t.conflict;
    return t.failed;
  }
  const enabled = !closes || !!linked;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enabled)
      confirm(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
  }
  if (values)
    return (
      <ReauthDialog
        token={token}
        close={close}
        operations={
          kind === "create"
            ? [{ path: "/users", values }]
            : rows.map((row) => ({ path: "/users/" + row.id + "/" + kind, values }))
        }
        title={t[kind]}
        summary={
          kind === "create"
            ? [
                values.name,
                values.email,
                audit.roles[values.role as keyof typeof audit.roles],
              ].join(" · ")
            : rows.map((r) => r.name || r.email).join(", ")
        }
        risk={kind === "create" ? t.inviteHelp : warning}
        success={
          kind === "create"
            ? dict.admin.reauth.created
            : t.changed + " " + rows.length.toLocaleString(locale)
        }
        partial={(count, error) =>
          finish({
            ok: false,
            text: [
              t.changed,
              count.toLocaleString(locale),
              rows
                .slice(0, count)
                .map((r) => r.email)
                .join(", "),
              t.stopped,
              rows[count]?.email,
              error.kind === "network" ? dict.admin.reauth.unknown : problem(error),
              t.remaining,
              (rows.length - count - 1).toLocaleString(locale),
            ].join(" "),
          })
        }
        finish={({ auditId, codeSent }) => {
          if (kind === "create") {
            finish({ ok: !!codeSent, text: codeSent ? t.sent : t.unsent });
            return;
          }
          if ((staff || (rows.length === 1 && rows[0]?.role === "teacher")) && rows[0]) {
            const teacher = closes && rows[0].role === "teacher";
            const s = dict.admin.staffModule;
            finish({
              ok: true,
              auditId,
              hasDependencies: teacher && !!(linked?.[0] || groups[0]),
              text: [
                rows[0].name || rows[0].email,
                kind === "suspend" ? s.revoked : kind === "deactivate" ? s.closed : t.active,
                teacher ? [t.teacherImpact, linked?.[0], s.groups, groups[0]].join(" ") : "",
              ].join(" · "),
            });
            return;
          }
          finish({ ok: true, text: t.changed + " " + rows.length.toLocaleString(locale) });
        }}
      />
    );
  return (
    <Dialog open title={t[kind]} closeLabel={t.cancel} onClose={close}>
      <form onSubmit={(e) => void submit(e)} className="grid gap-4 text-sm font-bold">
        {kind === "create" ? (
          <>
            <label>
              {t.name}
              <input className={field} required name="name" maxLength={80} />
            </label>
            <label>
              {t.email}
              <input className={field} required name="email" type="email" dir="ltr" />
            </label>
            <label>
              {t.role}
              <select required name="role" className={field} defaultValue="">
                <option value="" disabled>
                  {t.select}
                </option>
                {staffRoles
                  .filter((role) => role !== "platform_admin")
                  .map((role) => (
                    <option key={role} value={role}>
                      {role === "reviewer" ? t.reviewer : audit.roles[role]}
                    </option>
                  ))}
              </select>
            </label>
            <p className="font-medium text-ink-muted">{t.inviteHelp}</p>
          </>
        ) : (
          <>
            <p>{warning}</p>
            <ul className="max-h-44 overflow-y-auto rounded-control bg-background p-3 [overflow-wrap:anywhere]">
              {rows.map((row, i) => (
                <li key={row.id} className="py-1">
                  <bdi>{row.name}</bdi> <bdi>{row.email}</bdi>
                  {linked && row.role === "parent" && (
                    <p className="text-warning">
                      {t.parentImpact} {linked[i]}
                    </p>
                  )}
                  {linked && row.role === "teacher" && (
                    <p className="text-warning">
                      {t.teacherImpact} {linked[i]}{" "}
                      {
                        <span className="block">
                          {dict.admin.staffModule.groups} {groups[i]}{" "}
                          {!!(linked[i] || groups[i]) && dict.admin.staffModule.impact}
                        </span>
                      }
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {closes && (
              <>
                {linked === undefined ? (
                  <Skeleton className="h-8 w-full" />
                ) : linked === null ? (
                  <AlertBanner tone="danger">
                    {t.failed}{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => {
                        setLinked(undefined);
                        retry((v) => v + 1);
                      }}
                    >
                      {audit.retry}
                    </button>
                  </AlertBanner>
                ) : null}
                {rows.length > 1 && <p>{t.bulk}</p>}
                <label>
                  {t.reason}
                  <select required name="reason" defaultValue="" className={field}>
                    <option disabled value="">
                      {t.select}
                    </option>
                    {reasons.map((r) => (
                      <option key={r} value={r}>
                        {t[r]}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </>
        )}
        <div className="flex flex-wrap justify-end gap-4">
          <button type="button" onClick={close}>
            {t.cancel}
          </button>
          <Button type="submit" disabled={!enabled}>
            {dict.admin.reauth.next}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

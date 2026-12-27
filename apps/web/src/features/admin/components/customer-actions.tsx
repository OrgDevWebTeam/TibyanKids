import { useEffect, useState, type FormEvent } from "react";
import { Button, Dialog } from "@tibyan/ui";
import { apiRequest, type ApiError } from "@/shared/api/client";
import { ReauthDialog } from "./reauth-dialog";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  NewAccountFields,
  ActionImpact,
  ActionReason,
  type Customer,
} from "@/features/admin/components/customers/action-fields";

export const usersPath = "/api/v1/admin/users";

type Change = "suspend" | "deactivate" | "reactivate" | "delete";

export type Action = { kind: "create" | "export" | Change; rows: Customer[] };

/** What an admin can do to an account in each state. */
export const changesOf: Record<Customer["status"], Change[]> = {
  active: ["suspend", "deactivate", "delete"],
  pending: ["suspend", "deactivate", "delete"],
  suspended: ["reactivate", "deactivate", "delete"],
  deactivated: ["reactivate", "delete"],
};

export type Outcome = {
  ok: boolean;
  text: string;
  auditId?: string;
  hasDependencies?: boolean;
  deleted?: boolean;
};

/** The dialog that confirms an action on accounts. */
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
  const closes = kind === "suspend" || kind === "deactivate" || kind === "delete";
  const deleting = kind === "delete" ? rows[0] : undefined;
  const parent = deleting?.role === "parent";
  const warning =
    kind === "suspend"
      ? t.warning
      : kind === "deactivate"
        ? t.deactivateWarning
        : kind === "delete"
          ? parent
            ? t.deleteParentWarning
            : t.deleteStaffWarning
          : t.restore;
  const [used, setUsed] = useState("");
  const [checking, check] = useState(false);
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
  // A teacher's families must not lose a lesson unseen: the API refuses it too
  const busy = deleting?.role === "teacher" && !!(linked?.[0] || groups[0]);
  const enabled = (!closes || !!linked) && !busy && !checking;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!enabled) return;
    const next = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    next.email = next.email?.trim() ?? "";
    if (!next.email) delete next.email;
    if (deleting && next.email?.toLowerCase() !== deleting.email.toLowerCase()) {
      setUsed(t.emailMismatch);
      return;
    }
    if (kind === "create") {
      // Before the password: one email is one account on the whole platform
      check(true);
      const result = await apiRequest<{
        available: boolean;
        account: Pick<Customer, "role" | "status"> | null;
      }>(usersPath + "/check-email", { token, method: "POST", body: { email: next.email } });
      check(false);
      if (!result.ok) {
        setUsed(result.error.kind === "invalid" ? t.invalid : t.emailUnchecked);
        return;
      }
      const { available, account } = result.data;
      if (!available) {
        setUsed(
          [t.emailInUse, account && [audit.roles[account.role], t[account.status]].join(" · ")]
            .filter(Boolean)
            .join(" "),
        );
        return;
      }
    }
    confirm(next);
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
        problems={{
          email_in_use: t.emailInUse,
          email_mismatch: t.emailMismatch,
          payments_open: t.paymentsOpen,
          files_left: t.filesLeft,
        }}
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
          if (deleting) {
            finish({
              ok: true,
              auditId,
              deleted: true,
              text: [deleting.name || deleting.email, t.deleted].join(" · "),
            });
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
          <NewAccountFields used={used} setUsed={setUsed} />
        ) : (
          <>
            <p>{warning}</p>
            <ActionImpact rows={rows} linked={linked} deleting={deleting} groups={groups} />
            {closes && (
              <ActionReason
                linked={linked}
                setLinked={setLinked}
                retry={retry}
                rows={rows}
                busy={busy}
                deleting={deleting}
                used={used}
                setUsed={setUsed}
              />
            )}
          </>
        )}
        <div className="flex flex-wrap justify-end gap-4">
          <button type="button" onClick={close}>
            {t.cancel}
          </button>
          <Button type="submit" loading={checking} disabled={!enabled}>
            {dict.admin.reauth.next}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { apiRequest, type ApiError } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { useI18n } from "@/i18n/locale-data";

const staff = ["teacher", "content_admin", "reviewer", "platform_admin"] as const;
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
  id: string;
  name: string | null;
  email: string;
  role: "parent" | (typeof staff)[number];
  status: "pending" | "active" | "suspended";
};
export type Action = { kind: "create" | "suspend" | "reactivate"; rows: Customer[] };
export type Outcome = { ok: boolean; text: string };

export function CustomerActions({
  action,
  token,
  close,
  finish,
}: {
  action: Action;
  token: string;
  close: () => void;
  finish: (result: Outcome) => void;
}) {
  const { dict, locale } = useI18n();
  const { customers: t, audit } = dict.admin;
  const { kind, rows } = action;
  const [dialogKey, reopen] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [linked, setLinked] = useState<number[] | null>();
  const [revision, retry] = useState(0);
  useEffect(() => {
    if (kind !== "suspend") return;
    let live = true;
    void Promise.all(
      rows.map((row) =>
        apiRequest<{ user: Customer & { children: number } }>(usersPath + "/" + row.id, { token }),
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
      setLinked(counts.every((n) => Number.isInteger(n) && n >= 0) ? counts : null);
    });
    return () => {
      live = false;
    };
  }, [kind, rows, token, revision]);
  function problem(e: ApiError) {
    if (e.code === "wrong_password") return t.wrong;
    if (e.kind === "rate-limited") return t.limited;
    if (e.kind === "invalid") return t.invalid;
    if (e.kind === "conflict") return t.conflict;
    return t.failed;
  }
  const enabled = !busy && (kind !== "suspend" || !!linked);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!enabled) return;
    const form = e.currentTarget;
    const fields = new FormData(form);
    const password = fields.get("password");
    const input = form.elements.namedItem("password");
    if (input instanceof HTMLInputElement) input.value = "";
    setBusy(true);
    setError("");
    if (kind === "create") {
      const res = await apiRequest<{ codeSent: boolean }>(usersPath, {
        token,
        method: "POST",
        body: {
          name: fields.get("name"),
          email: fields.get("email"),
          role: fields.get("role"),
          password,
        },
      });
      if (res.ok) finish({ ok: res.data.codeSent, text: res.data.codeSent ? t.sent : t.unsent });
      else {
        setError(problem(res.error));
        setBusy(false);
      }
      return;
    }
    const done: string[] = [];
    for (const row of rows) {
      const session = getSession();
      if (session.status !== "signed-in" || session.token !== token) return;
      const res = await apiRequest(usersPath + "/" + row.id + "/" + kind, {
        token,
        method: "POST",
        body: { password, ...(kind === "suspend" ? { reason: fields.get("reason") } : {}) },
      });
      if (!res.ok) {
        if (!done.length && res.error.code === "wrong_password") {
          setError(t.wrong);
          setBusy(false);
          return;
        }
        finish({
          ok: false,
          text: [
            t.changed,
            done.length.toLocaleString(locale),
            done.join(", "),
            t.stopped,
            row.email,
            problem(res.error),
            t.remaining,
            (rows.length - done.length - 1).toLocaleString(locale),
          ].join(" "),
        });
        return;
      }
      done.push(row.email);
    }
    finish({ ok: true, text: t.changed + " " + done.length.toLocaleString(locale) });
  }
  return (
    <Dialog
      key={dialogKey}
      open
      title={t[kind]}
      closeLabel={t.cancel}
      onClose={() => {
        if (busy) reopen((v) => v + 1);
        else close();
      }}
    >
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
                {staff.map((role) => (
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
            <p>{kind === "suspend" ? t.warning : t.restore}</p>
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
                      {t.teacherImpact} {linked[i]}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {kind === "suspend" && (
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
        <label>
          {t.password}
          <input
            type="password"
            required
            name="password"
            className={field}
            maxLength={72}
            autoComplete="current-password"
          />
        </label>
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}
        <div className="flex flex-wrap justify-end gap-4">
          <button type="button" disabled={busy} onClick={close}>
            {t.cancel}
          </button>
          <Button type="submit" loading={busy} disabled={!enabled}>
            {kind === "create" ? t.invite : t[kind]}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

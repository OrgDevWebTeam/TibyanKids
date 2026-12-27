import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { flagsPath, useFlagsData, changed } from "@/features/admin/components/support-flags";
import {
  CustomerActions,
  usersPath,
  type Outcome,
} from "@/features/admin/components/customer-actions";
import { field, type Customer } from "@/features/admin/components/customers/action-fields";
import { CircleAlertIcon, CheckIcon } from "@/shared/components/dashboard-icons";
import { apiRequest } from "@/shared/api/client";
import { type Result, link, panel, dot, useLabels, Chip } from "./flag-parts";
import { FlaggedAccount, WhyFlagged } from "./case-details";
import { CaseNotes } from "./case-notes";
import { CaseResult, CaseOwner, CaseActions } from "./case-actions";

/** One flag: the account, the notes and the actions. */
export function Case({ id, token, self }: { id: string; token: string; self: string }) {
  const { roleOf, t, c, s, locale, audit, name, adminName, author, reasonOf, date } = useLabels();
  const base = flagsPath + "/" + id;
  const { data, reload } = useFlagsData<Result>(base, token);
  const [busy, send] = useState(false);
  const [error, fail] = useState("");
  const [notice, notify] = useState<Outcome>();
  const [missing, setMissing] = useState(false);
  const [resolving, resolve] = useState(false);
  const [account, suspend] = useState<Customer>();
  const [key, reopen] = useState(0);
  if (!data)
    return data === null ? (
      <AlertBanner tone="danger">
        {t.error}
        <button className={link} onClick={reload}>
          {audit.retry}
        </button>
      </AlertBanner>
    ) : (
      <Skeleton className="h-64" />
    );
  const flag = data.flag;
  const { target, resolution } = flag;
  const mine = flag.owner?.id === self;
  // An owner who is not an active admin any more counts as none, as for the API
  const free = !data.owners.some((o) => o.id === flag.owner?.id);
  async function mutate(suffix: string, body: Record<string, unknown>) {
    if (busy) return;
    send(true);
    fail("");
    notify(undefined);
    const result = await apiRequest(base + suffix, {
      token,
      method: suffix ? "POST" : "PATCH",
      body: { version: flag.version, ...body },
    });
    send(false);
    if (!result.ok) {
      const { code } = result.error;
      fail(
        code === "not_owner" || code === "not_assigned"
          ? t[code]
          : result.error.kind === "conflict"
            ? t.conflict
            : result.error.kind === "invalid"
              ? c.invalid
              : t.failed,
      );
      return;
    }
    resolve(false);
    notify({ ok: true, text: t.saved });
    changed();
    reload();
  }
  function submit(e: FormEvent<HTMLFormElement>, suffix: string) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const values = Object.fromEntries(form);
    if (!suffix) {
      const owner = values.owner || null;
      const changes: Record<string, unknown> = {};
      if (owner !== (flag.owner?.id ?? null)) changes.owner = owner;
      if (values.priority !== flag.priority) changes.priority = values.priority;
      if (values.start === "in_progress" && flag.status === "open") changes.status = "in_progress";
      if (Object.keys(changes).length) void mutate("", changes);
      else fail(c.invalid);
    } else if (Object.values(values).every((v) => String(v).trim())) void mutate(suffix, values);
    else fail(c.invalid);
  }
  async function confirmSuspension() {
    if (!target.id || busy) return;
    send(true);
    fail("");
    const r = await apiRequest<{ user: Customer }>(usersPath + "/" + target.id, { token });
    send(false);
    if (
      r.ok &&
      r.data.user.status === target.status &&
      r.data.user.role === target.role &&
      r.data.user.id === target.id
    )
      suspend(r.data.user);
    else fail(t.conflict);
  }
  const warning = error && (
    <AlertBanner tone="danger">
      {error}
      <button
        className={"ms-2 " + link}
        onClick={() => {
          resolve(false);
          fail("");
          reload();
        }}
      >
        {audit.retry}
      </button>
    </AlertBanner>
  );
  const user = target.type === "User" && target.id;
  const countries = new Intl.DisplayNames([locale], { type: "region" });
  const role = roleOf(target);
  const ref = flag.reference.split("-").slice(0, 2).join("-");
  return (
    <>
      <header className="space-y-2">
        <h1 className="text-3xl font-bold break-words">
          <bdi title={flag.reference}>{ref}</bdi>
          {dot}
          <bdi>{reasonOf(flag)}</bdi>
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <Chip value={flag.priority} />
          <Chip value={flag.status} />
          {date(flag.createdAt)}
          {dot}
          {t.created} {author(flag.creator)}
          {dot}
          {t.owner} {flag.owner ? adminName(flag.owner) : t.unassigned}
        </div>
      </header>
      {notice && (
        <AlertBanner tone={notice.ok ? "success" : "danger"}>
          {notice.text}
          {notice.auditId && (
            <Link
              className={"ms-2 " + link}
              to={"/" + locale + "/admin/audit"}
              state={{ auditId: notice.auditId }}
            >
              {s.record}
            </Link>
          )}
        </AlertBanner>
      )}
      {!resolving && warning}
      <div className="grid items-start gap-5 text-sm lg:grid-cols-[minmax(0,2.3fr)_minmax(270px,1fr)]">
        <div className="min-w-0 space-y-5">
          <FlaggedAccount user={user} target={target} role={role} />
          <WhyFlagged flag={flag} countries={countries} data={data} />
          <CaseNotes flag={flag} resolution={resolution} mine={mine} submit={submit} busy={busy} />
        </div>
        <div className="min-w-0 space-y-5">
          {resolution ? (
            <CaseResult resolution={resolution} />
          ) : !mine ? (
            <CaseOwner
              free={free}
              busy={busy}
              mutate={mutate}
              self={self}
              data={data}
              flag={flag}
            />
          ) : (
            <CaseActions
              submit={submit}
              flag={flag}
              data={data}
              busy={busy}
              user={user}
              self={self}
              target={target}
              confirmSuspension={confirmSuspension}
              fail={fail}
              setMissing={setMissing}
              resolve={resolve}
            />
          )}
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.history}</h2>
            {flag.history.map((h, i) => (
              <p key={i}>
                <bdi>{author(h.actor)}</bdi>
                {dot}
                {date(h.at)}
                <span className="block text-ink-muted">
                  {[t[h.status], t[h.priority], name(h.owner)].join(dot)}
                </span>
              </p>
            ))}
          </section>
        </div>
      </div>
      {resolving && (
        <Dialog
          key={key}
          open
          title={t.resolve + " " + ref}
          closeLabel={c.cancel}
          onClose={() => (busy ? reopen((v) => v + 1) : resolve(false))}
        >
          <form
            onSubmit={(e) => {
              if (!String(new FormData(e.currentTarget).get("note") ?? "").trim()) {
                e.preventDefault();
                setMissing(true);
                return;
              }
              submit(e, "/resolve");
            }}
            className="grid gap-4 text-sm font-semibold"
          >
            <p className="break-words text-ink-muted">
              {reasonOf(flag)}
              {target.name && dot + target.name}
            </p>
            <label>
              {t.outcome}
              <select className={field} name="outcome" required defaultValue="">
                <option value="" disabled>
                  {t.chooseOutcome}
                </option>
                {Object.entries(t.outcomes).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.resolution}
              <textarea
                rows={2}
                className={field + (missing ? " !border-danger" : "")}
                name="note"
                required
                maxLength={2000}
                aria-invalid={missing}
                aria-describedby={missing ? "note-error" : undefined}
                onInvalid={(e) => {
                  e.preventDefault();
                  setMissing(true);
                }}
                onChange={(e) => setMissing(!e.target.value.trim())}
              />
              {missing && (
                <span id="note-error" role="alert" className="mt-2 flex gap-1 text-danger">
                  <CircleAlertIcon className="size-4" />
                  {t.requiredNote}
                </span>
              )}
            </label>
            <label className="flex items-center gap-2 text-ink-muted">
              <input type="checkbox" disabled />
              {t.email}
            </label>
            {warning}
            <div className="flex justify-end gap-4">
              <button type="button" disabled={busy} onClick={() => resolve(false)}>
                {c.cancel}
              </button>
              <Button disabled={busy} type="submit">
                <CheckIcon className="size-4" />
                {t.resolve}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
      {account && (
        <CustomerActions
          staff
          token={token}
          action={{ kind: "suspend", rows: [account] }}
          close={() => suspend(undefined)}
          finish={(result) => {
            suspend(undefined);
            notify({
              ...result,
              text: result.text + (result.ok && !resolution ? dot + t.suspended : ""),
            });
            reload();
          }}
        />
      )}
    </>
  );
}

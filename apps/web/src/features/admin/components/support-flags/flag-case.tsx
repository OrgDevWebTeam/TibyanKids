import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import {
  AssignmentFields,
  flagsPath,
  useFlagsData,
  changed,
} from "@/features/admin/components/support-flags";
import {
  CustomerActions,
  field,
  usersPath,
  type Customer,
  type Outcome,
} from "@/features/admin/components/customer-actions";
import { Avatar } from "@/shared/components/frame-look";
import { CircleAlertIcon, CheckIcon, PauseIcon } from "@/shared/components/dashboard-icons";
import { apiRequest } from "@/shared/api/client";
import { type Result, link, panel, dot, useLabels, Account, Chip } from "./flag-parts";

export function Case({ id, token, self }: { id: string; token: string; self: string }) {
  const { roleOf, t, c, s, locale, audit, name, adminName, author, reasonOf, date, recovery } =
    useLabels();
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
          <section className={panel}>
            <div className="flex justify-between gap-2">
              <h2 className="text-lg font-bold">{t.flagged}</h2>
              {user && (
                <Link
                  className={link}
                  to={
                    "/" +
                    locale +
                    "/admin/users/" +
                    (target.role === "parent" ? "customers" : "staff")
                  }
                  state={{ accountDetail: user }}
                >
                  {t.openUser}
                </Link>
              )}
            </div>
            <div className="flex items-center gap-3">
              {target.name && <Avatar name={target.name} size="top" letters={2} />}
              <div>
                <div className="font-bold">
                  <Account target={target} />
                </div>
                {role}
              </div>
              {target.status && (
                <span
                  className={
                    "ms-auto rounded-md px-2 py-1 " +
                    (target.status === "active"
                      ? "bg-success-tint text-success"
                      : "bg-surface-muted")
                  }
                >
                  {c[target.status]}
                </span>
              )}
            </div>
          </section>
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.why}</h2>
            {flag.automatic ? (
              <>
                <p>{t.sharedLogin}</p>
                {flag.places && (
                  <ul className="divide-y divide-line rounded-control border border-line">
                    {flag.places.map((place, i) => (
                      <li key={i} className="flex flex-wrap justify-between gap-2 p-3">
                        <span className="font-bold">
                          {place.country ? countries.of(place.country) : t.unknownCountry}
                          {place.timeZone && (
                            <bdi className="block text-xs font-medium text-ink-muted">
                              {place.timeZone}
                            </bdi>
                          )}
                        </span>
                        {date(place.at)}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-ink-muted">{t.sharedLoginHelp}</p>
              </>
            ) : (
              <p className="whitespace-pre-wrap" dir="auto">
                {flag.description}
              </p>
            )}
            <details>
              <summary className="cursor-pointer text-primary">
                {t.audit}
                {dot}
                {data.events.length}
              </summary>
              <bdi>{flag.reference}</bdi>
              {data.events.map((ev, i) => (
                <p key={i}>
                  {audit.actions[ev.action as keyof typeof audit.actions]}
                  {dot}
                  {date(ev.createdAt)}
                </p>
              ))}
            </details>
          </section>
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.notes}</h2>
            {!flag.notes.length && <p className="text-ink-muted">{t.noNotes}</p>}

            {flag.notes.map((note, i) => (
              <article key={i} className="flex gap-3">
                <Avatar name={name(note.author)} size="top" letters={2} />
                <div>
                  <strong>
                    {name(note.author)}
                    {dot}
                    {date(note.at)}
                  </strong>
                  <p className="whitespace-pre-wrap" dir="auto">
                    {note.text}
                  </p>
                </div>
              </article>
            ))}
            {!resolution && mine && (
              <form className="grid gap-3" onSubmit={(e) => submit(e, "/notes")}>
                <label className="font-bold">
                  {t.note}
                  <textarea
                    placeholder={t.private}
                    aria-label={t.note}
                    className={field}
                    name="text"
                    maxLength={2000}
                    required
                  />
                </label>
                <Button
                  className="justify-self-start"
                  type="submit"
                  disabled={busy}
                  variant="secondary"
                >
                  {t.note}
                </Button>
              </form>
            )}
          </section>
        </div>
        <div className="min-w-0 space-y-5">
          {resolution ? (
            <section className={panel}>
              <h2 className="text-lg font-bold text-success">{t.resolved}</h2>
              <strong dir="auto">
                {Object.hasOwn(t.outcomes, resolution.outcome)
                  ? t.outcomes[resolution.outcome as keyof typeof t.outcomes]
                  : resolution.outcome}
              </strong>
              <p className="whitespace-pre-wrap">{resolution.note}</p>
              <p>
                {t.by}
                {dot}
                {name(resolution.by)}
                {dot}
                {date(resolution.at)}
              </p>
            </section>
          ) : !mine ? (
            <section className={panel}>
              <h2 className="text-lg font-bold">{free ? t.assign : t.manage}</h2>
              {free ? (
                <>
                  <p>{t.not_assigned}</p>
                  <Button
                    className="w-full"
                    disabled={busy}
                    onClick={() => void mutate("", { owner: self })}
                  >
                    {t.take}
                  </Button>
                  <form
                    className="grid gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void mutate("", { owner: new FormData(e.currentTarget).get("owner") });
                    }}
                  >
                    <label>
                      {t.other}
                      <select className={field} name="owner" required defaultValue="">
                        <option value="" disabled>
                          {t.selectAdmin}
                        </option>
                        {data.owners
                          .filter((o) => o.id !== self)
                          .map((o) => (
                            <option key={o.id} value={o.id}>
                              {adminName(o)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <Button variant="secondary" type="submit" disabled={busy}>
                      {t.assign}
                    </Button>
                  </form>
                </>
              ) : (
                <AlertBanner
                  tone="info"
                  title={t.handledBy + " " + (flag.owner ? adminName(flag.owner) : "")}
                >
                  {t.not_owner}
                </AlertBanner>
              )}
            </section>
          ) : (
            <section className={panel}>
              <h2 className="text-lg font-bold">{t.manage}</h2>
              <form className="grid gap-4" onSubmit={(e) => submit(e, "")}>
                <AssignmentFields flag={flag} owners={data.owners} />
                <label>
                  {c.status}
                  <select
                    className={field}
                    name="start"
                    defaultValue={flag.status}
                    disabled={flag.status !== "open"}
                  >
                    {flag.status === "open" && <option value="open">{t.open}</option>}
                    <option value="in_progress">{t.in_progress}</option>
                  </select>
                </label>
                <Button variant="secondary" type="submit" disabled={busy}>
                  {t.save}
                </Button>
              </form>
              {user &&
                user !== self &&
                (target.status === "active" || target.status === "pending") && (
                  <Button
                    variant="secondary"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void confirmSuspension()}
                  >
                    <PauseIcon className="size-4" />
                    {t.suspend}
                  </Button>
                )}
              {user && target.role === "parent" && target.status === "active" && (
                <Link
                  className={"block text-center " + link}
                  to={"/" + locale + "/admin/users/customers"}
                  state={{
                    accountDetail: user,
                    recovery: true,
                    flagId: flag.id,
                  }}
                >
                  {recovery.open}
                </Link>
              )}
              <Button
                disabled={busy}
                className="w-full"
                onClick={() => {
                  fail("");
                  setMissing(false);
                  resolve(true);
                }}
              >
                <CheckIcon className="size-4" />
                {t.withNote}
              </Button>
            </section>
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

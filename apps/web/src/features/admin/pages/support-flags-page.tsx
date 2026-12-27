import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, buttonClasses, Dialog, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange, shortId } from "@/features/admin/utils/audit-format";
import {
  AssignmentFields,
  NewFlag,
  flagsPath,
  priorities,
  statuses,
  useFlagsData,
  changed,
  type Flag,
  type FlagPage,
  type Person,
} from "@/features/admin/components/support-flags";
import {
  CustomerActions,
  field,
  usersPath,
  type Customer,
  type Outcome,
} from "@/features/admin/components/customer-actions";
import { Avatar, FOCUS_RING } from "@/shared/components/parent-frame";
import {
  PlusIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  SearchIcon,
  CheckIcon,
  PauseIcon,
  InboxIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
} from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";

type Detail = Flag & {
  version: number;
  description: string;
  /** null for a flag the platform raised. */
  creator: Person | null;
  /** Of a shared login: the two places and when. */
  places: { country: string | null; timeZone: string | null; at: string }[] | null;
  history: (Pick<Flag, "owner" | "status" | "priority"> & { at: string; actor: Person | null })[];
  notes: { at: string; author: Person; text: string }[];
  resolution: null | { by: Person; at: string; outcome: string; note: string };
};
type Result = { flag: Detail; owners: Person[]; events: { createdAt: string; action: string }[] };
const empty = { search: "", priority: "", owner: "", status: "all", page: 1 };
const link = "text-primary underline font-bold " + FOCUS_RING;
const tool =
  "rounded-control px-3 py-2 font-bold text-primary disabled:opacity-50 aria-[current=page]:bg-secondary " +
  FOCUS_RING;
const panel =
  "min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 [overflow-wrap:anywhere]";
const gapLabel = "…",
  dot = " · ",
  slash = " / ";
const size = 6;
function useLabels() {
  const { dict, locale } = useI18n();
  const { flags: t, pages, audit, customers: c, staffModule: s, recovery } = dict.admin;
  const name = (person: Person | null) =>
    person ? person.name || shortId(person.id) : t.unassigned;
  const date = (at: string) =>
    new Date(at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  const roleOf = (target: Flag["target"]) =>
    target.type === "Child"
      ? t.child
      : target.role === "reviewer"
        ? c.reviewer
        : target.role
          ? audit.roles[target.role]
          : c.unavailable;
  // Only the name, also for two admins with the same one
  const adminName = (person: Person) => person.name || c.unavailable;
  const author = (person: Person | null) => (person ? name(person) : t.system);
  const reasonOf = (flag: Flag) => (flag.automatic ? t.automatic[flag.automatic] : flag.reason);
  return {
    ...{ roleOf, t, c, pages, audit, s, locale, name, date, recovery },
    ...{ adminName, author, reasonOf },
  };
}
/** The person a flag is about. Their name opens their details. */
function Account({ target }: { target: Flag["target"] }) {
  const { c, locale } = useLabels();
  const name = <bdi>{target.name || c.unavailable}</bdi>;
  if (target.type !== "User" || !target.id) return name;
  return (
    <Link
      className={link}
      to={`/${locale}/admin/users/${target.role === "parent" ? "customers" : "staff"}`}
      state={{ accountDetail: target.id }}
    >
      {name}
    </Link>
  );
}
function Chip({ value }: { value: Flag["priority"] | Flag["status"] }) {
  const { t } = useLabels();
  const Icon =
    value === "resolved"
      ? CircleCheckIcon
      : value === "open" || value === "in_progress"
        ? ClockIcon
        : value === "low"
          ? null
          : CircleAlertIcon;
  const colors = {
    low: "bg-surface-muted",
    medium: "bg-warning-tint text-warning",
    high: "bg-danger-tint text-danger",
    open: "bg-warning-tint text-warning",
    in_progress: "bg-secondary text-on-secondary",
    resolved: "bg-success-tint text-success",
  };
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold whitespace-nowrap " +
        colors[value]
      }
    >
      {Icon && <Icon className="size-3" />}
      {t[value]}
    </span>
  );
}
export function Component() {
  const session = useSession();
  if (
    session.status !== "signed-in" ||
    session.childLogin ||
    !session.account.roles.includes("platform_admin")
  )
    return null;
  return <Flags key={session.account.userId} token={session.token} self={session.account.userId} />;
}
function Flags({ token, self }: { token: string; self: string }) {
  const { t, c, pages, audit, s, adminName, reasonOf, roleOf, locale } = useLabels();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const id =
    typeof state?.flagId === "string" && /^[a-f0-9]{24}$/i.test(state.flagId) ? state.flagId : null;
  const [filters, set] = useState(empty);
  const [adding, add] = useState(false);
  const [success, show] = useState(false);
  const { status, search, priority, owner, page } = filters;
  const params = new URLSearchParams({ page: String(page), limit: String(size) });
  if (search.trim()) params.set("search", search.trim());
  if (priority) params.set("priority", priority);
  if (owner) params.set("owner", owner);
  if (status !== "all") params.set("status", status);
  const { data, reload } = useFlagsData<FlagPage>(
    id ? "" : flagsPath + "?" + params,
    token,
    search ? 250 : 0,
  );
  function update(change: Partial<typeof empty>) {
    set({ ...filters, page: 1, ...change });
    show(false);
  }
  const filtersActive = !!(priority || owner || search.trim() || status !== "all");
  const n = (v: number) => v.toLocaleString(locale);
  const range = pageRange(page, size, data?.total ?? 0);
  const retry = (
    <AlertBanner tone="danger">
      {t.error}
      <button className={"ms-3 " + link} onClick={reload}>
        {audit.retry}
      </button>
    </AlertBanner>
  );
  if (id)
    return (
      <>
        <PageTitle title={pages.supportFlags} />
        <Link to={pathname} className={"text-start " + link}>
          {pages.supportFlags}
        </Link>
        <Case key={id} id={id} token={token} self={self} />
      </>
    );
  return (
    <>
      <PageTitle title={pages.supportFlags} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[2rem] font-bold">{pages.supportFlags}</h1>
          <p className="text-sm text-ink-muted" aria-live="polite">
            {data
              ? !data.counts.all && !filtersActive
                ? t.quiet
                : [
                    n(data.counts.all) + " " + (data.counts.all === 1 ? t.singleFlag : t.flags),
                    n(data.counts.open) + " " + t.open,
                    n(data.counts.in_progress) + " " + t.in_progress,
                  ].join(dot)
              : "—"}
          </p>
        </div>
        <Button onClick={() => add(true)}>
          <PlusIcon className="size-5" />
          {t.add}
        </Button>
      </header>
      {success && <AlertBanner tone="success">{t.added}</AlertBanner>}
      <div className="grid grid-cols-2 gap-3 text-sm font-bold lg:grid-cols-[4fr_1fr_1fr]">
        <label className="col-span-2 lg:col-span-1">
          {c.search}
          <span className="relative block">
            <SearchIcon className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              className={field + " ps-10"}
              type="search"
              value={search}
              autoComplete="off"
              maxLength={100}
              placeholder={t.search}
              onChange={(e) => update({ search: e.target.value })}
            />
          </span>
        </label>
        <label>
          {t.priority}
          <select
            className={field}
            value={priority}
            onChange={(e) => update({ priority: e.target.value })}
          >
            <option value="">{t.any}</option>
            {priorities.map((p) => (
              <option key={p} value={p}>
                {t[p]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.owner}
          <select
            className={field}
            value={owner}
            onChange={(e) => update({ owner: e.target.value })}
          >
            <option value="">{t.anyone}</option>
            <option value="unassigned">{t.unassigned}</option>
            {data?.owners.map((o) => (
              <option key={o.id} value={o.id}>
                {adminName(o)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label={c.status}>
        {(["all", ...statuses] as const).map((k) => (
          <button
            key={k}
            className={
              "rounded-full border border-ink-muted px-4 py-3 font-semibold aria-[current=page]:border-primary aria-[current=page]:bg-secondary aria-[current=page]:text-primary " +
              FOCUS_RING
            }
            aria-current={status === k ? "page" : undefined}
            onClick={() => update({ status: k })}
          >
            {t[k]}
            {dot}
            {data ? n(data.counts[k]) : "—"}
          </button>
        ))}
        {filtersActive && (
          <button className={"ms-auto " + link} onClick={() => update(empty)}>
            {c.clear}
          </button>
        )}
      </nav>
      {data === null ? (
        retry
      ) : data?.total === 0 ? (
        <section className={panel + " grid justify-items-center py-16"}>
          <InboxIcon className="size-20 rounded-full bg-secondary p-5 text-primary" />
          <h2 className="text-lg font-bold">{filtersActive ? t.filtered : t.empty}</h2>
          {!filtersActive && (
            <p className="max-w-xs text-center text-sm text-ink-muted">{t.emptyHint}</p>
          )}
        </section>
      ) : (
        <section
          className="min-w-0 overflow-hidden rounded-card border border-line bg-surface text-sm"
          aria-busy={!data}
        >
          <ResizableTable
            name="support-flags"
            className="w-full min-w-[625px] max-lg:text-xs [&_td]:px-2 [&_td]:py-4 lg:[&_td]:px-4 [&_th]:px-2 [&_th]:py-3 [&_th]:text-start lg:[&_th]:px-4"
          >
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                {[t.user, t.reason, t.priority, t.owner, c.status, t.date, s.details].map((h) => (
                  <th key={h}>{h === s.details ? <span className="sr-only">{h}</span> : h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!data &&
                Array.from({ length: size }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={7}>
                      <Skeleton className="h-7" />
                    </td>
                  </tr>
                ))}
              {data?.items.map((row) => (
                <tr key={row.id} className="hover:bg-surface-muted">
                  <td>
                    <div className="flex items-center gap-2">
                      {row.target.name && <Avatar name={row.target.name} size="top" letters={2} />}
                      <div>
                        <div className="max-w-36 font-bold break-words">
                          <Account target={row.target} />
                        </div>
                        <small>{roleOf(row.target)}</small>
                      </div>
                    </div>
                  </td>
                  <td className="max-w-52 break-words">
                    <span className="block">
                      <bdi>{reasonOf(row)}</bdi>
                    </span>
                    {row.automatic && <small className="text-ink-muted">{t.system}</small>}
                  </td>
                  <td>
                    <Chip value={row.priority} />
                  </td>
                  <td className="max-w-32 break-words">
                    {row.owner ? adminName(row.owner) : t.unassigned}
                  </td>
                  <td>
                    <Chip value={row.status} />
                  </td>
                  <td>
                    <time dateTime={row.createdAt}>
                      {new Date(row.createdAt).toLocaleDateString(locale, {
                        day: "numeric",
                        month: "short",
                      })}
                    </time>
                  </td>
                  <td>
                    <button
                      aria-label={t.view + " " + reasonOf(row)}
                      className={buttonClasses("secondary") + " !min-h-10 !px-4 !py-1"}
                      onClick={() => {
                        show(false);
                        void navigate(pathname, { state: { flagId: row.id } });
                      }}
                    >
                      {t.view}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </ResizableTable>
          {data && (
            <nav aria-label={audit.pagesLabel} className="flex flex-wrap items-center gap-1 p-3">
              <bdi className="me-auto">
                {[n(range.from), n(range.to)].join("–") + slash + n(data.total)}
              </bdi>
              <button
                className={tool}
                disabled={page <= 1}
                aria-label={audit.previous}
                onClick={() => update({ page: page - 1 })}
              >
                <ChevronBackIcon className="size-4" />
              </button>
              {pageList(page, data.pages).map((p, i) =>
                p === "gap" ? (
                  <span key={"gap" + i}>{gapLabel}</span>
                ) : (
                  <button
                    key={p}
                    className={tool}
                    aria-current={p === page ? "page" : undefined}
                    onClick={() => update({ page: p })}
                  >
                    {n(p)}
                  </button>
                ),
              )}
              <button
                className={tool}
                disabled={page >= data.pages}
                aria-label={audit.next}
                onClick={() => update({ page: page + 1 })}
              >
                <ChevronForwardIcon className="size-4" />
              </button>
            </nav>
          )}
        </section>
      )}
      {adding && (
        <NewFlag
          token={token}
          owners={data?.owners}
          close={() => add(false)}
          finish={() => {
            add(false);
            update(empty);
            show(true);
            reload();
          }}
        />
      )}
    </>
  );
}
function Case({ id, token, self }: { id: string; token: string; self: string }) {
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

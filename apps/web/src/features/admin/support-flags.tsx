import { useState, useEffect, type FormEvent } from "react";
import { Link } from "react-router";
import { Dialog, Button, AlertBanner, Skeleton } from "@tibyan/ui";
import { useI18n } from "@/i18n/locale-data";
import { apiRequest } from "@/lib/api/client";
import { field, usersPath, type Customer } from "./customer-actions";
import { shortId } from "./audit-format";

const separator = " · ",
  removeMark = " ×";
export const flagsPath = "/api/v1/admin/support-flags";
export const statuses = ["open", "in_progress", "resolved"] as const;
export const priorities = ["low", "medium", "high"] as const;
export type Person = { id: string; name: string | null };
type Status = (typeof statuses)[number];
type Priority = (typeof priorities)[number];
export type Summary = { _id: string; status: Status; priority: Priority };
export type Flag = {
  id: string;
  reference: string;
  reason: string;
  owner: Person | null;
  priority: Priority;
  status: Status;
  createdAt: string;
  target: {
    type: "User" | "Child";
    name: string | null;
    id?: string;
    role?: Customer["role"];
    status?: Customer["status"];
  };
};
export type FlagPage = {
  items: Flag[];
  total: number;
  pages: number;
  owners: Person[];
  counts: Record<Status | "all", number>;
};
export function changed() {
  window.dispatchEvent(new Event("support-flags-changed"));
}
export function useFlagsData<T>(path: string, token: string, delay = 0) {
  const [version, set] = useState(0);
  const [result, save] = useState<{ key: string; data: T | null }>();
  const key = version + " " + path;
  useEffect(() => {
    if (!path) return;
    let live = true;
    const timer = setTimeout(
      () =>
        void apiRequest<T>(path, { token }).then((r) => {
          if (live) save({ key, data: r.ok ? r.data : null });
        }),
      delay,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, key, delay, token]);
  return { data: result?.key === key ? result.data : undefined, reload: () => set((v) => v + 1) };
}
export function FlagLinks({ flags }: { flags?: Summary[] }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.flags;
  return (
    <div className="grid gap-1 text-xs">
      {flags
        ? flags.length
          ? flags.map((flag) => (
              <Link
                key={flag._id}
                state={{ flagId: flag._id }}
                to={"/" + locale + "/admin/support-flags"}
                className={
                  "w-fit rounded-control px-2 py-1 font-bold underline " +
                  (flag.priority === "high"
                    ? "bg-danger-tint text-danger"
                    : "bg-warning-tint text-warning")
                }
              >
                {t[flag.status]} {separator}
                {t[flag.priority]}
              </Link>
            ))
          : t.none
        : dict.admin.customers.unavailable}
    </div>
  );
}
export function AssignmentFields({ owners, flag }: { owners: Person[]; flag?: Flag }) {
  const { flags: t, customers } = useI18n().dict.admin;
  const old = flag?.owner;
  return (
    <div
      className={flag ? "grid gap-3 [&>label:last-child]:order-first" : "grid gap-3 sm:grid-cols-2"}
    >
      <label>
        {t.priority}
        <select className={field} required name="priority" defaultValue={flag?.priority ?? ""}>
          <option value="" disabled>
            {customers.select}
          </option>
          {priorities.map((k) => (
            <option key={k} value={k}>
              {t[k]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t.owner}
        <select className={field} name="owner" defaultValue={old?.id ?? ""}>
          <option value="">{t.unassigned}</option>
          {old && !owners.some((o) => o.id === old.id) && (
            <option disabled value={old.id}>
              {old.name} {customers.unavailable}
            </option>
          )}
          {owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} {shortId(o.id)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
export function NewFlag({
  token,
  rows,
  owners,
  close,
  finish,
}: {
  token: string;
  rows?: Customer[];
  owners?: Person[];
  close: () => void;
  finish: () => void;
}) {
  const { flags: t, customers: c, audit } = useI18n().dict.admin;
  const [kind, type] = useState("User");
  const [search, query] = useState("");
  const [target, pick] = useState<Person>();
  const [busy, send] = useState(false);
  const [error, fail] = useState("");
  const [key, reopen] = useState(0);
  const available = useFlagsData<FlagPage>(owners ? "" : flagsPath + "?limit=1", token);
  const options = owners ?? available.data?.owners;
  const term = search.trim();
  const path =
    term.length >= 2 && !target
      ? (kind === "Child"
          ? "/api/v1/admin/children?scope=support"
          : usersPath + "?scope=customers") +
        "&limit=10&search=" +
        encodeURIComponent(term)
      : "";
  const { data, reload } = useFlagsData<{ users?: Person[]; children?: Person[] }>(
    path,
    token,
    300,
  );
  const matches = data?.users ?? data?.children;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !options || (!target && !rows)) return;
    const form = new FormData(e.currentTarget);
    send(true);
    fail("");
    const result = await apiRequest(flagsPath, {
      token,
      method: "POST",
      body: {
        targetType: kind,
        targetIds: rows ? rows.map((r) => r.id) : [target?.id],
        reason: form.get("reason"),
        description: form.get("description"),
        priority: form.get("priority"),
        owner: form.get("owner") || null,
      },
    });
    if (result.ok) {
      changed();
      finish();
    } else {
      fail(result.error.kind === "conflict" ? t.conflict : t.failed);
      send(false);
    }
  }
  return (
    <Dialog
      key={key}
      open
      title={t.add}
      closeLabel={c.cancel}
      onClose={() => (busy ? reopen((v) => v + 1) : close())}
    >
      <form onSubmit={(e) => void submit(e)} className="grid gap-4 text-sm font-semibold">
        {rows ? (
          <>
            <p>{t.bulk}</p>
            <p className="break-words">{rows.map((r) => r.name || r.email).join(", ")}</p>
          </>
        ) : (
          <>
            <label>
              {t.user}
              <select
                className={field}
                value={kind}
                onChange={(e) => {
                  type(e.target.value);
                  query("");
                  pick(undefined);
                }}
              >
                <option value="User">{t.account}</option>
                <option value="Child">{t.child}</option>
              </select>
            </label>
            {target ? (
              <button
                type="button"
                className="rounded-control bg-secondary p-3 text-on-secondary"
                onClick={() => pick(undefined)}
              >
                {target.name} {shortId(target.id)} {removeMark}
              </button>
            ) : (
              <>
                <label>
                  {t.find}
                  <input
                    type="search"
                    autoComplete="off"
                    maxLength={50}
                    className={field}
                    value={search}
                    onChange={(e) => query(e.target.value)}
                  />
                </label>
                {term.length < 2 ? (
                  <small>{c.min}</small>
                ) : data === null ? (
                  <button type="button" onClick={reload}>
                    {audit.retry}
                  </button>
                ) : !matches ? (
                  <Skeleton className="h-10" />
                ) : !matches.length ? (
                  <p>{c.unavailable}</p>
                ) : (
                  <div className="grid max-h-36 overflow-auto">
                    {matches.map((m) => (
                      <button
                        type="button"
                        className="p-2 text-start hover:bg-secondary"
                        key={m.id}
                        onClick={() => pick(m)}
                      >
                        {m.name || c.unavailable} {shortId(m.id)}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
        <label>
          {t.reason}
          <input className={field} name="reason" maxLength={160} required autoComplete="off" />
        </label>
        <label>
          {t.description}
          <textarea className={field} rows={3} name="description" maxLength={2000} required />
        </label>
        {options ? (
          <AssignmentFields owners={options} />
        ) : available.data === null ? (
          <button type="button" onClick={available.reload}>
            {audit.retry}
          </button>
        ) : (
          <Skeleton className="h-14" />
        )}
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}
        <div className="flex justify-end gap-4">
          <button type="button" disabled={busy} onClick={close}>
            {c.cancel}
          </button>
          <Button type="submit" disabled={busy || !options || (!target && !rows)}>
            {t.create}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

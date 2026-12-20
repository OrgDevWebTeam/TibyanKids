import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { AlertBanner, Button, buttonClasses, Dialog, Skeleton } from "@tibyan/ui";
import {
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CloseIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  LockIcon,
  ShieldCheckIcon,
} from "@/features/dashboard/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/features/dashboard/parent-frame";
import { useI18n } from "@/i18n/locale-data";
import { apiRequest, type ApiError } from "@/lib/api/client";
import { shortId } from "@/features/admin/audit-format";
import { field } from "@/features/admin/customer-actions";
import { ReauthDialog } from "@/features/admin/reauth-dialog";
import { changed } from "@/features/admin/support-flags";

// Account recovery for a parent (docs/contracts/admin-account-recovery.md). The API decides every
// step; this only shows the case it sends back.

const sources = ["phone", "email", "in_person"] as const;
const reasons = ["lost_email", "lost_password", "account_compromised", "other"] as const;
type CheckKey = "name" | "child" | "phone" | "school";
type Proof = {
  verifiedAt: string | null;
  remainingMs: number | null;
  resendMs: number;
  sendsLeft: number;
  attemptsLeft: number;
};
export type RecoveryCase = {
  id: string;
  reference: string;
  version: number;
  status: "active" | "verification_failed" | "stopped" | "expired" | "completed";
  source: (typeof sources)[number];
  reason: (typeof reasons)[number];
  openedAt: string;
  pausedUntil: string | null;
  account: { id: string; name: string | null; email: string; children: number } | null;
  flag: { id: string; reference: string; status: string } | null;
  identity: {
    required: number;
    matched: number;
    checks: { key: CheckKey; available: boolean; matched: boolean }[];
  };
  sms: Proof & { available: boolean; ending: string | null };
  newEmail: string | null;
  email: Proof;
  result: null | {
    auditId: string;
    at: string;
    by: string | null;
    reset: "pending" | "sent" | "failed";
    flagResolved: boolean;
  };
};
type Status = {
  account: { id: string; name: string | null; email: string };
  eligible: boolean;
  pausedUntil: string | null;
  smsAvailable: boolean;
  case: RecoveryCase | null;
};
type Act = (
  path: string,
  body?: Record<string, unknown>,
) => Promise<{ matched?: boolean; verified?: boolean } | null>;

const base = "/api/v1/admin/recovery";
const panel =
  "min-w-0 space-y-5 rounded-card border border-line bg-surface p-5 [overflow-wrap:anywhere]";
const link = "font-bold text-primary underline " + FOCUS_RING;
const dot = " · ",
  slash = " / ",
  point = ". ",
  mask = "•••• ";

function useText() {
  const { dict, locale } = useI18n();
  const date = (at: string) =>
    new Date(at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  return {
    t: dict.admin.recovery,
    admin: dict.admin,
    locale,
    date,
    n: (value: number) => value.toLocaleString(locale),
  };
}

/** Milliseconds left of `ms`, which were right at `since`. Ticks while there is something left. */
function useLeft(ms: number | null, since: number) {
  const [now, tick] = useState(since);
  const left = Math.max(0, (ms ?? 0) - Math.max(0, now - since));
  const running = left > 0;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, since]);
  return left;
}
const clock = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
};

/** The furthest step this case allows. */
function reachable(found: RecoveryCase | null | undefined): number {
  if (!found || found.status !== "active") return found?.status === "verification_failed" ? 2 : 1;
  if (found.identity.matched < found.identity.required) return 1;
  return found.sms.verifiedAt ? 3 : 2;
}

export function AccountRecovery({
  token,
  userId,
  flagId,
  back,
}: {
  token: string;
  userId: string;
  flagId?: string;
  back: () => void;
}) {
  const { t, admin } = useText();
  const [loaded, set] = useState<{ at: number; data: Status | null }>();
  const [revision, refresh] = useState(0);
  const [busy, send] = useState(false);
  const [problem, fail] = useState<string>();
  const [stopping, stop] = useState(false);
  const [again, restart] = useState(false);
  // The step on the screen. The case says how far it may go.
  const [at, go] = useState<number>();
  useEffect(() => {
    let live = true;
    void apiRequest<Status>(base + "?userId=" + userId, { token }).then((r) => {
      if (!live) return;
      set({ at: Date.now(), data: r.ok ? r.data : null });
      // Opens where the case is. After that only the administrator moves on.
      if (r.ok) go((step) => step ?? reachable(r.data.case));
    });
    return () => {
      live = false;
    };
  }, [token, userId, revision]);
  const explain = useCallback(
    (e: ApiError) =>
      e.code && Object.hasOwn(t.errors, e.code)
        ? t.errors[e.code as keyof typeof t.errors]
        : e.kind === "invalid"
          ? admin.customers.invalid
          : t.errors.unknown,
    [t, admin],
  );
  const data = loaded?.data;
  const found = data?.case;
  const open = found && (found.status === "active" || found.status === "verification_failed");

  const post = async (path: string, body: Record<string, unknown>) => {
    if (busy) return null;
    send(true);
    fail(undefined);
    const result = await apiRequest<{ case: RecoveryCase; matched?: boolean; verified?: boolean }>(
      base + path,
      { token, method: "POST", body },
    );
    send(false);
    if (!result.ok) {
      fail(explain(result.error));
      refresh((v) => v + 1);
      return null;
    }
    set((old) =>
      old?.data ? { at: Date.now(), data: { ...old.data, case: result.data.case } } : old,
    );
    if (result.data.case.status === "verification_failed") changed();
    return result.data;
  };
  const act: Act = (path, body = {}) =>
    found
      ? post("/" + found.id + path, { version: found.version, ...body })
      : Promise.resolve(null);

  if (!data)
    return data === null ? (
      <AlertBanner tone="danger">
        {t.loadError}
        <button className={"ms-3 " + link} onClick={() => refresh((v) => v + 1)}>
          {admin.audit.retry}
        </button>
      </AlertBanner>
    ) : (
      <Skeleton className="h-96" />
    );

  const done = found?.status === "completed" && !again;
  const furthest = reachable(found);
  const shown = done ? 5 : Math.min(at ?? furthest, furthest);
  const account = data.account;
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h1 className="text-[2rem] font-bold">{t.title}</h1>
          <p className="text-sm text-ink-muted">
            <bdi>{account.name ?? shortId(account.id)}</bdi>
            {dot}
            {admin.audit.roles.parent}
            {dot}
            <bdi>{account.email}</bdi>
            {(open || done) && (
              <>
                {dot}
                {t.case} <bdi>{found.reference}</bdi>
              </>
            )}
          </p>
        </div>
        {found?.status === "active" ? (
          <Button variant="ghost" disabled={busy} onClick={() => stop(true)}>
            <CloseIcon className="size-5" />
            {t.stop}
          </Button>
        ) : (
          !done && (
            <Button variant="ghost" onClick={back}>
              {t.backToUser}
            </Button>
          )
        )}
      </header>
      <Steps at={shown} failed={found?.status === "verification_failed"} />
      {problem && (
        <AlertBanner tone="danger">
          <span>{problem}</span>
        </AlertBanner>
      )}
      <div className="grid items-start gap-5 text-sm lg:grid-cols-[minmax(0,2.3fr)_minmax(260px,1fr)]">
        {done ? (
          <Completed found={found} back={back} again={() => restart(true)} />
        ) : !open ? (
          <Start
            status={data}
            busy={busy}
            submit={(values) => {
              go(1);
              void post("", { userId, ...(flagId ? { flagId } : {}), ...values }).then(
                (r) => r && restart(false),
              );
            }}
          />
        ) : shown === 1 ? (
          <Identity
            found={found}
            busy={busy}
            act={act}
            stop={() => stop(true)}
            next={() => go(2)}
          />
        ) : shown === 2 ? (
          <Verification
            key={found.status}
            found={found}
            since={loaded.at}
            busy={busy}
            act={act}
            back={() => go(1)}
            next={() => go(3)}
          />
        ) : (
          <Review
            token={token}
            found={found}
            since={loaded.at}
            busy={busy}
            act={act}
            back={() => go(2)}
            settled={() => {
              changed();
              refresh((v) => v + 1);
            }}
          />
        )}
        {(open || done) && <Details found={found} />}
      </div>
      {stopping && (
        <Dialog
          open
          title={t.stop}
          closeLabel={admin.customers.cancel}
          onClose={() => stop(false)}
          actions={
            <>
              <Button variant="ghost" onClick={() => stop(false)}>
                {t.keep}
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  void act("/stop").then(() => {
                    stop(false);
                    go(1);
                  })
                }
              >
                {t.stop}
              </Button>
            </>
          }
        >
          {t.stopHelp}
        </Dialog>
      )}
    </>
  );
}

function Steps({ at, failed }: { at: number; failed: boolean }) {
  const { t, n } = useText();
  return (
    <ol
      aria-label={t.steps}
      className="flex flex-wrap gap-x-6 gap-y-3 rounded-card border border-line bg-surface p-4 text-sm font-bold"
    >
      {[t.identity, t.verification, t.review, t.confirm].map((label, i) => {
        const step = i + 1;
        const wrong = failed && step === 2;
        const past = step < at;
        return (
          <li
            key={label}
            aria-current={step === at ? "step" : undefined}
            className={"flex items-center gap-2 " + (step > at ? "text-ink-muted" : "")}
          >
            <span
              className={
                "grid size-8 place-items-center rounded-full " +
                (wrong
                  ? "bg-danger-tint text-danger"
                  : past
                    ? "bg-success-tint text-success"
                    : step === at
                      ? "bg-primary text-on-primary"
                      : "bg-surface-muted")
              }
            >
              {wrong ? (
                <CloseIcon className="size-4" />
              ) : past ? (
                <CheckIcon className="size-4" />
              ) : (
                n(step)
              )}
            </span>
            {label}
            {(wrong || past) && <span className="sr-only">{wrong ? t.failed : t.done}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Start({
  status,
  busy,
  submit,
}: {
  status: Status;
  busy: boolean;
  submit: (values: Record<string, FormDataEntryValue>) => void;
}) {
  const { t, date } = useText();
  const last = status.case?.status;
  const blocked = !status.eligible || !!status.pausedUntil;
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">{t.start}</h2>
      {(last === "stopped" || last === "expired") && (
        <p role="status" className="font-semibold">
          {t[last]}
        </p>
      )}
      {!status.eligible && <AlertBanner tone="warning">{t.errors.not_eligible}</AlertBanner>}
      {status.pausedUntil && (
        <AlertBanner tone="danger" title={t.errors.recovery_paused}>
          {t.pausedUntil} {date(status.pausedUntil)}
        </AlertBanner>
      )}
      {!status.smsAvailable && (
        <AlertBanner tone="warning" title={t.noSmsTitle}>
          {t.noSms}
        </AlertBanner>
      )}
      <form
        className="grid gap-4 font-semibold sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <label>
          {t.source}
          <select className={field} name="source" defaultValue="phone">
            {sources.map((key) => (
              <option key={key} value={key}>
                {t.sources[key]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.reason}
          <select className={field} name="reason" required defaultValue="">
            <option value="" disabled>
              {t.choose}
            </option>
            {reasons.map((key) => (
              <option key={key} value={key}>
                {t.reasons[key]}
              </option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-2 sm:justify-self-end">
          <Button type="submit" disabled={busy || blocked}>
            {t.start}
          </Button>
        </div>
      </form>
    </section>
  );
}

function Tag({ tone, children }: { tone: "info" | "success"; children: ReactNode }) {
  const Icon = tone === "info" ? LoaderCircleIcon : ShieldCheckIcon;
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold " +
        (tone === "info" ? "bg-info-tint text-info" : "bg-success-tint text-success")
      }
    >
      <Icon className="size-3.5" />
      {children}
    </span>
  );
}

function Identity({
  found,
  busy,
  act,
  stop,
  next,
}: {
  found: RecoveryCase;
  busy: boolean;
  act: Act;
  stop: () => void;
  next: () => void;
}) {
  const { t, n } = useText();
  const [asking, ask] = useState<CheckKey>();
  const [mismatch, setMismatch] = useState<CheckKey>();
  const { checks, matched, required } = found.identity;
  const left = Math.max(0, required - matched);
  const reachable = checks.filter((check) => check.available).length >= required;
  const locked = !!found.sms.verifiedAt;
  async function compare(check: CheckKey, body: Record<string, unknown>) {
    const result = await act("/identity", { check, ...body });
    setMismatch(result?.matched === false && check !== "name" ? check : undefined);
    if (result?.matched) ask(undefined);
  }
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">{n(1) + point + t.identityTitle}</h2>
      <p className="text-ink-muted">{t.identityHelp}</p>
      <ul className="space-y-5">
        {checks.map(({ key, available, matched: ok }) => {
          const compared = key === "child" || key === "phone";
          return (
            <li key={key} className="space-y-3">
              <label
                className={
                  "flex w-fit items-center gap-3 font-bold " + (available ? "" : "text-ink-muted")
                }
              >
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={ok}
                  disabled={!available || busy || locked}
                  aria-describedby={available ? undefined : "check-" + key}
                  onChange={() =>
                    compared
                      ? !ok && ask(asking === key ? undefined : key)
                      : void compare(key, { matched: !ok })
                  }
                />
                {t.checks[key]}
              </label>
              {!available && (
                <p id={"check-" + key} className="ms-8 text-xs text-ink-muted">
                  {t.missing[key]}
                </p>
              )}
              {asking === key && !ok && (
                <form
                  className="ms-8 flex flex-wrap items-end gap-3 rounded-control bg-surface-muted p-3 font-semibold"
                  onSubmit={(e: FormEvent<HTMLFormElement>) => {
                    e.preventDefault();
                    void compare(key, Object.fromEntries(new FormData(e.currentTarget)));
                  }}
                >
                  {key === "child" ? (
                    <>
                      <label>
                        {t.firstName}
                        <input
                          className={field}
                          name="firstName"
                          maxLength={80}
                          autoComplete="off"
                          required
                        />
                      </label>
                      <label>
                        {t.birth}
                        <input className={field} type="date" name="dateOfBirth" required />
                      </label>
                    </>
                  ) : (
                    <label>
                      {t.digits}
                      <input
                        className={field}
                        name="lastDigits"
                        inputMode="numeric"
                        pattern="[0-9]{2}"
                        maxLength={2}
                        autoComplete="off"
                        dir="ltr"
                        required
                      />
                    </label>
                  )}
                  <Button type="submit" variant="secondary" disabled={busy}>
                    {t.compare}
                  </Button>
                  <small className="w-full text-ink-muted">{t.compareHelp}</small>
                  {mismatch === key && (
                    <p role="alert" className="w-full text-danger">
                      {t.mismatch}
                    </p>
                  )}
                </form>
              )}
            </li>
          );
        })}
      </ul>
      <p className="flex flex-wrap items-center gap-2 font-bold" aria-live="polite">
        <Tag tone={left ? "info" : "success"}>{left ? t.inProgress : t.ready}</Tag>
        {n(matched) + slash + n(required) + " " + t.required}
      </p>
      <AlertBanner tone="info" title={t.neverTitle}>
        {t.never}
      </AlertBanner>
      {!reachable && (
        <AlertBanner tone="warning" title={t.blockedTitle}>
          {t.blocked}
        </AlertBanner>
      )}
      <div className="flex flex-wrap items-start justify-end gap-4">
        <Button variant="ghost" disabled={busy} onClick={stop}>
          {t.stop}
        </Button>
        <div className="grid justify-items-end gap-2">
          <Button disabled={busy || left > 0} onClick={next}>
            {t.continue}
          </Button>
          {left > 0 && (
            <small className="flex items-center gap-1 text-ink-muted">
              <LockIcon className="size-4" />
              {t.needed} {n(left)}
            </small>
          )}
        </div>
      </div>
    </section>
  );
}

/** Only the digits of a typed or pasted code, with Arabic digits as 0-9. */
const digitsOf = (text: string) =>
  text.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/\D/g, "");

/** The digits a caller reads back: one real input under the design's boxes. */
function CodeInput({
  label,
  length,
  value,
  change,
  invalid,
  disabled,
}: {
  label: string;
  length: number;
  value: string;
  change: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="block w-fit font-bold">
      {label}
      <span
        dir="ltr"
        className="relative mt-2 flex gap-2 rounded-control focus-within:outline-3 focus-within:outline-offset-4 focus-within:outline-focus"
      >
        {Array.from({ length }, (_, i) => (
          <span
            key={i}
            aria-hidden
            className={
              "grid h-12 w-11 place-items-center rounded-control border bg-surface text-xl font-bold " +
              (invalid ? "border-danger" : "border-ink-muted")
            }
          >
            {value[i]}
          </span>
        ))}
        <input
          className="absolute inset-0 w-full cursor-text opacity-0"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          aria-invalid={invalid}
          disabled={disabled}
          onChange={(e) => change(digitsOf(e.target.value).slice(0, length))}
        />
      </span>
    </label>
  );
}

/** Enter a code, or send another one when the API allows it. */
function CodeStep({
  proof,
  since,
  length,
  label,
  sentTo,
  busy,
  check,
  resend,
}: {
  proof: Proof;
  since: number;
  length: number;
  label: string;
  sentTo: ReactNode;
  busy: boolean;
  check: (code: string) => Promise<boolean | undefined>;
  resend: () => void;
}) {
  const { t, n } = useText();
  const [code, type] = useState("");
  const [wrong, setWrong] = useState(false);
  const left = useLeft(proof.remainingMs, since);
  const wait = useLeft(proof.resendMs, since);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void check(code).then((ok) => {
          type("");
          setWrong(ok === false);
        });
      }}
    >
      <CodeInput
        label={label}
        length={length}
        value={code}
        change={(value) => {
          type(value);
          setWrong(false);
        }}
        invalid={wrong}
        disabled={busy || !left}
      />
      <p className="text-ink-muted">
        {sentTo}
        {dot}
        {left ? (
          <>
            {t.expires} <bdi>{clock(left)}</bdi>
          </>
        ) : (
          t.codeExpired
        )}
      </p>
      {wrong && (
        <p role="alert" className="flex items-center gap-1 text-danger">
          <CircleAlertIcon className="size-4" />
          {t.wrong} {n(proof.attemptsLeft)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" disabled={busy || !left || code.length < length}>
          {t.check}
        </Button>
        <Button
          variant="ghost"
          type="button"
          disabled={busy || wait > 0 || !proof.sendsLeft || !proof.attemptsLeft}
          onClick={() => {
            setWrong(false);
            resend();
          }}
        >
          {t.resend} {wait > 0 && clock(wait)}
        </Button>
      </div>
    </form>
  );
}

function Verification({
  found,
  since,
  busy,
  act,
  back,
  next,
}: {
  found: RecoveryCase;
  since: number;
  busy: boolean;
  act: Act;
  back: () => void;
  next: () => void;
}) {
  const { t, n, date, locale } = useText();
  const { sms, identity } = found;
  const failed = found.status === "verification_failed";
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">{n(2) + point + t.smsTitle}</h2>
      <p className="text-ink-muted">{t.smsHelp}</p>
      <p className="flex flex-wrap items-center gap-2 text-ink-muted">
        <Tag tone="success">{t.ready}</Tag>
        {t.identity}
        {dot}
        {n(identity.matched) + slash + n(identity.checks.length) + " " + t.matched}
      </p>
      {failed ? (
        <>
          <p className="flex items-center gap-1 text-danger">
            <CircleAlertIcon className="size-4" />
            {t.wrong} {n(0)}
          </p>
          <AlertBanner tone="danger" title={t.failedTitle}>
            {t.failedHelp}
            {found.pausedUntil && (
              <span className="block">
                {t.pausedUntil} {date(found.pausedUntil)}
              </span>
            )}
          </AlertBanner>
        </>
      ) : sms.verifiedAt ? (
        <AlertBanner tone="success" title={t.verifiedTitle}>
          {t.verifiedHelp}
        </AlertBanner>
      ) : !sms.available ? (
        <AlertBanner tone="warning" title={t.noSmsTitle}>
          {t.noSms}
        </AlertBanner>
      ) : sms.remainingMs === null ? (
        <Button disabled={busy || !sms.sendsLeft} onClick={() => void act("/sms")}>
          {t.sendSms}
        </Button>
      ) : (
        <CodeStep
          proof={sms}
          since={since}
          length={4}
          label={t.readBack}
          sentTo={
            <>
              {t.sentSms} <bdi dir="ltr">{mask + (sms.ending ?? "")}</bdi>
            </>
          }
          busy={busy}
          check={(code) => act("/sms/verify", { code }).then((r) => r?.verified)}
          resend={() => void act("/sms")}
        />
      )}
      <div className="flex flex-wrap items-center justify-end gap-4">
        {failed ? (
          <>
            <Button variant="ghost" disabled={busy} onClick={() => void act("/stop")}>
              {t.close}
            </Button>
            {found.flag && (
              <Link
                className={buttonClasses("secondary")}
                to={"/" + locale + "/admin/support-flags"}
                state={{ flagId: found.flag.id }}
              >
                <CircleHelpIcon className="size-5" />
                {t.viewFlag}
              </Link>
            )}
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={back}>
              {t.back}
            </Button>
            <Button disabled={busy || !sms.verifiedAt} onClick={next}>
              {t.toReview}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

function Review({
  token,
  found,
  since,
  busy,
  act,
  back,
  settled,
}: {
  token: string;
  found: RecoveryCase;
  since: number;
  busy: boolean;
  act: Act;
  back: () => void;
  settled: () => void;
}) {
  const { t, n, admin } = useText();
  const [editing, edit] = useState(!found.newEmail);
  const [agreed, agree] = useState(false);
  const [note, write] = useState("");
  const [confirming, confirm] = useState(false);
  const proven = !!found.email.verifiedAt && !!found.newEmail && !editing;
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
      {editing ? (
        <form
          className="grid gap-3 font-semibold"
          onSubmit={(e) => {
            e.preventDefault();
            const email = new FormData(e.currentTarget).get("email");
            void act("/email", { email }).then((r) => r && edit(false));
          }}
        >
          <label>
            {t.newEmail}
            <input
              className={field}
              type="email"
              name="email"
              dir="ltr"
              autoComplete="off"
              maxLength={254}
              defaultValue={found.newEmail ?? ""}
              required
            />
          </label>
          <p className="font-normal text-ink-muted">{t.emailHelp}</p>
          <Button type="submit" className="justify-self-start" disabled={busy}>
            {t.sendEmail}
          </Button>
        </form>
      ) : !proven ? (
        <>
          <CodeStep
            key={found.newEmail}
            proof={found.email}
            since={since}
            length={6}
            label={t.readBack}
            sentTo={
              <>
                {t.sentEmail} <bdi>{found.newEmail}</bdi>
              </>
            }
            busy={busy}
            check={(code) => act("/email/verify", { code }).then((r) => r?.verified)}
            resend={() => void act("/email", { email: found.newEmail })}
          />
          <button className={link} onClick={() => edit(true)}>
            {t.otherEmail}
          </button>
        </>
      ) : (
        <>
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
        </>
      )}
      <div className="flex flex-wrap items-center justify-end gap-4">
        <Button variant="ghost" onClick={back}>
          {t.back}
        </Button>
        <Button
          disabled={busy || !proven || !agreed || (needsNote && !note.trim())}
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

function Completed({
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

function Details({ found }: { found: RecoveryCase }) {
  const { t, n, date } = useText();
  const { identity, sms, account } = found;
  const failed = found.status === "verification_failed";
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
      !!sms.verifiedAt,
      t.phoneCode,
      failed
        ? t.failedPaused
        : sms.verifiedAt
          ? t.ready
          : sms.remainingMs !== null
            ? t.sent
            : t.notSent,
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
            {t.childCount} {n(account?.children ?? 0)}
          </span>
        </div>
      </div>
      <ul className="space-y-5">
        {items.map(([ok, label, value]) => {
          const bad = failed && label === t.phoneCode;
          const Icon = bad ? LockIcon : ok ? CircleCheckIcon : CircleAlertIcon;
          return (
            <li key={label} className="flex gap-3">
              <Icon
                className={
                  "size-8 shrink-0 rounded-full p-1.5 text-ink " +
                  (bad ? "bg-danger-fill" : ok ? "bg-success-fill" : "bg-warning-fill")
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

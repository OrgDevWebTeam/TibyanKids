import { AlertBanner, Button, Skeleton, TextField } from "@tibyan/ui";
import { useEffect, useId, useState } from "react";
import { PageTitle } from "@/shared/components/page-title";
import { EmailAudience, useReach } from "@/features/admin/components/email-audience";
import { type Customer } from "@/features/admin/components/customer-actions";
import {
  emptyNews,
  getClosed,
  getEmails,
  readNews,
  sendStatusEmail,
  sendTest,
  targetOf,
  leftOut,
  outcomeOf,
  type Automatic,
  type ClosedState,
  type Emails,
  type NewsDraft,
  type SentNews,
} from "@/features/admin/utils/emails";
import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import { fill } from "@/shared/utils/auth-rules";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";

// Emails (docs/contracts/admin-emails.md): news to the
// people who turned it on, offers with a coupon, messages to chosen people, and the email about a suspended or deactivated account once more.

const DOT = " · ";
const PANEL = "min-w-0 space-y-5 rounded-card border border-line bg-surface p-5 lg:p-6";
const LINK = `min-h-9 rounded-lg px-2 text-sm font-bold text-primary hover:bg-secondary disabled:opacity-50 ${FOCUS_RING}`;
const POLL_MS = 5000;
const LOOKS: Record<ReturnType<typeof outcomeOf>, string> = {
  nobody: "bg-surface-muted text-ink",
  failed: "bg-danger-tint text-danger",
  sending: "bg-info-tint text-info",
  sent: "bg-success-tint text-success",
  stopped: "bg-danger-tint text-danger",
};

export function Component() {
  const { dict } = useI18n();
  const t = dict.admin.emails;
  const session = useSession();
  if (session.status !== "signed-in") return null;
  return (
    <>
      <PageTitle title={t.title} />
      <header>
        <h1 className="text-[2rem] font-bold">{t.title}</h1>
        <p className="text-sm text-ink-muted">{t.subtitle}</p>
      </header>
      <News key={session.account.userId} token={session.token} />
      <ClosedAccounts key={`closed-${session.account.userId}`} token={session.token} />
    </>
  );
}

function News({ token }: { token: string }) {
  const { dict } = useI18n();
  const t = dict.admin.emails;
  const [emails, load] = useState<Emails | null>();
  const [revision, refresh] = useState(0);
  // A new form after the news was sent
  const [form, nextForm] = useState(0);

  useEffect(() => {
    let live = true;
    void getEmails(token).then((result) => {
      // One failed refresh keeps the page, and what is typed in it
      if (live) load((now) => (result.ok ? result.data : (now ?? null)));
    });
    return () => {
      live = false;
    };
  }, [token, revision]);
  // The numbers go up by themselves while an email is being sent
  const sending = emails?.news.some(({ status }) => status === "sending") ?? false;
  useEffect(() => {
    if (!sending) return;
    const timer = setInterval(() => refresh((v) => v + 1), POLL_MS);
    return () => clearInterval(timer);
  }, [sending]);

  if (emails === undefined) return <Skeleton className="h-96 w-full" />;
  if (emails === null)
    return (
      <AlertBanner tone="danger">
        {t.loadError}{" "}
        <button
          type="button"
          className={"font-bold underline " + FOCUS_RING}
          onClick={() => {
            load(undefined);
            refresh((v) => v + 1);
          }}
        >
          {dict.admin.audit.retry}
        </button>
      </AlertBanner>
    );
  return (
    <>
      {!emails.real && <AlertBanner tone="warning">{t.notReal}</AlertBanner>}
      {emails.real && !emails.publicLinks && (
        <AlertBanner tone="warning">{t.localLinks}</AlertBanner>
      )}
      <NewsForm
        key={form}
        token={token}
        emails={emails}
        onChanged={() => refresh((v) => v + 1)}
        onSent={() => {
          nextForm((v) => v + 1);
          refresh((v) => v + 1);
        }}
      />
      <SentList news={emails.news} onRefresh={() => refresh((v) => v + 1)} />
      <AutomaticList automatic={emails.automatic} />
    </>
  );
}

type Values = ReturnType<typeof readNews>["values"];

function NewsForm({
  token,
  emails,
  onChanged,
  onSent,
}: {
  token: string;
  emails: Emails;
  /** The number of readers may be another one. */
  onChanged: () => void;
  onSent: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.emails.news;
  const { limits } = emails;
  const id = useId();
  const [draft, write] = useState<NewsDraft>(emptyNews);
  const [tried, setTried] = useState(false);
  const [test, setTest] = useState<"busy" | "sent" | "failed" | "testAddress">();
  const [asking, ask] = useState<Values>();
  const { values, wrong } = readNews(draft, limits);
  const reach = useReach(token, wrong.audience || wrong.coupon ? null : targetOf(draft));
  const count = typeof reach === "number" ? plural(locale, reach, t.reach) : t.counting;
  const counted = !wrong.audience && !wrong.coupon;
  // News can be sent before anyone turned it on
  const blocked = counted && (reach === 0 ? draft.kind !== "news" : !reach);

  const errorOf = (field: string, max: number) => {
    const problem = wrong[field];
    // Too long is said at once, and what is missing only after a try
    if (!problem || (problem !== "tooLong" && !tried)) return undefined;
    return problem === "tooLong" ? fill(t.tooLong, { max: formatNumber(locale, max) }) : t[problem];
  };
  const bodyError = errorOf("body", limits.body);
  const ready = () => {
    setTried(true);
    return Object.keys(wrong).length === 0;
  };
  const set = (next: Partial<NewsDraft>) => {
    write((now) => ({ ...now, ...next }));
    setTest(undefined);
  };
  async function sendMeOne() {
    if (!ready()) return;
    setTest("busy");
    const result = await sendTest(token, values);
    if (result.ok) return setTest("sent");
    setTest(result.error.code === "test_address" ? "testAddress" : "failed");
  }

  return (
    <>
      <form
        noValidate
        aria-labelledby={`${id}-title`}
        className={PANEL}
        onSubmit={(event) => {
          event.preventDefault();
          if (ready() && !blocked) ask(values);
        }}
      >
        <div>
          <h2 id={`${id}-title`} className="text-xl font-extrabold">
            {t.title}
          </h2>
        </div>
        <EmailAudience
          token={token}
          emails={emails}
          draft={draft}
          errors={{
            audience: tried && wrong.audience ? t.nobody : undefined,
            coupon: tried && wrong.coupon ? dict.admin.emails.audience.pickCoupon : undefined,
          }}
          onChange={set}
        />
        <TextField
          id={`${id}-subject`}
          label={t.subject}
          lang="en"
          dir="ltr"
          value={draft.subject}
          error={errorOf("subject", limits.subject)}
          onChange={(e) => set({ subject: e.target.value })}
        />
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-body`} className="leading-6 font-bold text-ink">
            {t.body}
          </label>
          <textarea
            id={`${id}-body`}
            lang="en"
            dir="ltr"
            rows={8}
            value={draft.body}
            aria-invalid={bodyError ? true : undefined}
            aria-describedby={`${id}-body-help`}
            className={`w-full rounded-control border-2 border-control bg-surface px-4 py-3 leading-6 font-medium text-ink hover:border-control-hover focus:border-primary aria-[invalid=true]:border-danger ${FOCUS_RING}`}
            onChange={(e) => set({ body: e.target.value })}
          />
          <p
            id={`${id}-body-help`}
            className={`text-caption ${bodyError ? "font-medium text-danger" : "text-ink-muted"}`}
          >
            {bodyError ?? t.bodyHelp}
          </p>
        </div>
        <label className="flex w-fit items-center gap-2 font-bold text-ink">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={draft.hasLink}
            onChange={(e) => set({ hasLink: e.target.checked })}
          />
          {t.button}
        </label>
        {draft.hasLink && (
          <div className="grid gap-5 lg:grid-cols-2">
            <TextField
              id={`${id}-label`}
              label={t.label}
              lang="en"
              dir="ltr"
              value={draft.label}
              error={errorOf("label", limits.label)}
              onChange={(e) => set({ label: e.target.value })}
            />
            <TextField
              id={`${id}-url`}
              type="url"
              dir="ltr"
              label={t.url}
              hint={t.urlHelp}
              value={draft.url}
              error={errorOf("url", limits.url)}
              onChange={(e) => set({ url: e.target.value })}
            />
          </div>
        )}
        <div role="status">
          {test === "sent" && <AlertBanner tone="success">{t.tested}</AlertBanner>}
          {test === "failed" && <AlertBanner tone="danger">{t.testFailed}</AlertBanner>}
          {test === "testAddress" && <AlertBanner tone="danger">{t.testAddress}</AlertBanner>}
        </div>
        <div aria-live="polite">
          {counted && (
            <>
              <p className="font-bold text-ink">{reach === null ? t.countFailed : count}</p>
              {reach === 0 && <p className="text-sm text-ink-muted">{t.none[draft.kind]}</p>}
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={blocked}>
            {t.send}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={test === "busy"}
            onClick={() => void sendMeOne()}
          >
            {test === "busy" ? t.testing : t.test}
          </Button>
        </div>
      </form>
      {/* Outside the form: its own form would submit this one too */}
      {asking && (
        <ReauthDialog
          token={token}
          operations={[{ path: "/emails/news", values: asking }]}
          title={t.confirm}
          summary={
            <>
              <p>
                <bdi>{asking.subject}</bdi>
              </p>
              <p>{count}</p>
              {asking.coupon && (
                <p>
                  {dict.admin.emails.audience.coupon} <bdi>{asking.coupon}</bdi>
                </p>
              )}
            </>
          }
          risk={t.risk}
          problems={{ no_readers: t.noReaders, coupon_not_live: t.couponOver }}
          success={t.done}
          close={() => {
            ask(undefined);
            onChanged();
          }}
          finish={onSent}
        />
      )}
    </>
  );
}

function SentList({ news, onRefresh }: { news: SentNews[]; onRefresh: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.emails.sent;
  const a = dict.admin.emails.audience;
  const id = useId();
  const n = (value: number) => formatNumber(locale, value);
  return (
    <section aria-labelledby={id} className={PANEL}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-extrabold">
          {t.title}
        </h2>
        {news.length > 0 && (
          <button type="button" className={LINK} onClick={onRefresh}>
            {t.refresh}
          </button>
        )}
      </div>
      <p className="text-sm text-ink-muted">{t.help}</p>
      {news.length === 0 ? (
        <p className="text-ink-muted">{t.empty}</p>
      ) : (
        <ul aria-labelledby={id} className="divide-y divide-line">
          {news.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <div className="min-w-0 grow">
                <p className="font-bold [overflow-wrap:anywhere] text-ink">
                  <bdi>{item.subject}</bdi>
                </p>
                <p className="text-sm text-ink-muted">
                  {formatDate(locale, new Date(item.createdAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                  {DOT}
                  {item.kind === "news"
                    ? a.kinds.news +
                      DOT +
                      (item.audience === "all" ? t.newsReaders : a.tos[item.audience])
                    : a.kinds[item.kind] +
                      (item.kind === "offer" ? DOT + a.tos[item.audience] : "")}
                  {item.coupon && (
                    <>
                      {DOT}
                      <bdi>{item.coupon}</bdi>
                    </>
                  )}
                </p>
              </div>
              <p className="text-sm text-ink">
                {fill(t.count, { sent: n(item.sent), total: n(item.total) })}
                {item.failed > 0 && (
                  <span className="block text-danger">
                    {fill(t.failed, { count: n(item.failed) })}
                  </span>
                )}
                {leftOut(item) > 0 && (
                  <span className="block text-ink-muted">
                    {fill(t.leftOut, { count: n(leftOut(item)) })}
                  </span>
                )}
              </p>
              <span
                className={`rounded-full px-3 py-1 text-xs leading-5 font-bold ${LOOKS[outcomeOf(item)]}`}
              >
                {t.states[outcomeOf(item)]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What the platform sends by itself, only as numbers. */
function AutomaticList({ automatic }: { automatic: Automatic }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.emails.automatic;
  const id = useId();
  const n = (value: number) => formatNumber(locale, value);
  return (
    <section aria-labelledby={id} className={PANEL}>
      <div>
        <h2 id={id} className="text-xl font-extrabold">
          {t.title}
        </h2>
        <p className="text-sm text-ink-muted">{t.help}</p>
        <p className="text-sm text-ink-muted">
          {automatic.since
            ? fill(t.since, {
                date: formatDate(locale, new Date(automatic.since), {
                  dateStyle: "medium",
                  timeZone: "UTC",
                }),
              })
            : t.notYet}
        </p>
      </div>
      <ul aria-labelledby={id} className="divide-y divide-line">
        {automatic.kinds.map(({ kind, sent, failed, lastSentAt }) => (
          <li
            key={kind}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
          >
            <div className="min-w-0 grow">
              <p className="font-bold text-ink">{t.kinds[kind]}</p>
              {lastSentAt && (
                <p className="text-sm text-ink-muted">
                  {fill(t.last, {
                    date: formatDate(locale, new Date(lastSentAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }),
                  })}
                </p>
              )}
            </div>
            <p className="text-sm text-ink">
              {fill(t.sent, { count: n(sent) })}
              {failed > 0 && (
                <span className="block text-danger">{fill(t.failed, { count: n(failed) })}</span>
              )}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ClosedAccounts({ token }: { token: string }) {
  const { dict } = useI18n();
  const t = dict.admin.emails.accounts;
  const id = useId();
  const [state, choose] = useState<ClosedState>("suspended");
  return (
    <section aria-labelledby={id} className={PANEL}>
      <div>
        <h2 id={id} className="text-xl font-extrabold">
          {t.title}
        </h2>
        <p className="text-sm text-ink-muted">{t.help}</p>
      </div>
      <div role="group" aria-label={t.status} className="flex flex-wrap gap-2">
        {(["suspended", "deactivated"] as const).map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={state === each}
            className={`min-h-9 rounded-full border px-4 text-sm font-bold ${FOCUS_RING} ${
              state === each
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-surface text-ink-muted hover:text-ink"
            }`}
            onClick={() => choose(each)}
          >
            {dict.admin.customers[each]}
          </button>
        ))}
      </div>
      <ClosedList key={state} token={token} state={state} />
    </section>
  );
}

function ClosedList({ token, state }: { token: string; state: ClosedState }) {
  const { dict } = useI18n();
  const t = dict.admin.emails.accounts;
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [users, setUsers] = useState<Customer[]>();
  const [failed, fail] = useState(false);
  const [revision, retry] = useState(0);
  const [busy, setBusy] = useState<string>();
  const [notice, tell] = useState<{ ok: boolean; text: string }>();

  useEffect(() => {
    let live = true;
    void getClosed(token, state, page).then((result) => {
      if (!live) return;
      fail(!result.ok);
      if (!result.ok) return;
      setPages(result.data.pages);
      setUsers((shown = []) => [
        ...shown,
        ...result.data.users.filter(({ id }) => !shown.some((user) => user.id === id)),
      ]);
    });
    return () => {
      live = false;
    };
  }, [token, state, page, revision]);

  async function send({ id, email }: Customer) {
    setBusy(id);
    tell(undefined);
    const result = await sendStatusEmail(token, id);
    setBusy(undefined);
    if (result.ok) return tell({ ok: true, text: fill(t.sent, { email: `\u2068${email}\u2069` }) });
    const { kind, code } = result.error;
    tell({
      ok: false,
      text:
        kind === "rate-limited"
          ? t.limited
          : code === "not_verified" || code === "account_open"
            ? t[code]
            : t.failed,
    });
  }

  return (
    <>
      <div role="status">
        {notice && (
          <AlertBanner tone={notice.ok ? "success" : "danger"}>
            <span className="[overflow-wrap:anywhere]">{notice.text}</span>
          </AlertBanner>
        )}
      </div>
      {failed && (
        <AlertBanner tone="danger">
          {t.loadError}{" "}
          <button
            type="button"
            className={"font-bold underline " + FOCUS_RING}
            onClick={() => {
              fail(false);
              retry((v) => v + 1);
            }}
          >
            {dict.admin.audit.retry}
          </button>
        </AlertBanner>
      )}
      {!users ? (
        !failed && <Skeleton className="h-24 w-full" />
      ) : users.length === 0 ? (
        <p className="text-ink-muted">{t.empty[state]}</p>
      ) : (
        <ul className="divide-y divide-line">
          {users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-bold text-ink">
                  <bdi>{user.name ?? user.email}</bdi>
                </p>
                <p className="text-sm [overflow-wrap:anywhere] text-ink-muted">
                  <bdi dir="ltr">{user.email}</bdi>
                </p>
              </div>
              <button
                type="button"
                aria-label={fill(t.sendTo, { email: user.email })}
                disabled={busy !== undefined}
                className={LINK}
                onClick={() => void send(user)}
              >
                {t.send}
              </button>
            </li>
          ))}
        </ul>
      )}
      {users && page < pages && (
        <Button type="button" variant="ghost" onClick={() => setPage(page + 1)}>
          {t.more}
        </Button>
      )}
    </>
  );
}

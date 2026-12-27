import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useEffect, useId, useState } from "react";
import type { Customer } from "@/features/admin/components/customers/action-fields";
import {
  getClosed,
  sendStatusEmail,
  type Automatic,
  type ClosedState,
} from "@/features/admin/utils/emails";
import { fill } from "@/shared/utils/auth-rules";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { PANEL, LINK } from "./email-look";

/** What the platform sends by itself, only as numbers. */
export function AutomaticList({ automatic }: { automatic: Automatic }) {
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

/** The closed accounts, which can be sent their email again. */
export function ClosedAccounts({ token }: { token: string }) {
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

/** One page of the accounts in this state. */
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

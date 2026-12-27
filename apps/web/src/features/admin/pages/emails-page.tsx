import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { PageTitle } from "@/shared/components/page-title";
import { getEmails, type Emails } from "@/features/admin/utils/emails";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import { POLL_MS } from "@/features/admin/components/emails/email-look";
import { NewsForm } from "@/features/admin/components/emails/news-form";
import { SentList } from "@/features/admin/components/emails/sent-list";
import { AutomaticList, ClosedAccounts } from "@/features/admin/components/emails/automatic-emails";

// Emails (docs/contracts/admin-emails.md): news to the
// people who turned it on, offers with a coupon, messages to chosen people, and the email about a suspended or deactivated account once more.

/** The emails the platform sends. */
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

/** The news and the automatic emails. */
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

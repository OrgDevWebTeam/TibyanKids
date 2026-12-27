import { useEffect, useState, type FormEvent } from "react";
import { AlertBanner, Button, Skeleton, TextField } from "@tibyan/ui";
import { ReauthDialog } from "./reauth-dialog";
import {
  getMailSettings,
  mailProblems,
  type MailDraft,
  type MailSettings,
} from "@/features/admin/utils/server-settings";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";

// The Resend account that sends every email. Saved apart from the other settings: Resend checks it first.

const KEYS_PAGE = "https://resend.com/api-keys";
const colon = ": ";
const link = "font-bold text-primary underline " + FOCUS_RING;

/** The account that sends the emails. */
export function MailAccount({
  token,
  version,
  changed,
}: {
  token: string;
  /** Of all the settings: this account is saved with them. */
  version: number;
  changed: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.admin.settings.mail;
  const [saved, load] = useState<MailSettings | null>();
  const [revision, refresh] = useState(0);
  const [typed, draft] = useState<Partial<MailDraft>>({});
  const [tried, tryIt] = useState(false);
  const [confirming, confirm] = useState<object>();
  const [done, finish] = useState(false);

  useEffect(() => {
    let live = true;
    void getMailSettings(token).then((result) => {
      if (live) load((old) => (result.ok ? result.data : (old ?? null)));
    });
    return () => {
      live = false;
    };
  }, [token, version, revision]);

  if (!saved)
    return saved === null ? (
      <AlertBanner tone="danger">
        {t.loadError}{" "}
        <button
          type="button"
          className={link}
          onClick={() => {
            load(undefined);
            refresh((v) => v + 1);
          }}
        >
          {dict.admin.audit.retry}
        </button>
      </AlertBanner>
    ) : (
      <Skeleton className="h-40 w-full" />
    );

  const now: MailDraft = { from: saved.from ?? "", apiKey: "", ...typed };
  const problems = mailProblems(saved, now);
  const dirty = now.from.trim() !== (saved.from ?? "") || now.apiKey.trim() !== "";
  const set = (change: Partial<MailDraft>) => {
    draft({ ...typed, ...change });
    finish(false);
  };
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    tryIt(true);
    if (Object.keys(problems).length) return;
    confirm({
      version,
      from: now.from.trim().toLowerCase(),
      apiKey: now.apiKey.trim() || null,
    });
  }

  return (
    <>
      <p
        className={
          "rounded-control p-4 text-sm font-bold " +
          (saved.hasKey ? "bg-success-tint text-success" : "bg-warning-tint text-warning")
        }
      >
        {t.status[saved.hasKey ? saved.source : "none"]}
      </p>
      <div role="status" className="empty:hidden">
        {done && <AlertBanner tone="success">{t.saved}</AlertBanner>}
      </div>
      <ol className="list-decimal space-y-1 ps-5 text-sm">
        {t.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="text-sm">
        <a href={KEYS_PAGE} target="_blank" rel="noreferrer" className={link}>
          {t.open}
        </a>
      </p>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <TextField
            id="mail-from"
            label={t.from}
            type="email"
            dir="ltr"
            autoComplete="off"
            maxLength={200}
            value={now.from}
            error={tried && problems.from ? t.errors[problems.from] : undefined}
            onChange={(e) => set({ from: e.target.value })}
          />
          <TextField
            id="mail-key"
            label={t.key}
            hint={saved.hasKey ? t.keySaved : t.keyHelp}
            type="password"
            dir="ltr"
            autoComplete="new-password"
            maxLength={210}
            value={now.apiKey}
            error={tried && problems.apiKey ? t.errors[problems.apiKey] : undefined}
            onChange={(e) => set({ apiKey: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={!dirty}
            onClick={() => {
              draft({});
              tryIt(false);
            }}
          >
            {t.discard}
          </Button>
          <Button type="submit" disabled={!dirty}>
            {t.save}
          </Button>
        </div>
      </form>
      {confirming && (
        <ReauthDialog
          token={token}
          operations={[{ path: "/settings/email", values: confirming as Record<string, unknown> }]}
          title={t.save}
          summary={
            <ul className="[overflow-wrap:anywhere]">
              <li>
                {t.from + colon} <bdi>{now.from.trim()}</bdi>
              </li>
              {now.apiKey.trim() && <li>{t.newKey}</li>}
            </ul>
          }
          risk={t.risk}
          conflict={dict.admin.settings.stale}
          problems={{
            email_refused: t.errors.refused,
            email_unavailable: t.errors.unavailable,
            key_missing: t.errors.missing,
          }}
          success={t.saved}
          close={() => {
            confirm(undefined);
            changed();
          }}
          finish={(receipt) => {
            confirm(undefined);
            load(receipt as unknown as MailSettings);
            // The key does not stay in the page
            draft({});
            tryIt(false);
            finish(true);
            changed();
          }}
        />
      )}
    </>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import {
  COMPANY_FIELDS,
  bodyOf,
  checkPaymentAccount,
  companyOf,
  getPaymentAccount,
  movesAccount,
  problemsOf,
  stepsDone,
  type PaymentAccount as Account,
  type PaymentDraft,
} from "@/features/admin/utils/payment-settings";
import { ReauthDialog } from "./reauth-dialog";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CompanyStep, BankStep, KeysStep, ModeStep } from "./payment-steps";

// Where the parents' money goes: the company's own PayPal business account. It is saved apart from
// the other settings, because PayPal checks the keys first.

const colon = ": ";

/** The PayPal account of the platform, step by step. */
export function PaymentAccount({ token }: { token: string }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.payments;
  const [saved, load] = useState<Account | null>();
  const [revision, refresh] = useState(0);
  const [typed, draft] = useState<Partial<PaymentDraft>>({});
  const [tried, tryIt] = useState(false);
  const [busy, wait] = useState(false);
  const [failure, fail] = useState("");
  const [confirming, confirm] = useState<ReturnType<typeof bodyOf>>();
  const [done, finish] = useState(false);

  useEffect(() => {
    let live = true;
    void getPaymentAccount(token).then((result) => {
      if (live) load(result.ok ? result.data : null);
    });
    return () => {
      live = false;
    };
  }, [token, revision]);

  if (!saved)
    return saved === null ? (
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
    ) : (
      <Skeleton className="h-64 w-full" />
    );

  const now: PaymentDraft = {
    mode: saved.mode,
    clientId: saved.clientId ?? "",
    clientSecret: "",
    cards: saved.cards,
    company: companyOf(saved),
    bankAdded: saved.bankAdded ?? false,
    ...typed,
  };
  const problems = problemsOf(saved, now);
  const steps = stepsDone(saved);
  const keepsSecret = saved.hasSecret && now.clientId.trim() === saved.clientId;
  const dirty =
    now.mode !== saved.mode ||
    now.clientId.trim() !== (saved.clientId ?? "") ||
    now.clientSecret.trim() !== "" ||
    now.cards !== saved.cards ||
    now.bankAdded !== (saved.bankAdded ?? false) ||
    COMPANY_FIELDS.some((field) => now.company[field].trim() !== companyOf(saved)[field]);
  const moves = movesAccount(saved, now) && saved.savedMethods > 0;
  const real = saved.modes.includes("live");
  // Staging has both kinds of money, the live site only the real one
  const staging = real && saved.modes.includes("sandbox");
  const liveSteps = real && (!staging || now.mode === "live");
  const set = (change: Partial<PaymentDraft>) => {
    draft({ ...typed, ...change });
    finish(false);
    fail("");
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !dirty) return;
    tryIt(true);
    if (Object.keys(problems).length) return;
    const body = bodyOf(saved!, now);
    wait(true);
    fail("");
    const result = await checkPaymentAccount(token, body);
    wait(false);
    if (result.ok) return confirm(body);
    const { code, kind } = result.error;
    if (code === "paypal_refused") fail(t.errors.refused);
    else if (code === "vault_off") fail(t.errors.vault);
    else if (code === "cards_refused") fail(t.errors.cards);
    else if (code === "paypal_unavailable") fail(t.errors.unavailable);
    else if (kind === "conflict") {
      fail(t.errors.stale);
      refresh((v) => v + 1);
    } else fail(t.errors.failed);
  }

  return (
    <>
      <p
        className={
          "rounded-control p-4 text-sm font-bold " +
          (saved.mode === "live" ? "bg-success-tint text-success" : "bg-warning-tint text-warning")
        }
      >
        {t.status[saved.mode]}
      </p>
      <p className="text-sm">{t.where}</p>
      {!real && <AlertBanner tone="info">{t.testServer}</AlertBanner>}
      <div role="status" className="empty:hidden">
        {done && <AlertBanner tone="success">{t.saved}</AlertBanner>}
      </div>
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-5">
        <CompanyStep
          steps={steps}
          busy={busy}
          now={now}
          tried={tried}
          problems={problems}
          set={set}
        />
        <BankStep steps={steps} now={now} busy={busy} set={set} />
        <KeysStep
          steps={steps}
          liveSteps={liveSteps}
          busy={busy}
          now={now}
          tried={tried}
          problems={problems}
          set={set}
          keepsSecret={keepsSecret}
        />
        <ModeStep steps={steps} now={now} busy={busy} saved={saved} set={set} staging={staging} />
        {moves && (
          <AlertBanner tone="warning">{plural(locale, saved.savedMethods, t.moves)}</AlertBanner>
        )}
        {failure && <AlertBanner tone="danger">{failure}</AlertBanner>}
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={!dirty || busy}
            onClick={() => {
              draft({});
              tryIt(false);
              fail("");
            }}
          >
            {t.discard}
          </Button>
          <Button type="submit" disabled={!dirty} loading={busy}>
            {t.save}
          </Button>
        </div>
      </form>
      {confirming && (
        <ReauthDialog
          token={token}
          operations={[{ path: "/payments", values: confirming }]}
          title={t.save}
          summary={
            <ul className="[overflow-wrap:anywhere]">
              <li>{t.mode + colon + t.modes[confirming.mode]}</li>
              {now.company.name.trim() && (
                <li>
                  {t.company.name + colon} <bdi>{now.company.name.trim()}</bdi>
                </li>
              )}
              <li>{t.setup.bankDone + colon + (confirming.bankAdded ? t.yes : t.no)}</li>
              {confirming.clientId && (
                <li>
                  {t.clientId + colon} <bdi>{confirming.clientId}</bdi>
                </li>
              )}
              {confirming.clientSecret && <li>{t.newSecret}</li>}
              <li>{t.cards + colon + (confirming.cards ? t.yes : t.no)}</li>
            </ul>
          }
          risk={[t.risks[confirming.mode], moves && plural(locale, saved.savedMethods, t.moves)]
            .filter(Boolean)
            .join(" ")}
          conflict={t.errors.conflict}
          invalid={t.errors.webhook}
          success={t.saved}
          close={() => {
            confirm(undefined);
            refresh((v) => v + 1);
          }}
          finish={(receipt) => {
            confirm(undefined);
            load(receipt as unknown as Account);
            // The secret does not stay in the page
            draft({});
            tryIt(false);
            finish(true);
          }}
        />
      )}
    </>
  );
}

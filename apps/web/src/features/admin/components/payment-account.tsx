import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { AlertBanner, Button, SelectField, Skeleton, TextField } from "@tibyan/ui";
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
  type PaymentMode,
} from "@/features/admin/utils/payment-settings";
import { ReauthDialog } from "./reauth-dialog";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// Where the parents' money goes: the company's own PayPal business account. It is saved apart from
// the other settings, because PayPal checks the keys first.

const KEYS_PAGE = "https://developer.paypal.com/dashboard/applications/";
const BANK_PAGE = "https://www.paypal.com/";
const colon = ": ";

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
        <Step number={1} title={t.setup.company} help={t.setup.companyHelp} done={steps.company}>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            {COMPANY_FIELDS.map((field) => (
              <TextField
                key={field}
                id={"payment-company-" + field}
                label={t.company[field]}
                dir={field === "email" ? "ltr" : "auto"}
                type={field === "email" ? "email" : "text"}
                autoComplete="off"
                maxLength={field === "address" ? 300 : field === "name" ? 150 : 60}
                disabled={busy}
                value={now.company[field]}
                error={field === "email" && tried && problems.email ? t.errors.email : undefined}
                onChange={(e) => set({ company: { ...now.company, [field]: e.target.value } })}
              />
            ))}
          </div>
        </Step>
        <Step number={2} title={t.setup.bank} help={t.setup.bankHelp} done={steps.bank}>
          <ol className="list-decimal space-y-1 ps-5 text-sm">
            {t.setup.bankSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <a href={BANK_PAGE} target="_blank" rel="noreferrer" className={LINK}>
            {t.setup.bankOpen}
          </a>
          <Check
            label={t.setup.bankDone}
            checked={now.bankAdded}
            disabled={busy}
            onChange={(bankAdded) => set({ bankAdded })}
          />
        </Step>
        <Step number={3} title={t.setup.keys} help={t.setup.keysHelp} done={steps.keys}>
          <details className="rounded-control bg-background p-4 text-sm">
            <summary className={"cursor-pointer font-bold " + FOCUS_RING}>{t.stepsTitle}</summary>
            <ol className="mt-2 list-decimal space-y-1 ps-5">
              {t.steps[liveSteps ? "live" : "sandbox"].map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
          <a href={KEYS_PAGE} target="_blank" rel="noreferrer" className={LINK}>
            {t.open}
          </a>
          <TextField
            id="payment-client-id"
            label={t.clientId}
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            disabled={busy}
            value={now.clientId}
            error={tried && problems.clientId ? t.errors[problems.clientId] : undefined}
            onChange={(e) => set({ clientId: e.target.value })}
          />
          <TextField
            id="payment-client-secret"
            label={t.clientSecret}
            hint={keepsSecret ? t.secretSaved : t.secretHelp}
            type="password"
            dir="ltr"
            autoComplete="new-password"
            maxLength={200}
            disabled={busy}
            value={now.clientSecret}
            error={tried && problems.clientSecret ? t.errors[problems.clientSecret] : undefined}
            onChange={(e) => set({ clientSecret: e.target.value })}
          />
          <Check
            label={t.cards}
            help={t.cardsHelp}
            checked={now.cards}
            disabled={busy}
            onChange={(cards) => set({ cards })}
          />
        </Step>
        <Step number={4} title={t.setup.on} help={t.setup.onHelp} done={steps.on}>
          <SelectField
            id="payment-mode"
            label={t.mode}
            value={now.mode}
            disabled={busy}
            options={[...new Set([...saved.modes, saved.mode])].map((mode) => ({
              value: mode,
              label: t.modes[mode],
            }))}
            onChange={(e) => set({ mode: e.target.value as PaymentMode })}
          />
          {staging && (
            <AlertBanner tone={now.mode === "live" ? "warning" : "info"}>
              {now.mode === "live" ? t.stagingLive : t.staging}
            </AlertBanner>
          )}
          {now.mode === "live" && !now.bankAdded && (
            <AlertBanner tone="warning">{t.setup.noBank}</AlertBanner>
          )}
        </Step>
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

const LINK = "inline-block text-sm font-bold text-primary underline " + FOCUS_RING;

/** One thing the company fills in, and whether what is saved is enough. */
function Step({
  number,
  title,
  help,
  done,
  children,
}: {
  number: number;
  title: string;
  help: string;
  done: boolean;
  children: ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.payments.setup;
  const id = "payment-step-" + number;
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 rounded-2xl border border-line p-4 sm:p-5 [&_details]:mt-0"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span
          aria-hidden="true"
          className={
            "grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold " +
            (done ? "bg-success-tint text-success" : "bg-secondary text-on-secondary")
          }
        >
          {formatNumber(locale, number)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={id} className="font-bold">
            {title}
          </h3>
          <p className="text-sm text-ink-muted">{help}</p>
        </div>
        <span
          className={
            "rounded-md px-2 py-1 text-xs font-bold " +
            (done ? "bg-success-tint text-success" : "bg-warning-tint text-warning")
          }
        >
          {done ? t.done : t.todo}
        </span>
      </div>
      {children}
    </section>
  );
}

function Check({
  label,
  help,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  help?: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div>
      <label className="flex min-h-9 items-center gap-2 text-sm font-bold">
        <input
          type="checkbox"
          className={"size-5 shrink-0 accent-primary " + FOCUS_RING}
          checked={checked}
          disabled={disabled}
          aria-describedby={help ? id : undefined}
          onChange={(e) => onChange(e.target.checked)}
        />
        {label}
      </label>
      {help && (
        <p id={id} className="text-sm text-ink-muted">
          {help}
        </p>
      )}
    </div>
  );
}

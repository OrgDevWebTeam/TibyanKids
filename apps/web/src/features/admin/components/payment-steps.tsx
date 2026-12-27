import {
  type PaymentProblem,
  COMPANY_FIELDS,
  type PaymentAccount as Account,
  type PaymentDraft,
  type PaymentMode,
} from "@/features/admin/utils/payment-settings";
import { useId, type ReactNode } from "react";
import { AlertBanner, SelectField, TextField } from "@tibyan/ui";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

const KEYS_PAGE = "https://developer.paypal.com/dashboard/applications/";

const BANK_PAGE = "https://www.paypal.com/";

type CompanyStepProps = {
  steps: { company: boolean; bank: boolean; keys: boolean; on: boolean };
  busy: boolean;
  now: PaymentDraft;
  tried: boolean;
  problems: Partial<Record<"email" | "clientId" | "clientSecret", PaymentProblem>>;
  set: (change: Partial<PaymentDraft>) => void;
};

/** The company's name and email, for the receipts. */
export function CompanyStep({ steps, busy, now, tried, problems, set }: CompanyStepProps) {
  const { dict } = useI18n();
  const t = dict.admin.payments;
  return (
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
  );
}

type BankStepProps = {
  steps: { company: boolean; bank: boolean; keys: boolean; on: boolean };
  now: PaymentDraft;
  busy: boolean;
  set: (change: Partial<PaymentDraft>) => void;
};

/** The bank account, which is added at PayPal. */
export function BankStep({ steps, now, busy, set }: BankStepProps) {
  const { dict } = useI18n();
  const t = dict.admin.payments;
  return (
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
  );
}

type KeysStepProps = {
  steps: { company: boolean; bank: boolean; keys: boolean; on: boolean };
  liveSteps: boolean;
  busy: boolean;
  now: PaymentDraft;
  tried: boolean;
  problems: Partial<Record<"email" | "clientId" | "clientSecret", PaymentProblem>>;
  set: (change: Partial<PaymentDraft>) => void;
  keepsSecret: boolean;
};

/** The keys of the PayPal account. */
export function KeysStep({
  steps,
  liveSteps,
  busy,
  now,
  tried,
  problems,
  set,
  keepsSecret,
}: KeysStepProps) {
  const { dict } = useI18n();
  const t = dict.admin.payments;
  return (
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
  );
}

type ModeStepProps = {
  steps: { company: boolean; bank: boolean; keys: boolean; on: boolean };
  now: PaymentDraft;
  busy: boolean;
  saved: Account;
  set: (change: Partial<PaymentDraft>) => void;
  staging: boolean;
};

/** Whether the money is real. */
export function ModeStep({ steps, now, busy, saved, set, staging }: ModeStepProps) {
  const { dict } = useI18n();
  const t = dict.admin.payments;
  return (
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

/** A checkbox with its help. */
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

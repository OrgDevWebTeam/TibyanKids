import { AlertBanner, Button, SelectField, StatusBadge, TextField } from "@tibyan/ui";
import { type FormEvent, useId, useMemo, useState } from "react";
import { fill } from "@/shared/utils/auth-rules";
import { countryOptions } from "@/shared/utils/countries";
import { PlusIcon } from "@/shared/components/dashboard-icons";
import { cardEnds, isExpired } from "@/features/parent/utils/card-fields";
import {
  type BillingAnswer,
  type BillingDetails,
  type PaymentMethod,
  makeDefault,
  removeMethod,
  saveDetails,
} from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";
import { DashboardDialog } from "@/shared/components/dashboard-dialog";
import { AddMethod } from "@/features/parent/components/subscription/add-method";
import { MethodMark } from "@/features/parent/components/subscription/card-marks";
import { useFlash } from "@/features/parent/utils/flash";
import {
  ActionFailed,
  CARD_CLASS,
  DANGER_LINK,
  DIALOG_TITLE,
  DIALOG_WIDTH,
  DialogButtons,
  Heading,
  MethodName,
  Rows,
  TEXT_LINK,
  defaultMethod,
  methodText,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";

// Payment methods (Figma "Parent Dashboard", section 12A): the saved cards and PayPal
// accounts, one of them the default, and the billing details. A card has no Edit (its date): the
// parent adds it again, because PayPal keeps the cards.

/** The family's cards. */
export function Component() {
  const t = useI18n().dict.subscription;
  const m = t.methods;
  const home = useSubscriptionHome();
  const { billing, keep } = useBilling();
  const id = useId();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<PaymentMethod>();
  const [busyId, setBusyId] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [flash, setFlash] = useFlash();

  async function choose(method: PaymentMethod) {
    setBusyId(method.id);
    setFailed(false);
    const result = await makeDefault(method.id);
    setBusyId(undefined);
    if (result.ok) keep(result.data);
    else setFailed(true);
  }

  // The API's own rule: the default one can go only when it is the last, and no plan renews
  const renews = billing.subscription && billing.subscription.status !== "cancelled";
  const canRemove = (method: PaymentMethod) =>
    !method.isDefault || (billing.methods.length === 1 && !renews);

  return (
    <>
      <Heading
        title={m.title}
        intro={m.intro}
        back={billing.subscription ? undefined : { to: home, label: t.back }}
      />
      {flash && <AlertBanner tone="success">{flash.title}</AlertBanner>}
      {failed && <ActionFailed />}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby={id} className={`${CARD_CLASS} lg:p-8`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id={id} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
                {m.saved}
              </h2>
              {!adding && (
                <Button variant="secondary" onClick={() => setAdding(true)}>
                  <PlusIcon className="size-5" />
                  {m.add}
                </Button>
              )}
            </div>
            {billing.methods.length === 0 ? (
              <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{m.empty}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {billing.methods.map((method) => (
                  <li
                    key={method.id}
                    className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border p-4 ${
                      method.isDefault ? "border-primary bg-background" : "border-line"
                    }`}
                  >
                    <MethodMark method={method} />
                    <span className="flex min-w-0 flex-1 basis-56 flex-wrap items-center gap-x-3 gap-y-1 leading-6 font-bold break-all text-ink">
                      <MethodName method={method} />
                      {method.isDefault && <StatusBadge tone="info">{m.isDefault}</StatusBadge>}
                      {isExpired(method.expiry) ? (
                        <StatusBadge tone="danger">{t.card.expired}</StatusBadge>
                      ) : (
                        method.expiry && (
                          <span className="text-sm font-medium text-ink-muted">
                            {fill(t.card.ends, { date: cardEnds(method.expiry) })}
                          </span>
                        )
                      )}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-4">
                      {!method.isDefault && (
                        <button
                          type="button"
                          aria-label={fill(m.makeDefaultLabel, { account: methodText(t, method) })}
                          disabled={busyId !== undefined}
                          aria-busy={busyId === method.id || undefined}
                          onClick={() => void choose(method)}
                          className={TEXT_LINK}
                        >
                          {m.makeDefault}
                        </button>
                      )}
                      {canRemove(method) && (
                        <button
                          type="button"
                          aria-label={fill(m.removeLabel, { account: methodText(t, method) })}
                          onClick={() => setRemoving(method)}
                          className={DANGER_LINK}
                        >
                          {m.remove}
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {billing.methods.some((method) => !canRemove(method)) && (
              <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
                {m.removeHint}
              </p>
            )}
          </section>
          {adding && (
            <AddMethod
              onClose={() => setAdding(false)}
              onSaved={(paid) => {
                setAdding(false);
                setFlash({ title: paid ? t.card.addedPaid : t.card.added });
              }}
              returnTo={`${home}/payment-methods`}
            />
          )}
        </div>
        <DetailsCard />
      </div>
      <RemoveDialog method={removing} onClose={() => setRemoving(undefined)} />
    </>
  );
}

/** Asks before a card is removed. */
function RemoveDialog({ method, onClose }: { method?: PaymentMethod; onClose: () => void }) {
  const t = useI18n().dict.subscription;
  const m = t.methods;
  const { billing, keep } = useBilling();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const other = defaultMethod(billing);

  function close() {
    setFailed(false);
    onClose();
  }

  async function remove() {
    if (!method) return;
    setBusy(true);
    setFailed(false);
    const result: ApiResult<BillingAnswer> = await removeMethod(method.id);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    keep(result.data);
    close();
  }

  return (
    <DashboardDialog
      open={method !== undefined}
      labelledBy={id}
      width={DIALOG_WIDTH}
      onEscape={busy ? undefined : close}
    >
      <h2 id={id} className={DIALOG_TITLE}>
        {m.removeTitle}
      </h2>
      {failed && <ActionFailed />}
      <Rows rows={[{ label: m.account, value: <MethodName method={method} /> }]} />
      {billing.subscription && other && other.id !== method?.id && (
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">
          {fill(m.removeStays, { account: `⁨${methodText(t, other)}⁩` })}
        </p>
      )}
      <DialogButtons
        confirm={m.removeConfirm}
        onConfirm={() => void remove()}
        cancel={m.keep}
        onCancel={close}
        busy={busy}
        variant="danger"
      />
    </DashboardDialog>
  );
}

/** What the receipts say of who paid. */
function DetailsCard() {
  const { dict, locale } = useI18n();
  const m = dict.subscription.methods;
  const { details } = useBilling().billing;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const close = () => setOpen(false);
  const country =
    details?.country && new Intl.DisplayNames([locale], { type: "region" }).of(details.country);
  return (
    <section aria-labelledby={id} className={CARD_CLASS}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
          {m.details}
        </h2>
        <button
          type="button"
          aria-label={m.editLabel}
          onClick={() => setOpen(true)}
          className={TEXT_LINK}
        >
          {m.edit}
        </button>
      </div>
      {details ? (
        <Rows
          rows={[
            { label: m.name, value: <bdi>{details.name}</bdi> },
            { label: m.email, value: <bdi>{details.email}</bdi> },
            {
              label: m.address,
              value: (
                <bdi>
                  {[details.street, details.city, country]
                    .filter(Boolean)
                    .join(locale === "ar" ? "، " : ", ")}
                </bdi>
              ),
            },
          ]}
        />
      ) : (
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{m.noDetails}</p>
      )}
      <DashboardDialog
        open={open}
        labelledBy={`${id}-edit`}
        width={DIALOG_WIDTH}
        onEscape={busy ? undefined : close}
      >
        <DetailsForm id={`${id}-edit`} busy={busy} onBusy={setBusy} onClose={close} />
      </DashboardDialog>
    </section>
  );
}

type DetailsFormProps = {
  id: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
};

const FIELDS = ["name", "email", "street", "city", "country"] as const;
type Field = (typeof FIELDS)[number];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** In its own component, so it starts from the saved details every time it opens. */
function DetailsForm({ id, busy, onBusy, onClose }: DetailsFormProps) {
  const { dict, locale } = useI18n();
  const m = dict.subscription.methods;
  const { billing, keep } = useBilling();
  const session = useSession();
  const account = session.status === "signed-in" ? session : undefined;
  const [values, setValues] = useState<BillingDetails>(
    billing.details ?? {
      name: account?.name ?? "",
      email: account?.email ?? "",
      street: "",
      city: "",
      country: "",
    },
  );
  const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
  const [failed, setFailed] = useState(false);
  const countries = useMemo(() => countryOptions(locale), [locale]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Partial<Record<Field, string>> = {};
    for (const field of FIELDS) if (!values[field].trim()) found[field] = m.required;
    if (!found.email && !EMAIL.test(values.email.trim())) found.email = m.badEmail;
    setProblems(found);
    setFailed(false);
    const first = FIELDS.find((field) => found[field]);
    if (first) return document.getElementById(`${id}-${first}`)?.focus();
    onBusy(true);
    const result = await saveDetails(values);
    onBusy(false);
    if (!result.ok) return setFailed(true);
    keep(result.data);
    onClose();
  }

  const field = (name: Field) => ({
    id: `${id}-${name}`,
    value: values[name],
    error: problems[name],
    onChange: (event: { target: { value: string } }) =>
      setValues((all) => ({ ...all, [name]: event.target.value })),
  });

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <h2 id={id} className={DIALOG_TITLE}>
        {m.details}
      </h2>
      {failed && <ActionFailed />}
      <TextField label={m.fullName} autoComplete="name" maxLength={120} {...field("name")} />
      <TextField
        label={m.receiptEmail}
        type="email"
        dir="ltr"
        autoComplete="email"
        maxLength={254}
        {...field("email")}
      />
      <TextField
        label={m.street}
        autoComplete="street-address"
        maxLength={200}
        {...field("street")}
      />
      <TextField label={m.city} autoComplete="address-level2" maxLength={120} {...field("city")} />
      <SelectField
        label={m.country}
        autoComplete="country"
        options={[{ value: "", label: dict.auth.countryPlaceholder }, ...countries]}
        {...field("country")}
      />
      <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
        {m.detailsHint}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" loading={busy}>
          {m.save}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {m.cancel}
        </Button>
      </div>
    </form>
  );
}

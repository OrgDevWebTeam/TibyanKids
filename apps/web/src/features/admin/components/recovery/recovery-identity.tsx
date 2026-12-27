import { useState, type FormEvent } from "react";
import { AlertBanner, Button } from "@tibyan/ui";
import { LockIcon } from "@/shared/components/dashboard-icons";
import { field } from "@/features/admin/components/customers/action-fields";
import {
  type CheckKey,
  type RecoveryCase,
  type Act,
  panel,
  dot,
  slash,
  point,
  useText,
  Tag,
} from "./recovery-parts";

/** The questions that show the account is the caller's. */
export function Identity({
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
  const { checks, matched, required, payment } = found.identity;
  // A caller who paid by card can be asked for the card instead of a receipt
  const [asked, choose] = useState<"receipt" | "card">();
  const paidBy = asked ?? (payment.receipt ? "receipt" : "card");
  const left = Math.max(0, required - matched);
  const reachable = checks.filter((check) => check.available).length >= required;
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
          const compared = key !== "name";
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
                  disabled={!available || busy}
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
                  {key === "payment" && payment.receipt && payment.card && (
                    <fieldset className="flex w-full flex-wrap gap-4">
                      <legend className="sr-only">{t.checks.payment}</legend>
                      {(["receipt", "card"] as const).map((way) => (
                        <label key={way} className="flex items-center gap-2">
                          <input
                            type="radio"
                            className="size-5 accent-primary"
                            checked={paidBy === way}
                            onChange={() => choose(way)}
                          />
                          {way === "receipt" ? t.byReceipt : t.byCard}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {key === "email" ? (
                    <label>
                      {t.registeredEmail}
                      <input
                        className={field}
                        type="email"
                        name="email"
                        maxLength={254}
                        autoComplete="off"
                        dir="ltr"
                        required
                      />
                    </label>
                  ) : key === "child" ? (
                    <>
                      <label>
                        {t.childName}
                        <input
                          className={field}
                          name="childName"
                          maxLength={80}
                          autoComplete="off"
                          required
                        />
                      </label>
                      <label>
                        {t.birth}
                        <input className={field} type="date" name="dateOfBirth" required />
                      </label>
                      <small className="w-full text-ink-muted">{t.firstChild}</small>
                    </>
                  ) : key === "children" ? (
                    <label>
                      {t.count}
                      <input
                        className={field}
                        type="number"
                        name="count"
                        min={0}
                        max={50}
                        autoComplete="off"
                        required
                      />
                    </label>
                  ) : paidBy === "receipt" ? (
                    <>
                      <label>
                        {t.receiptNumber}
                        <input
                          className={field}
                          name="receiptNumber"
                          maxLength={30}
                          placeholder="TK-2026-000001"
                          autoComplete="off"
                          dir="ltr"
                          required
                        />
                      </label>
                      <label>
                        {t.receiptDate}
                        <input className={field} type="date" name="paidOn" required />
                      </label>
                    </>
                  ) : (
                    <label>
                      {t.digits}
                      <input
                        className={field}
                        name="cardDigits"
                        inputMode="numeric"
                        pattern="[0-9]{4}"
                        maxLength={4}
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

/** The new email, and the code sent to it. */
export function NewEmail({
  found,
  busy,
  act,
  back,
  next,
}: {
  found: RecoveryCase;
  busy: boolean;
  act: Act;
  back: () => void;
  next: () => void;
}) {
  const { t, n } = useText();
  const { identity } = found;
  return (
    <form
      className={panel}
      onSubmit={(e) => {
        e.preventDefault();
        const email = new FormData(e.currentTarget).get("email");
        void act("/email", { email }).then((r) => r && next());
      }}
    >
      <h2 className="text-xl font-bold">{n(2) + point + t.newEmail}</h2>
      <p className="text-ink-muted">{t.emailHelp}</p>
      <p className="flex flex-wrap items-center gap-2 text-ink-muted">
        <Tag tone="success">{t.ready}</Tag>
        {t.identity}
        {dot}
        {n(identity.matched) + slash + n(identity.required) + " " + t.required}
      </p>
      <label className="block font-semibold">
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
      <div className="flex flex-wrap items-center justify-end gap-4">
        <Button variant="ghost" type="button" onClick={back}>
          {t.back}
        </Button>
        <Button type="submit" disabled={busy}>
          {t.toReview}
        </Button>
      </div>
    </form>
  );
}

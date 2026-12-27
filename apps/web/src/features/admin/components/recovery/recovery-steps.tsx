import { AlertBanner, Button } from "@tibyan/ui";
import { CheckIcon } from "@/shared/components/dashboard-icons";
import { field } from "@/features/admin/components/customers/action-fields";
import { sources, reasons, type Status, panel, useText } from "./recovery-parts";

/** Which step the recovery is at. */
export function Steps({ at }: { at: number }) {
  const { t, n } = useText();
  return (
    <ol
      aria-label={t.steps}
      className="flex flex-wrap gap-x-6 gap-y-3 rounded-card border border-line bg-surface p-4 text-sm font-bold"
    >
      {[t.identity, t.verification, t.review, t.confirm].map((label, i) => {
        const step = i + 1;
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
                (past
                  ? "bg-success-tint text-success"
                  : step === at
                    ? "bg-primary text-on-primary"
                    : "bg-surface-muted")
              }
            >
              {past ? <CheckIcon className="size-4" /> : n(step)}
            </span>
            {label}
            {past && <span className="sr-only">{t.done}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** Who asked, and how, before the questions. */
export function Start({
  status,
  busy,
  submit,
}: {
  status: Status;
  busy: boolean;
  submit: (values: Record<string, FormDataEntryValue>) => void;
}) {
  const { t } = useText();
  const last = status.case?.status;
  const blocked = !status.eligible;
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">{t.start}</h2>
      {(last === "stopped" || last === "expired") && (
        <p role="status" className="font-semibold">
          {t[last]}
        </p>
      )}
      {!status.eligible && <AlertBanner tone="warning">{t.errors.not_eligible}</AlertBanner>}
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
        <p className="text-xs font-normal text-ink-muted sm:col-span-2">{t.reasonHelp}</p>
        <div className="sm:col-span-2 sm:justify-self-end">
          <Button type="submit" disabled={busy || blocked}>
            {t.start}
          </Button>
        </div>
      </form>
    </section>
  );
}

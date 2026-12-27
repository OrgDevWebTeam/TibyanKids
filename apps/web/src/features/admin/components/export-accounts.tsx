import { useState, type FormEvent } from "react";
import { AlertBanner, Button, Dialog } from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";
import { exportAccounts, saveExport, type AccountExport } from "@/features/admin/api/admin-api";
import { type Outcome } from "./customer-actions";
import { field, type Customer } from "@/features/admin/components/customers/action-fields";
import { ReauthDialog } from "./reauth-dialog";

/** Downloads the chosen accounts as a file: their details, or their activity in the audit log. */
export function ExportAccounts({
  rows,
  token,
  close,
  finish,
}: {
  rows: Customer[];
  token: string;
  close: () => void;
  finish: (result: Outcome) => void;
}) {
  const { dict, locale } = useI18n();
  const { customers: t, audit, reauth } = dict.admin;
  const e = t.exporting;
  const [values, confirm] = useState<AccountExport>();
  const names = rows.map((row) => row.name || row.email).join(", ");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    confirm({
      ids: rows.map((row) => row.id),
      content: form.get("content") as AccountExport["content"],
      reason: String(form.get("reason")),
    });
  }

  if (values)
    return (
      <ReauthDialog
        token={token}
        close={close}
        operations={[{ path: "/users/export", values }]}
        title={e.title + " · " + e[values.content]}
        summary={names}
        risk={e.warning}
        success={e.done}
        finish={({ truncated }) => finish({ ok: true, text: truncated ? e.truncated : e.done })}
        download={async (password, confirmationId) => {
          const result = await exportAccounts(token, values, { password, confirmationId });
          if (!result.ok) return result;
          saveExport(result.data);
          return { ok: true, data: { truncated: result.data.truncated } };
        }}
      />
    );
  return (
    <Dialog open title={e.title} closeLabel={t.cancel} onClose={close}>
      <form onSubmit={submit} className="grid gap-4 text-sm font-bold">
        <p>
          {t.selected} {rows.length.toLocaleString(locale)}
        </p>
        <ul className="max-h-32 overflow-y-auto rounded-control bg-background p-3 [overflow-wrap:anywhere]">
          {rows.map((row) => (
            <li key={row.id} className="py-1">
              <bdi>{row.name}</bdi> <bdi className="font-medium text-ink-muted">{row.email}</bdi>
            </li>
          ))}
        </ul>
        <fieldset className="grid gap-2">
          <legend className="mb-2">{e.content}</legend>
          {(["details", "activity"] as const).map((content) => (
            <label
              key={content}
              className="flex cursor-pointer items-start gap-3 rounded-control border border-line p-3 focus-within:ring-2 has-checked:border-primary has-checked:bg-secondary"
            >
              <input
                type="radio"
                name="content"
                value={content}
                defaultChecked={content === "details"}
                className="mt-1 accent-primary"
              />
              <span>
                {e[content]}
                <span className="block font-medium text-ink-muted">
                  {content === "details" ? e.detailsHelp : e.activityHelp}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        <label>
          {audit.reason}
          <select required name="reason" defaultValue="" className={field}>
            <option disabled value="">
              {t.select}
            </option>
            {Object.entries(audit.reasons).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <AlertBanner tone="warning">{e.warning}</AlertBanner>
        <div className="flex flex-wrap justify-end gap-4">
          <button type="button" onClick={close}>
            {t.cancel}
          </button>
          <Button type="submit">{reauth.next}</Button>
        </div>
      </form>
    </Dialog>
  );
}

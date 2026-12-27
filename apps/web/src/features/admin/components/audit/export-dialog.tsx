import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import { AlertBanner, Button, Dialog, SelectField } from "@tibyan/ui";
import { useState } from "react";
import {
  type AuditFilters,
  MAX_EXPORT_ROWS,
  exportAuditEvents,
  saveExport,
} from "@/features/admin/api/admin-api";
import { DownloadIcon } from "@/shared/components/dashboard-icons";
import { fill } from "@/shared/utils/session-format";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

/**
 * Export confirmation: how many events go into the file and its format, then the CSV download.
 * The API exports at most 5,000 events, newest first, and records the export in the log.
 */
export function ExportDialog({
  total,
  rangeLabel,
  refresh,
  filters,
  onClose,
}: {
  total: number;
  rangeLabel: string;
  refresh: (truncated: boolean) => void;
  filters: AuditFilters;
  onClose: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const e = t.exportDialog;
  const [confirm, request] = useState(false),
    [format, choose] = useState("csv"),
    [reason, setReason] = useState("");
  const count = formatNumber(locale, Math.min(total, MAX_EXPORT_ROWS));

  const session = getSession();
  if (confirm && session.status === "signed-in")
    return (
      <ReauthDialog
        token={session.token}
        close={onClose}
        title={fill(e.confirm, { count })}
        summary={[rangeLabel, format.toUpperCase()].join(" · ")}
        risk={dict.admin.reauth.sensitive}
        success={format.toUpperCase()}
        operations={[{ path: "/audit-events/export", values: { ...filters, format, reason } }]}
        finish={({ truncated }) => {
          onClose();
          refresh(!!truncated);
        }}
        download={async (password, confirmationId) => {
          const result = await exportAuditEvents(session.token, filters, {
            format,
            reason,
            password,
            confirmationId,
          });
          if (!result.ok) return result;
          saveExport(result.data);
          return { ok: true, data: { truncated: result.data.truncated } };
        }}
      />
    );
  return (
    <Dialog
      open
      onClose={onClose}
      title={fill(e.title, { count })}
      closeLabel={t.detail.close}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {e.cancel}
          </Button>
          <Button disabled={!reason} onClick={() => request(true)}>
            <DownloadIcon className="size-5 shrink-0" />
            {fill(e.confirm, { count })}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-[22px] font-medium text-ink-muted">
        {[
          rangeLabel,
          filters.action ? t.actions[filters.action] : t.allTypes,
          filters.category ? t.categories[filters.category] : null,
          filters.risk ? t.risks[filters.risk] : null,
          filters.role ? t.roles[filters.role as keyof typeof t.roles] : null,
          filters.result ? t.results[filters.result] : null,
          filters.q,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <fieldset>
        <legend className="font-bold">{e.format}</legend>
        {["csv", "json"].map((value) => (
          <label
            key={value}
            className="me-2 inline-flex cursor-pointer rounded-full border p-3 font-bold focus-within:ring has-checked:bg-secondary has-checked:text-primary"
          >
            <input
              type="radio"
              className="sr-only"
              name="format"
              checked={format === value}
              onChange={() => choose(value)}
            />
            {value === "csv" ? e.csv : t.format}
          </label>
        ))}
      </fieldset>
      <AlertBanner tone="warning">{t.warning}</AlertBanner>
      <SelectField
        id="audit-export-reason"
        label={t.reason}
        value={reason}
        onChange={(ev) => setReason(ev.target.value)}
        options={[
          { value: "", label: dict.admin.customers.select },
          ...Object.entries(t.reasons).map(([value, label]) => ({ value, label })),
        ]}
      />
      {total > MAX_EXPORT_ROWS && (
        <AlertBanner tone="warning" title={e.cappedTitle}>
          {fill(e.cappedBody, {
            total: formatNumber(locale, total),
            max: formatNumber(locale, MAX_EXPORT_ROWS),
          })}
        </AlertBanner>
      )}
    </Dialog>
  );
}

import type { Dispatch, SetStateAction } from "react";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";
import type { Summary } from "@/features/admin/components/support-flags";

const reasons = [
  "shared_login",
  "security",
  "broke_rules",
  "left_the_team",
  "asked_by_owner",
  "other",
] as const;

type NewAccountFieldsProps = {
  used: string;
  setUsed: Dispatch<SetStateAction<string>>;
};

/** The name, email and role of a new account. */
export function NewAccountFields({ used, setUsed }: NewAccountFieldsProps) {
  const { dict } = useI18n();
  const { customers: t, audit } = dict.admin;
  return (
    <>
      <label>
        {t.name}
        <input className={field} required name="name" maxLength={80} />
      </label>
      <label>
        {t.email}
        <input
          className={field}
          required
          name="email"
          type="email"
          dir="ltr"
          maxLength={254}
          autoComplete="off"
          aria-invalid={!!used}
          aria-describedby="account-email-problem"
          onChange={() => setUsed("")}
        />
      </label>
      <p id="account-email-problem" role="alert" className="-mt-2 text-danger empty:hidden">
        {used}
      </p>
      <label>
        {t.role}
        <select required name="role" className={field} defaultValue="">
          <option value="" disabled>
            {t.select}
          </option>
          {staffRoles
            .filter((role) => role !== "platform_admin")
            .map((role) => (
              <option key={role} value={role}>
                {role === "reviewer" ? t.reviewer : audit.roles[role]}
              </option>
            ))}
        </select>
      </label>
      <p className="font-medium text-ink-muted">{t.inviteHelp}</p>
    </>
  );
}

type ActionImpactProps = {
  rows: Customer[];
  linked: number[] | null | undefined;
  deleting: Customer | undefined;
  groups: number[];
};

/** What closing or deleting these accounts means. */
export function ActionImpact({ rows, linked, deleting, groups }: ActionImpactProps) {
  const { dict } = useI18n();
  const { customers: t } = dict.admin;
  return (
    <ul className="max-h-44 overflow-y-auto rounded-control bg-background p-3 [overflow-wrap:anywhere]">
      {rows.map((row, i) => (
        <li key={row.id} className="py-1">
          <bdi>{row.name}</bdi> <bdi>{row.email}</bdi>
          {linked && row.role === "parent" && (
            <p className="text-warning">
              {deleting ? t.deleteChildren : t.parentImpact} {linked[i]}
            </p>
          )}
          {linked && row.role === "teacher" && (
            <p className="text-warning">
              {t.teacherImpact} {linked[i]}{" "}
              {
                <span className="block">
                  {dict.admin.staffModule.groups} {groups[i]}{" "}
                  {!!(linked[i] || groups[i]) && dict.admin.staffModule.impact}
                </span>
              }
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

type ActionReasonProps = {
  linked: number[] | null | undefined;
  setLinked: Dispatch<SetStateAction<number[] | null | undefined>>;
  retry: Dispatch<SetStateAction<number>>;
  rows: Customer[];
  busy: boolean;
  deleting: Customer | undefined;
  used: string;
  setUsed: Dispatch<SetStateAction<string>>;
};

/** The reason, and the typed email for a deletion. */
export function ActionReason({
  linked,
  setLinked,
  retry,
  rows,
  busy,
  deleting,
  used,
  setUsed,
}: ActionReasonProps) {
  const { dict } = useI18n();
  const { customers: t, audit } = dict.admin;
  return (
    <>
      {linked === undefined ? (
        <Skeleton className="h-8 w-full" />
      ) : linked === null ? (
        <AlertBanner tone="danger">
          {t.failed}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setLinked(undefined);
              retry((v) => v + 1);
            }}
          >
            {audit.retry}
          </button>
        </AlertBanner>
      ) : null}
      {rows.length > 1 && <p>{t.bulk}</p>}
      <label>
        {t.reason}
        <select required name="reason" defaultValue="" className={field}>
          <option disabled value="">
            {t.select}
          </option>
          {reasons.map((r) => (
            <option key={r} value={r}>
              {t[r]}
            </option>
          ))}
        </select>
      </label>
      {busy && <AlertBanner tone="warning">{t.deleteBusy}</AlertBanner>}
      {deleting && (
        <>
          <label>
            {t.typeEmail}
            <input
              className={field}
              required
              name="email"
              type="email"
              dir="ltr"
              autoComplete="off"
              placeholder={deleting.email}
              aria-invalid={!!used}
              aria-describedby="account-email-problem"
              onChange={() => setUsed("")}
            />
          </label>
          <p id="account-email-problem" role="alert" className="-mt-2 text-danger empty:hidden">
            {used}
          </p>
        </>
      )}
    </>
  );
}

export const staffRoles = ["teacher", "content_admin", "reviewer", "platform_admin"] as const;

export const field =
  "block mt-1 min-w-0 w-full rounded-control border border-ink-muted bg-surface px-3 py-3 font-medium text-ink";

export type Customer = {
  flags?: Summary[];
  id: string;
  name: string | null;
  email: string;
  role: "parent" | (typeof staffRoles)[number];
  status: "pending" | "active" | "suspended" | "deactivated";
  /** null: not used since this was first kept. */
  lastActiveAt?: string | null;
};

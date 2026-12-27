import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useId, useState } from "react";
import {
  NOTIFICATION_KEYS,
  type NotificationKey,
  updateNotifications,
} from "@/shared/utils/family-account";
import { CheckIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { CARD, PHONE_PADDING, RAISED, TITLE, CHECKBOX } from "./settings-look";
import type { CardProps } from "./parent-settings";

/**
 * Notifications: four switches as checkboxes. The design has no Save, so each one saves when it
 * changes; it shows at once and goes back if the API refuses.
 */
export function NotificationsCard({ account, keep }: CardProps) {
  const { dict } = useI18n();
  const p = dict.parentProfile;
  const id = useId();
  const [saving, setSaving] = useState<NotificationKey>();
  const [status, setStatus] = useState<"saved" | "failed">();

  async function toggle(key: NotificationKey, on: boolean) {
    const session = getSession();
    if (!account || session.status !== "signed-in") return;
    setSaving(key);
    setStatus(undefined);
    keep({ ...account, notifications: { ...account.notifications, [key]: on } });
    const result = await updateNotifications(session.token, { [key]: on });
    setSaving(undefined);
    keep(result.ok ? result.data : account);
    setStatus(result.ok ? "saved" : "failed");
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={`flex flex-col gap-3 lg:gap-4 ${CARD} ${PHONE_PADDING} ${RAISED}`}
    >
      <h2 id={`${id}-title`} className={TITLE}>
        {p.notifications}
      </h2>
      {account ? (
        <ul className="flex flex-col gap-3 lg:gap-4">
          {NOTIFICATION_KEYS.map((key) => (
            <li key={key}>
              <label className="flex min-h-14 cursor-pointer items-center gap-3 leading-6 font-bold text-ink">
                <span className="relative grid size-6 shrink-0">
                  <input
                    type="checkbox"
                    checked={account.notifications[key]}
                    // Not disabled, which would drop the keyboard focus: a change waits instead.
                    aria-disabled={saving !== undefined || undefined}
                    aria-busy={saving === key || undefined}
                    onChange={(event) => {
                      if (saving === undefined) void toggle(key, event.target.checked);
                    }}
                    className={CHECKBOX}
                  />
                  <CheckIcon className="pointer-events-none absolute inset-0 m-auto size-4 text-on-primary opacity-0 peer-checked:opacity-100" />
                </span>
                {p.notificationLabels[key]}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <Skeleton className="h-[264px] w-full rounded-xl" />
      )}
      <p role="status" className="sr-only">
        {status === "saved" ? p.notificationsSaved : ""}
      </p>
      {status === "failed" && <AlertBanner tone="danger">{p.notificationsFailed}</AlertBanner>}
    </section>
  );
}

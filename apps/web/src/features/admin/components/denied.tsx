import { LockIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";

/** For staff of another role who open a Platform Admin page: who may, and what their own role is. */
export function Denied({ title, help }: { title: string; help: string }) {
  const { dict } = useI18n();
  const session = useSession();
  if (session.status !== "signed-in") return null;
  const roles: Record<string, string> = dict.admin.audit.roles;
  return (
    <section className="grid min-w-0 justify-items-center gap-4 rounded-card border border-line bg-surface p-5 py-16 text-center">
      <LockIcon className="size-16 rounded-full bg-surface-muted p-4 text-ink-muted" />
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="max-w-sm text-sm text-ink-muted">
        {help.replace("{role}", roles[session.account.roles[0] ?? ""] ?? "")}
      </p>
    </section>
  );
}

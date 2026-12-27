import { PageTitle } from "@/shared/components/page-title";
import { ShieldCheckIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import { Denied } from "@/features/admin/components/denied";
import { Settings } from "@/features/admin/components/platform-settings";

// The platform's settings (docs/contracts/admin-settings.md). What may be chosen, what is high risk
// and what is only saved all come from the API.

/** The platform's settings, for admins only. */
export function Component() {
  const { dict } = useI18n();
  const t = dict.admin.settings;
  const session = useSession();
  if (session.status !== "signed-in") return null;
  return (
    <>
      <PageTitle title={dict.admin.pages.settings} />
      <header>
        <h1 className="text-[2rem] font-bold">{dict.admin.pages.settings}</h1>
        <p className="text-sm text-ink-muted">{t.subtitle}</p>
      </header>
      <p className="flex items-start gap-2 rounded-control bg-info-tint p-4 text-sm font-bold text-info">
        <ShieldCheckIcon className="size-5 shrink-0" />
        {t.intro}
      </p>
      {session.account.roles.includes("platform_admin") && !session.childLogin ? (
        <Settings key={session.account.userId} token={session.token} />
      ) : (
        <Denied title={t.deniedTitle} help={t.deniedRole} />
      )}
    </>
  );
}

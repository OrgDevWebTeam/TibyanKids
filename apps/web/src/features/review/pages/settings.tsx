import { REVIEWER_ME } from "@/shared/utils/content-admin-account";
import { useI18n } from "@/shared/i18n/locale-data";
import { AdminProfile } from "@/features/content/pages/admin-profile-page";

// The reviewer's Settings (Mohammad, 2026-12-26): their details, the email (with the password and
// a code), the password, the site language and the theme. Ola drew none; the content admin's
// Settings are the same page (admin-profile-page.tsx).
export function Component() {
  const { dict } = useI18n();
  const t = dict.reviewAdmin;
  return (
    <AdminProfile
      base={REVIEWER_ME}
      title={t.settings}
      intro={t.settingsIntro}
      role={t.role}
      logOutBody={t.settingsLogOut}
    />
  );
}

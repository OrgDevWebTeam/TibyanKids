import { REVIEWER_ME } from "@/features/account/content-admin-account";
import { useI18n } from "@/i18n/locale-data";
import { AdminProfile } from "../content-admin/admin-profile-page";

// The reviewer's Settings (Mohammad, 2026-12-26): their details, the email (with the password and
// a code), the password, the site language and the theme. Ola drew none, so it is the content
// admin's Admin profile without the notification switches.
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
      notifications={false}
    />
  );
}

import { REVIEWER_ME } from "@/shared/utils/content-admin-account";
import { useI18n } from "@/shared/i18n/locale-data";
import { AdminProfile } from "@/features/content/pages/admin-profile-page";

/** The reviewer's settings, the same page as the content admin's. */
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

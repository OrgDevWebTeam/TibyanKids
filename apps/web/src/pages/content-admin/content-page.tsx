import { PageTitle } from "@/components/page-title";
import { TeacherPageHeader } from "@/features/dashboard/teacher-frame";
import { useI18n } from "@/i18n/locale-data";

// The content admin's Content page (tibyan v2, "Content dashboard", /admin/content). This step
// draws the workspace frame around its heading; the search, filters and table come next.

export function Component() {
  const { dict } = useI18n();
  const t = dict.contentAdmin.content;

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={t.subtitle} />
    </>
  );
}

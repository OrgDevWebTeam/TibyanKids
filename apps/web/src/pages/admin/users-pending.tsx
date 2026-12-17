import { useMatch } from "react-router";
import { PageTitle } from "@/components/page-title";
import { useI18n } from "@/i18n/locale-data";
export function Component() {
  const t = useI18n().dict.admin;
  const title = useMatch("/:locale/admin/users/staff") ? t.pages.staff : t.pages.customers;
  return (
    <section className="rounded-card border border-line bg-surface p-6">
      <PageTitle title={title} />
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2 text-ink-muted">{t.unavailable}</p>
    </section>
  );
}

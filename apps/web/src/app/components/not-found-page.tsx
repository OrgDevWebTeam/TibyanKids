import { EmptyState, buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { useI18n } from "@/shared/i18n/locale-data";
import { homePage } from "@/shared/session/entry";
import { useSession } from "@/shared/session/session-store";

// X06 — localized 404. Static hosting answers every path with the app, so the app decides this.
// "Back to home" opens the visitor's own home: the dashboard (or their pages, or the child's day)
// when signed in, the landing page otherwise.
export function NotFoundPage() {
  const { dict, locale } = useI18n();
  const home = homePage(useSession());

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-16">
      <PageTitle title={dict.notFound.title} />
      <EmptyState
        headingLevel={1}
        title={dict.notFound.title}
        description={dict.notFound.body}
        action={
          <Link
            to={home ? `/${locale}/${home}` : `/${locale}`}
            className={buttonClasses("secondary")}
          >
            {dict.notFound.home}
          </Link>
        }
      />
    </main>
  );
}

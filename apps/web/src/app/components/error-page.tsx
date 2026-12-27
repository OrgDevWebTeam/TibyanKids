import { Button, EmptyState } from "@tibyan/ui";
import { useShellText } from "@/shared/i18n/shell-text";

/** X06 — an error inside a page, with a retry button. */
export function ErrorPage() {
  // Details never reach the screen, only the browser console
  const text = useShellText();

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-16">
      <title>{text.error.title}</title>
      <EmptyState
        headingLevel={1}
        title={text.error.title}
        description={text.error.body}
        action={<Button onClick={() => window.location.reload()}>{text.error.retry}</Button>}
      />
    </main>
  );
}

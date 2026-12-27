import { AlertBanner, Button, EmptyState } from "@tibyan/ui";
import { useState } from "react";
import { useLocation } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";

/**
 * The link at the end of a product news email or an offer. The token is after `#`, so it reaches no server log.
 * It asks first: mail apps open links by themselves to check them.
 */
export function Component() {
  const { dict } = useI18n();
  const token = useLocation().hash.slice(1);
  // An offer's link stops offers only
  const t = { ...dict.stopNews, ...(token.startsWith("offers.") ? dict.stopNews.offers : {}) };
  const [state, setState] = useState<"ask" | "busy" | "done" | "bad" | "failed">(
    token ? "ask" : "bad",
  );

  async function stop() {
    setState("busy");
    const result = await apiRequest("/api/v1/product-news/stop", {
      method: "POST",
      body: { token },
    });
    setState(result.ok ? "done" : result.error.kind === "invalid" ? "bad" : "failed");
  }

  const [title, body] =
    state === "done"
      ? [t.done, t.doneBody]
      : state === "bad"
        ? [t.bad, t.badBody]
        : [t.title, t.body];
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <PageTitle title={t.title} />
      <div role="status">
        <EmptyState headingLevel={1} title={title} description={body} />
      </div>
      {state === "failed" && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
      {state !== "done" && state !== "bad" && (
        <div className="flex justify-center">
          <Button type="button" disabled={state === "busy"} onClick={() => void stop()}>
            {state === "busy" ? t.busy : t.action}
          </Button>
        </div>
      )}
    </main>
  );
}

import { useEffect, useState } from "react";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import {
  getReadiness,
  type Readiness,
  type ReadinessCheck,
} from "@/features/admin/utils/server-settings";
import { CircleAlertIcon, CircleCheckIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";

/** What a real site needs and whether it is there. No value is ever shown. */
export function LaunchChecks({ token, version }: { token: string; version: number }) {
  const { dict } = useI18n();
  const t = dict.admin.settings.launch;
  const [state, load] = useState<Readiness | null>();

  useEffect(() => {
    let live = true;
    void getReadiness(token).then((result) => {
      if (live) load(result.ok ? result.data : null);
    });
    return () => {
      live = false;
    };
  }, [token, version]);

  if (!state)
    return state === null ? (
      <AlertBanner tone="danger">{t.loadError}</AlertBanner>
    ) : (
      <Skeleton className="h-64 w-full" />
    );
  const list = (where: ReadinessCheck["where"]) => (
    <div>
      <h3 className="font-bold">{t.where[where]}</h3>
      <p className="text-sm text-ink-muted">{t.whereHelp[where]}</p>
      <ul className="mt-3 divide-y divide-line text-sm">
        {state.checks
          .filter((check) => check.where === where)
          .map(({ key, ok, variable }) => (
            <li key={key} className="flex items-start gap-3 py-2">
              {ok ? (
                <CircleCheckIcon className="size-5 shrink-0 text-success" />
              ) : (
                <CircleAlertIcon className="size-5 shrink-0 text-warning" />
              )}
              <span className="min-w-0 flex-1">
                {(t.checks as Record<string, string>)[key] ?? key}
                {variable && (
                  <span className="block text-xs [overflow-wrap:anywhere] text-ink-muted">
                    <bdi>{variable}</bdi>
                  </span>
                )}
              </span>
              <span className={"font-bold " + (ok ? "text-success" : "text-warning")}>
                {ok ? t.ready : t.missing}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
  return (
    <>
      <p className="rounded-control bg-info-tint p-4 text-sm font-bold text-info">
        {t.environment.replace("{name}", t.environments[state.environment])}
      </p>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        {list("settings")}
        {list("server")}
      </div>
    </>
  );
}

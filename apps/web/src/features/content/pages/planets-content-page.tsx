import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { PageTitle } from "@/shared/components/page-title";
import { PLANETS } from "@/features/content/utils/planet-work";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { type Data, load, PlanetList } from "@/features/content/components/planet-list";

// Planets Content: each planet's levels and their order. A new level or planet is reviewed again, a place is not.

/** All the content. */
export function Component() {
  const { dict } = useI18n();
  const t = dict.contentAdmin.planets;
  const [state, setState] = useState<ApiResult<Data>>();

  const read = useCallback(async () => {
    const session = getSession();
    if (session.status === "signed-in") setState(await load(session.token));
  }, []);
  useEffect(() => {
    void read();
  }, [read]);

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={t.subtitle} />
      {!state ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          {PLANETS.map((planet) => (
            <Skeleton key={planet} className="h-20 w-full rounded-card" />
          ))}
        </div>
      ) : state.ok ? (
        <PlanetList
          data={state.data}
          onChange={(data) => setState({ ok: true, data })}
          read={read}
        />
      ) : (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => void read()}>
              {t.retry}
            </Button>
          }
        >
          {t.loadFailed}
        </AlertBanner>
      )}
    </>
  );
}

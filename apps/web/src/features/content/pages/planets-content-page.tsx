import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { PageTitle } from "@/shared/components/page-title";
import { PLANETS } from "@/features/content/utils/planet-work";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { type Data, load, PlanetList } from "@/features/content/components/planet-list";

// The content admin's Planets Content page (/admin/planets-content): the planets of Child World, each
// opened by its arrow (?open=faith opens one at once), and in each its three levels: Beginner,
// Intermediate and Advanced (Mohammad, 21/12). This replaces Ola's list of Faith and Manners (tibyan
// v2, 432-164337).
//
// What is created on a level of Faith, Manners or Story is a lesson of that level, for the age band it
// shows. It stays until the admin removes it. It is dragged to another place, level or planet; a new
// level or planet opens it in Edit planet content, since a Review admin approves the change. Quran
// and Arabic are the lessons that come with the app: their order can change, never their words, since
// each has its recordings and its AI check. The admin adds letters, words and sentences to Arabic. What was sent to review is on its level from that moment.
// A planet's tasks, which belong to days, are apart from its lessons. They are dragged too: to another
// place or planet, which sends the task to review for its new planet. Family tasks are not tasks of the
// child's: they are suggested to the parents and on no planet, so they have a card of their own after
// the planets, and stay in it.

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

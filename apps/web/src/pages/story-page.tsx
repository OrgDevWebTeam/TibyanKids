import { EmptyState, buttonClasses } from "@tibyan/ui";
import { Link, type LoaderFunctionArgs, redirect, useLoaderData } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { getChildDetails } from "@/features/children/children-api";
import { type Pet, chosenPet } from "@/features/pet/pet-choice";
import "@/features/story/child-world.css";
import { RotatePrompt } from "@/features/story/rotate-prompt";
import { SpaceBackground } from "@/features/story/space-background";
import { chosenStory } from "@/features/story/story-choice";
import {
  type VideoStory,
  getLatestVideoStory,
  getVideoStory,
} from "@/features/story/story-planet-api";
import { useI18n } from "@/i18n/locale-data";
import { type ApiError } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { StoryPlanet } from "./lesson/story-planet";

// The Story planet (Figma "Child World · 6–8", section "11· Story planet"): the story of the
// child's day, or the newest one, as a video in the cockpit, then its celebration. The stories come
// from the Content admin through the API; until there is one, the planet says so.

type StoryData =
  | { childId: string; childName: string; girl: boolean; pet: Pet; story: VideoStory | null }
  | { error: ApiError };

export async function loader({ params }: LoaderFunctionArgs): Promise<StoryData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  const [story, details] = await Promise.all([
    findStory(session.token, child.id),
    getChildDetails(session.token, child.id),
  ]);
  if (!story.ok) return { error: story.error };
  return {
    childId: child.id,
    childName: child.displayName,
    girl: details.ok && details.data.gender === "female",
    pet: chosenPet(child.id) ?? "cat",
    story: story.data,
  };
}

/** The story opened from the day's plan, else the newest one for the child's age. */
async function findStory(token: string, childId: string) {
  const chosen = chosenStory();
  if (chosen) {
    const story = await getVideoStory(token, childId, chosen);
    if (story.ok && story.data) return story;
  }
  return getLatestVideoStory(token, childId);
}

export function Component() {
  const data = useLoaderData<StoryData>();
  const { dict, locale } = useI18n();
  const t = dict.storyPlanet;

  if (!("error" in data) && data.story) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={t.title} />
        <StoryPlanet key={data.story.id} {...data} story={data.story} />
        <RotatePrompt />
      </div>
    );
  }

  let body = <EmptyState title={t.emptyTitle} description={t.emptyBody} />;
  if ("error" in data) {
    body =
      data.error.kind === "forbidden" ? (
        <EmptyState title={dict.today.noConsentTitle} description={dict.today.noConsentBody} />
      ) : (
        <LoadFailed />
      );
  }
  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={t.title} />
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-8">
        {body}
        <Link to={`/${locale}/today`} className={`${buttonClasses("ghost")} self-center`}>
          {dict.story.backToSpace}
        </Link>
      </main>
    </div>
  );
}

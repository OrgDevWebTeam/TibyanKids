import { AlertBanner } from "@tibyan/ui";
import { type ReactNode } from "react";
import {
  GAP_STEP,
  STORY_STEPS,
  type StoryForm,
  type StoryGap,
  type StoryMission,
  gapSteps,
} from "@/features/content-admin/add-story";
import { VideoIcon } from "@/features/sessions/session-icons";
import { formatDate, formatNumber } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { CARD, CardHeading } from "./planet-form";
import { type VideoState, VideoPreview } from "./video-card";

// Step 5 · Preview (tibyan v2, "content admin" · Building a Story, 233-244015 and 233-244079): the
// story as a learner sees it, in the app's language, and what still stops it going to review. The
// challenge and the outcomes "For parents and teachers" join it with steps 2 and 4.

/** A white card on the Preview's lavender panel: its small label, then what the child sees. */
function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <article className="flex flex-col gap-2 rounded-card bg-surface p-4">
      <p className="text-[13px] leading-5 font-medium text-ink-muted">{label}</p>
      {children}
    </article>
  );
}

export function StoryPreview({
  form,
  video,
  gaps,
}: {
  form: StoryForm;
  video: VideoState;
  gaps: readonly StoryGap[];
}) {
  const { dict, locale } = useI18n();
  const s = dict.contentAdmin.add.story;
  const p = s.preview;
  // The learner's app language, or the English side while the Arabic one is empty
  const shown = (english: string, arabic: string) =>
    (locale === "ar" && arabic.trim() !== "" ? arabic : english).trim();
  const planet = (name: string) => p.planet.replace("{planet}", name);

  const mission = (item: StoryMission, when: string) => (
    <>
      <h3 className="text-lg leading-7 font-bold text-ink">
        {shown(item.title, item.arabicTitle) || p.untitled}
      </h3>
      {shown(item.does, item.arabicDoes) && (
        <p className="leading-6 text-ink">{shown(item.does, item.arabicDoes)}</p>
      )}
      <p className="text-[13px] leading-5 font-medium text-ink-muted">{when}</p>
    </>
  );

  const second = form.second;
  const secondWhen = [
    second.date
      ? formatDate(locale, new Date(`${second.date}T00:00:00`), {
          weekday: "short",
          day: "numeric",
          month: "short",
        })
      : p.noDate,
    second.planet ? planet(dict.contentAdmin.content.pillars[second.planet]) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className={CARD} aria-labelledby="story-step">
      <CardHeading id="story-step" title={p.heading} sub={p.sub} />
      <div className="grid gap-3 rounded-card bg-secondary/40 p-3.5 md:grid-cols-2">
        <Card label={p.watch}>
          {video.stage === "empty" ? (
            <div className="grid aspect-video place-items-center rounded-card bg-secondary">
              <VideoIcon className="size-10 text-primary" />
              <span className="sr-only">{p.noVideo}</span>
            </div>
          ) : (
            <VideoPreview state={video} />
          )}
          <h3 className="text-lg leading-7 font-bold text-ink">
            {shown(form.title, form.arabicTitle) || p.untitled}
          </h3>
        </Card>
        <Card label={p.doMission}>
          {mission(form.mission, `${p.afterStory} · ${planet(s.steps.story)}`)}
        </Card>
        {second.on && <Card label={s.second}>{mission(second, secondWhen)}</Card>}
      </div>
      {gaps.length > 0 && (
        <AlertBanner tone="danger" title={p.cantSend}>
          {gapSteps(gaps).map((step) => (
            <span key={step} className="block">
              {p.missing
                .replace(
                  "{items}",
                  gaps
                    .filter((gap) => GAP_STEP[gap] === step)
                    .map((gap) => p.gaps[gap])
                    .join(locale === "ar" ? "، " : ", "),
                )
                .replace(
                  "{step}",
                  `${s.step.replace("{n}", formatNumber(locale, STORY_STEPS.indexOf(step) + 1))} · ${s.steps[step]}`,
                )}
            </span>
          ))}
        </AlertBanner>
      )}
    </section>
  );
}

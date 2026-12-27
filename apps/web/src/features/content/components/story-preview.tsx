import { AlertBanner } from "@tibyan/ui";
import { type ReactNode } from "react";
import {
  GAP_STEP,
  STORY_STEPS,
  type StoryForm,
  type StoryGap,
  type StoryMission,
  gapSteps,
} from "@/features/content/utils/add-story";
import { VideoIcon } from "@/shared/components/session-icons";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSides } from "./form-languages";
import { CARD, CardHeading } from "./planet-form-look";
import { type VideoState, VideoPreview } from "./video-card";

// Step 5 · Preview (tibyan v2, "content admin" · Building a Story, 233-244015, 233-244079 and
// 436-167157): the story as a learner sees it, in the app's language, with its challenge, its
// missions and the outcomes "For parents and teachers", then what still stops it going to review,
// "Ready for review", or "Sent to review" once it went.

/** A white card on the Preview's lavender panel: its small label, then what the child sees. */
function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <article className="flex flex-col gap-2 rounded-card bg-surface p-4">
      <p className="text-[13px] leading-5 font-medium text-ink-muted">{label}</p>
      {children}
    </article>
  );
}

/** The story as the child will see it. */
export function StoryPreview({
  form,
  video,
  gaps,
  sent = false,
}: {
  form: StoryForm;
  video: VideoState;
  gaps: readonly StoryGap[];
  /** Sent to review: Ola's "This is the story you sent to review" and the blue note. */
  sent?: boolean;
}) {
  const { dict, locale } = useI18n();
  const s = dict.contentAdmin.add.story;
  const p = s.preview;
  const { one } = useSides();
  // The learner's app language, or the English side while the Arabic one is empty. While only one
  // language is written, that one: the other side can be an older text's translation.
  const shown = (english: string, arabic: string) =>
    (locale === "ar" && (one || arabic.trim() !== "") ? arabic : english).trim();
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
  const challenge = form.challenge;
  const choices = challenge.choices.filter((choice) => shown(choice.text, choice.arabicText));
  const outcomes = form.outcomes.filter((outcome) => shown(outcome.text, outcome.arabicText));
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
      <CardHeading id="story-step" title={p.heading} sub={sent ? p.sentSub : p.sub} />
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
        {challenge.on && (
          <Card label={p.answer}>
            <h3 className="text-lg leading-7 font-bold text-ink">
              {shown(challenge.question, challenge.arabicQuestion) || p.untitled}
            </h3>
            <ul className="flex flex-col gap-2.5">
              {choices.map((choice, place) => (
                <li
                  key={place}
                  className="flex min-h-11 items-center rounded-xl border border-line px-3 py-2 text-[15px] leading-6 font-bold text-ink"
                >
                  {shown(choice.text, choice.arabicText)}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {form.mission.on && (
          <Card label={p.doMission}>
            {mission(form.mission, `${p.afterStory} · ${planet(s.steps.story)}`)}
          </Card>
        )}
        {form.mission.on && second.on && (
          <Card label={s.second}>{mission(second, secondWhen)}</Card>
        )}
      </div>
      {form.mission.on && (
        <section
          aria-labelledby="story-parents"
          className="flex flex-col gap-3 rounded-card border border-line p-4 md:p-5"
        >
          <h3 id="story-parents" className="leading-6 font-bold text-ink">
            {p.forParents}
          </h3>
          <dl className="flex flex-col gap-1 md:flex-row md:gap-6">
            <dt className="leading-6 font-bold text-ink md:w-[120px] md:shrink-0">
              {s.steps.outcomes}
            </dt>
            <dd className="flex flex-col text-[13px] leading-5 font-medium text-ink-muted">
              {outcomes.length > 0 ? (
                outcomes.map((outcome, place) => (
                  <span key={place}>
                    {[
                      shown(outcome.text, outcome.arabicText),
                      ...outcome.competencies.map(
                        (item) => dict.contentAdmin.content.pillars[item],
                      ),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                ))
              ) : (
                <span>{p.noOutcomes}</span>
              )}
            </dd>
          </dl>
        </section>
      )}
      {gaps.length === 0 && sent && (
        <AlertBanner tone="info" title={p.sentTitle}>
          {p.sentBody}
        </AlertBanner>
      )}
      {gaps.length === 0 && !sent && (
        <AlertBanner tone="success" title={p.readyTitle}>
          {p.readyBody}
        </AlertBanner>
      )}
      {gaps.length > 0 && (
        <AlertBanner tone="danger" title={p.cantSend}>
          {gapSteps(gaps).map((step) => (
            <span key={step} className="block">
              {p.missing
                .replace(
                  "{items}",
                  gaps
                    .filter((gap) => GAP_STEP[gap] === step)
                    .map((gap) => (one ? { ...p.gaps, ...p.gapsOne } : p.gaps)[gap])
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

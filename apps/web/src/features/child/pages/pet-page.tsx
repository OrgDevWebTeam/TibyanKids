import { Button } from "@tibyan/ui";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { type ChildSummary, loadChildSummary } from "@/features/child/utils/child-summary";
import { ChildWorldBar } from "@/features/child/components/child-world-bar";
import { useChildLesson } from "@/features/child/hooks/use-child-lesson";
import { CheckIcon } from "@/shared/components/dashboard-icons";
import { savePet, syncPet } from "@/features/child/api/pet-api";
import { PETS, PET_ART, type Pet } from "@/features/child/utils/pet-choice";
import "@/shared/styles/child-world.css";
import { RotatePrompt } from "@/features/child/components/lesson/rotate-prompt";
import { SpaceBackground } from "@/shared/components/space-background";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// "Choose your space buddy!" (Figma "Child World · 6–8", section 4 · Pet), in Phone landscape
// (844×390), Tablet (1024×768) and Desktop (1440×1024), English and Arabic. The first time the
// child reaches their day, they pick one of four pets; the API
// keeps the choice, with a copy on this device (`pet-api`). Nothing is selected at
// first (the frames show the cat selected as a sample), so the button waits for a choice. The nav
// bar is the Child World's (`ChildWorldBar`). The design has no portrait layout, on purpose (Ola, 09/12: a game does not work upright):
// a phone held upright gets the rotate prompt, as on the Welcome and the home, and behind it the
// cards go two by two.

type PetData = { childId: string; chosen?: Pet; summary: ChildSummary };

/** Reads the child's pet and points. */
export async function loader({ params }: LoaderFunctionArgs): Promise<PetData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);
  const summary = await loadChildSummary(session.token, child.id);
  return {
    childId: child.id,
    chosen: syncPet(session.token, child.id, summary.details?.pet),
    summary,
  };
}

// Glass/Child · Surface (white at 3%, a 16% border), and the selected card: action/secondary with
// a 4px border/selected stroke (1px border and 3px inside, so selecting moves nothing) and a violet
// glow.
const CARD = "border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] backdrop-blur-md";
const CARD_SELECTED =
  "border-primary bg-secondary shadow-[inset_0_0_0_3px_var(--tibyan-primary),0_0_32px_rgb(125_92_255/0.6)]";
const CARD_FOCUS =
  "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus";
// The art's size in each frame. The rabbit is drawn smaller than the others: on desktops 190×252
// (Ola, 09/12, the English Desktop frame), the others 190×285.
const ART_SIZE: Record<Pet, string> = {
  rabbit:
    "h-[87.92px] w-[66.1px] tablet:h-[171.3px] tablet:w-[128.8px] desktop:h-[252px] desktop:w-[190px]",
  cat: "h-[108px] w-[72px] tablet:h-[210px] tablet:w-[140px] desktop:h-[285px] desktop:w-[190px]",
  dog: "h-[108px] w-[72px] tablet:h-[210px] tablet:w-[140px] desktop:h-[285px] desktop:w-[190px]",
  bird: "h-[108px] w-[72px] tablet:h-[210px] tablet:w-[140px] desktop:h-[285px] desktop:w-[190px]",
};

/** Where the child chooses a pet. */
export function Component() {
  const data = useLoaderData<PetData>();
  const { dict, locale } = useI18n();
  const t = dict.pet;
  const navigate = useNavigate();
  const reminder = useChildLesson();
  const [pet, setPet] = useState<Pet | undefined>(data.chosen);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const arabic = locale === "ar";

  useLayoutEffect(() => heading.current?.focus(), []);

  async function choose() {
    const session = getSession();
    if (!pet || session.status !== "signed-in") return;
    setSaving(true);
    setFailed(false);
    const result = await savePet(session.token, data.childId, pet);
    setSaving(false);
    if (!result.ok) return setFailed(true);
    void navigate(`/${locale}/today`);
  }

  return (
    <div className="child-world flex min-h-dvh flex-col" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={t.title} />
      <ChildWorldBar reminder={reminder} summary={data.summary} />
      {/* The frame's Content: the words, the pets and the button, in the middle of the screen
          under the nav bar (on a phone, 56px from the top). */}
      <main className="flex flex-1 flex-col items-center justify-center gap-2 px-4 pb-3 phone-landscape:-mt-4 phone-landscape:px-12 tablet:gap-6 tablet:px-8 tablet:pb-8 desktop:px-12">
        <div className="flex flex-col items-center gap-1 text-center tablet:gap-2 tablet:p-7">
          <h1
            id={headingId}
            ref={heading}
            tabIndex={-1}
            className={`text-2xl font-bold text-ink focus:outline-none tablet:text-[40px] tablet:font-extrabold desktop:text-[56px] ${
              arabic
                ? "leading-9 tablet:leading-[60px] desktop:leading-[84px]"
                : "leading-8 tablet:leading-12 desktop:leading-16"
            }`}
          >
            {t.title}
          </h1>
          <p
            className={`text-[17px] font-medium text-ink-muted tablet:text-lg ${
              arabic ? "leading-7 tablet:leading-[30px]" : "leading-[26px] tablet:leading-7"
            }`}
          >
            {t.subtitle}
          </p>
        </div>

        <div
          role="radiogroup"
          aria-labelledby={headingId}
          // Four in a row, or two and two where four do not fit (a small phone): the page scrolls.
          className="flex flex-wrap justify-center gap-3 p-1 max-[691px]:max-w-[320px] tablet:flex-nowrap tablet:gap-4 tablet:p-7 desktop:gap-6"
        >
          {PETS.map((option) => {
            const selected = option === pet;
            return (
              <label
                key={option}
                className={`flex min-h-[184px] w-[140px] cursor-pointer flex-col items-center justify-end gap-1 rounded-[28px] border px-2 py-2.5 tablet:w-[210px] tablet:gap-2 tablet:px-4 tablet:py-5 desktop:w-[260px] ${
                  arabic
                    ? "tablet:min-h-[338px] desktop:min-h-[413px]"
                    : "tablet:min-h-[334px] desktop:min-h-[409px]"
                } ${CARD_FOCUS} ${selected ? CARD_SELECTED : CARD}`}
              >
                <input
                  type="radio"
                  name="pet"
                  value={option}
                  checked={selected}
                  onChange={() => setPet(option)}
                  className="sr-only"
                />
                <img
                  src={PET_ART[option]}
                  alt=""
                  width={option === "rabbit" ? 350 : 380}
                  height={option === "rabbit" ? 467 : 570}
                  className={`object-contain ${ART_SIZE[option]}`}
                />
                <span
                  className={`text-[17px] font-bold text-ink tablet:text-xl ${
                    arabic ? "leading-[26px] tablet:leading-8" : "leading-6 tablet:leading-7"
                  }`}
                >
                  {t.names[option]}
                </span>
                {selected ? (
                  <span
                    aria-hidden="true"
                    className="grid size-6 place-items-center rounded-full bg-primary text-on-primary tablet:size-8"
                  >
                    <CheckIcon className="size-[15px] tablet:size-5" />
                  </span>
                ) : (
                  // Keeps every name at the same height as the selected card's.
                  <span aria-hidden="true" className="h-6 w-px tablet:h-8" />
                )}
              </label>
            );
          })}
        </div>

        {/* Not in the design: the text is ours. */}
        {failed && (
          <p role="alert" className="text-center font-medium text-[#ffb4a2]">
            {t.saveFailed}
          </p>
        )}
        <Button
          variant="fun"
          disabled={!pet}
          loading={saving}
          onClick={() => void choose()}
          className="w-[280px] phone-landscape:min-h-12 tablet:w-[378px]"
        >
          {pet ? t.choose[pet] : t.pickOne}
        </Button>
      </main>
      <RotatePrompt />
    </div>
  );
}

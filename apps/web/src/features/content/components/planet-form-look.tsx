import type { Planet, PlanetForm, PlanetMissing } from "@/features/content/utils/add-planet";

// The Faith and Manners form of Add content (tibyan v2, "content admin" · Planet content): the
// details, the Faith or the Manners card and the challenges. The video card is apart
// (video-card.tsx); lesson-parts.tsx puts it between the card and the challenges, as in the design.

export const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";

export const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";

/** A card's title and its line under it; `small` for a panel inside a card. */
export function CardHeading({
  id,
  title,
  sub,
  small = false,
}: {
  id: string;
  title: string;
  sub?: string;
  small?: boolean;
}) {
  const Heading = small ? "h3" : "h2";
  return (
    <div className="flex flex-col gap-1">
      <Heading
        id={id}
        className={small ? "leading-6 font-bold text-ink" : "text-xl leading-7 font-bold text-ink"}
      >
        {title}
      </Heading>
      {sub && <p className={SUBTITLE}>{sub}</p>}
    </div>
  );
}

export type Props = {
  planet: Planet;
  form: PlanetForm;
  set: (patch: Partial<PlanetForm>) => void;
  shown: readonly string[];
};

export const missingKey = (key: "learns" | "situation" | "goodManner", lang: "en" | "ar") =>
  (lang === "en" ? key : `${key}Ar`) as PlanetMissing;

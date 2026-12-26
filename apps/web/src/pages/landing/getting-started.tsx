import birdUrl from "@/assets/landing/pets/bird.webp";
import catUrl from "@/assets/landing/pets/cat.webp";
import dogUrl from "@/assets/landing/pets/dog.webp";
import rabbitUrl from "@/assets/landing/pets/rabbit.webp";
import { formatNumber, formatTemplate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import {
  Glint,
  HeartIcon,
  KidsIcon,
  LockIcon,
  NoAdsIcon,
  ShieldIcon,
} from "@/features/landing/landing-art";
import { SectionHead } from "./section-head";

const PETS = [
  { id: "rabbit", image: rabbitUrl, width: 223 },
  { id: "cat", image: catUrl, width: 353 },
  { id: "dog", image: dogUrl, width: 419 },
  { id: "bird", image: birdUrl, width: 495 },
] as const;
/** The cat, as in the 6–8 home space. */
const FIRST_PET = "cat";
const MEALS = { a: 2, b: 3 };

/** Getting started in four steps, then the pet that every challenge feeds. */
export function GettingStarted() {
  const { dict, locale } = useI18n();
  const t = dict.landing.how;
  return (
    <section id="lp-how" className="lp-sec" aria-labelledby="lp-how-title">
      <div className="lp-wrap">
        <SectionHead id="lp-how-title" icon={<Glint />} eyebrow={t.eyebrow} title={t.title} />
        <ol className="lp-steps">
          {[t.s1, t.s2, t.s3, t.s4].map(({ title, text }, index) => (
            // By place, not by words: a language switch keeps the same cards, already shown.
            <li key={index} className="lp-card lp-reveal">
              <span className="lp-card-mark lp-step-num" aria-hidden="true">
                {formatNumber(locale, index + 1)}
              </span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <Pets />
      </div>
    </section>
  );
}

/** Night in both modes, as the child's screens are. Choosing a pet here is only for show. */
function Pets() {
  const { dict, locale } = useI18n();
  const t = dict.landing.pets;
  return (
    <div className="lp-pets lp-space-panel lp-reveal" data-theme="dark">
      <div>
        <span className="lp-eyebrow">
          <HeartIcon />
          {t.eyebrow}
        </span>
        <h2>{t.title}</h2>
        <p>{t.text}</p>
        <div
          className="lp-meals"
          role="img"
          aria-label={formatTemplate(locale, t.mealsAria, MEALS)}
        >
          <span className="lp-meals-label">
            {t.meals}
            <bdi dir="ltr">{formatTemplate(locale, t.mealsCount, MEALS)}</bdi>
          </span>
          <span className="lp-meals-bars">
            {Array.from({ length: MEALS.b }, (_, index) => (
              <i key={index} data-on={index < MEALS.a ? "" : undefined} />
            ))}
          </span>
        </div>
      </div>
      <fieldset className="lp-pet-pick">
        <legend className="sr-only">{t.choose}</legend>
        {PETS.map(({ id, image, width }) => (
          <label key={id} className="lp-pet">
            <input
              type="radio"
              name="lp-pet"
              value={id}
              defaultChecked={id === FIRST_PET}
              className="sr-only"
            />
            <span className="lp-pet-tile">
              <img src={image} width={width} height={520} alt="" loading="lazy" decoding="async" />
            </span>
            {t[id]}
          </label>
        ))}
      </fieldset>
    </div>
  );
}

/** Safe for children, clear for parents: what the family can count on. */
export function Safety() {
  const t = useI18n().dict.landing.safety;
  const cards = [
    { Icon: NoAdsIcon, ...t.s1 },
    { Icon: ShieldIcon, ...t.s2 },
    { Icon: KidsIcon, ...t.s3 },
    { Icon: LockIcon, ...t.s4 },
  ];
  return (
    <section id="lp-safety" className="lp-sec" aria-labelledby="lp-safety-title">
      <div className="lp-wrap">
        <SectionHead
          id="lp-safety-title"
          icon={<ShieldIcon />}
          eyebrow={t.eyebrow}
          title={t.title}
        />
        <ul className="lp-safe-grid">
          {cards.map(({ Icon, title, text }, index) => (
            <li key={index} className="lp-card lp-reveal">
              <span className="lp-card-mark lp-safe-icon">
                <Icon />
              </span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

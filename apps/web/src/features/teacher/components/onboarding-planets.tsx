import coralUrl from "@/assets/landing/planet-akhlaq.webp";
import pinkUrl from "@/assets/landing/planet-faith.webp";
import greenUrl from "@/assets/landing/planet-future.webp";
import yellowUrl from "@/assets/landing/planet-quran.webp";

// The planets of the teacher's setup (Teacher dashboard, 6 · Onboarding): the landing page's ringed
// planets (640 × 400), at 35%, placed as on step 1. The frames give each step its own; one set for
// all four (Mousa, 2026-12-17) keeps the background still while the steps change. Three on desktop,
// two half past the near edge and one past the far edge; two at the bottom corners on phones.
// Mirrored in Arabic, as the Arabic frames are. Decorative only, and still with reduced motion.
// Placed from the top of the page, as in the 1440 × 1024 frames.

type Planet = { src: string; className: string };

const DESKTOP = "hidden lg:block";
const PHONE = "lg:hidden";

const PLANETS: Planet[] = [
  { src: pinkUrl, className: `-start-[38px] top-[218px] w-[173px] ${DESKTOP}` },
  { src: yellowUrl, className: `-start-8 top-[595px] w-[147px] ${DESKTOP}` },
  { src: coralUrl, className: `-end-10 top-[623px] w-[198px] ${DESKTOP}` },
  { src: greenUrl, className: `-start-[26px] top-[748px] w-[61px] ${PHONE}` },
  { src: yellowUrl, className: `-end-2 top-[747px] w-14 ${PHONE}` },
];

/** The planets behind the page. */
export function OnboardingPlanets() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
      {PLANETS.map((planet) => (
        <img
          key={planet.className}
          src={planet.src}
          alt=""
          width={640}
          height={400}
          className={`absolute h-auto opacity-35 motion-safe:animate-[spin_160s_linear_infinite] rtl:-scale-x-100 ${planet.className}`}
        />
      ))}
    </div>
  );
}

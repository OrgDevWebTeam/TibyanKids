import coralUrl from "@/assets/landing/planet-akhlaq.webp";
import pinkUrl from "@/assets/landing/planet-faith.webp";
import greenUrl from "@/assets/landing/planet-future.webp";
import yellowUrl from "@/assets/landing/planet-quran.webp";

// The planets of the teacher's setup: one set for all four steps, so the background stays still.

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

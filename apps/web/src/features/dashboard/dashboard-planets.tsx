import lilacUrl from "@/assets/dashboard/planet-lilac.webp";
import saturnUrl from "@/assets/dashboard/planet-saturn.webp";
import violetUrl from "@/assets/dashboard/planet-violet.webp";

// The decor/planet layers of Figma "Parent Dashboard", section 1, at 14%: on desktop lilac
// (bottom, by the sidebar) and saturn (top, past the far edge), on phones violet (by the child
// selector, past the far edge). The phone frame's coral planet lies outside the frame, so it is
// not drawn. Each one turns slowly on itself, as the designer asked (27/11): it spins in place, it
// does not travel. Decorative only: hidden from assistive tech, never in the way of the pointer,
// and still with reduced motion. The frame clips what falls past its edges.
const PLANET =
  "absolute opacity-14 motion-safe:animate-[spin_var(--spin)_linear_infinite_var(--turn,normal)]";

export function DashboardPlanets() {
  return (
    // Over the page but under the sticky top bar (z-30).
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
      <img
        src={saturnUrl}
        alt=""
        width={260}
        height={260}
        className={`${PLANET} -end-27 top-51 hidden size-65 [--spin:90s] [--turn:reverse] lg:block`}
      />
      <img
        src={lilacUrl}
        alt=""
        width={360}
        height={360}
        className={`${PLANET} start-38 -bottom-21 hidden size-90 [--spin:70s] lg:block`}
      />
      <img
        src={violetUrl}
        alt=""
        width={150}
        height={150}
        className={`${PLANET} -end-12.5 top-10.5 size-37.5 [--spin:60s] lg:hidden`}
      />
    </div>
  );
}

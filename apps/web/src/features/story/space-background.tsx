import { NightSky } from "@/components/night-sky";

/**
 * The night sky behind every Child World screen. Ola (08/12): the frames carry a space picture
 * (CW/Space background), but the Child World uses the landing page's sky, its stars and shooting
 * stars on the dark background. Decorative only.
 */
export function SpaceBackground() {
  return (
    <div className="cw-space" aria-hidden="true">
      <NightSky className="cw-sky" />
    </div>
  );
}

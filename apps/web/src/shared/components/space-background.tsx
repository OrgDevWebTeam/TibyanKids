import { NightSky } from "./night-sky";

/** The night sky behind the child's pages. */
export function SpaceBackground() {
  return (
    <div className="cw-space" aria-hidden="true">
      <NightSky className="cw-sky" />
    </div>
  );
}

import { useEffect, useState } from "react";

/** A notice one page leaves for the next, such as "PayPal account added". */
export type Flash = { title: string; body?: string };

// Not in the pages' state: the dashboard takes a page away while the next one loads.
let left: Flash | undefined;

/** Leaves a message for the next page. */
export const leaveFlash = (flash: Flash) => {
  left = flash;
};

/** What the page before left to say. Shown once: it is gone when the parent leaves the page. */
export function useFlash() {
  const state = useState(left);
  useEffect(() => {
    left = undefined;
  }, []);
  return state;
}

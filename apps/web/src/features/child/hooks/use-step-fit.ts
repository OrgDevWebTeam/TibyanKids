import { useCallback } from "react";

/** The smallest a step is drawn, in percent. Under it the words are too small to read: 13px on phones. */
const SMALLEST = { phone: 72, larger: 60 };
const LARGER_SCREEN = "(min-width: 768px) and (min-height: 501px)";

/** Draws the step at the largest size (--mp-fit) that shows all of it in the window. */
function fit(step: HTMLElement, cockpit: HTMLElement | null) {
  cockpit?.style.removeProperty("--mp-grow");
  const smallest = matchMedia(LARGER_SCREEN).matches ? SMALLEST.larger : SMALLEST.phone;
  for (let size = 100; size >= smallest; size -= 4) {
    step.style.setProperty("--mp-fit", String(size / 100));
    if (step.scrollHeight <= step.clientHeight) return;
  }
  // Still too long: the window grows with it, so the page scrolls and never the window
  cockpit?.style.setProperty("--mp-grow", `${step.scrollHeight - step.clientHeight}px`);
}

/** A ref for the planet's step: its window never scrolls, however long the question or low the screen. */
export function useStepFit() {
  return useCallback((step: HTMLElement | null) => {
    if (!step) return;
    const cockpit = step.closest<HTMLElement>(".mp-cockpit");
    const refit = () => fit(step, cockpit);
    refit();
    // The window's size, the step's own words (a filled gap, an error) and the font can change it
    const size = new ResizeObserver(refit);
    size.observe(step);
    const words = new MutationObserver(refit);
    words.observe(step, { childList: true, characterData: true, subtree: true });
    document.fonts.addEventListener("loadingdone", refit);
    return () => {
      size.disconnect();
      words.disconnect();
      document.fonts.removeEventListener("loadingdone", refit);
      cockpit?.style.removeProperty("--mp-grow");
    };
  }, []);
}

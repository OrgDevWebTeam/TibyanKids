import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react";
import { Rocket } from "@/features/landing/components/landing-art";
import { type Text, prefersReducedMotion, SECTIONS, type SectionId } from "./landing-header";

/**
 * How far down the page the visitor is (0 to 1), as --lp-progress on the page, for the progress
 * bar and the rail; the direction of the last scroll; and the section in the middle of the screen.
 * Written straight to the style, so scrolling never re-renders the page.
 */
export function useScrollState(root: RefObject<HTMLElement | null>) {
  const [current, setCurrent] = useState<SectionId>();
  const [goingUp, setGoingUp] = useState(false);
  const [scrolling, setScrolling] = useState(false);

  useEffect(() => {
    let frame = 0;
    let lastY = window.scrollY;
    let rest = 0;
    const onFrame = () => {
      frame = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / max));
      root.current?.style.setProperty("--lp-progress", progress.toFixed(4));
      if (Math.abs(window.scrollY - lastY) > 2) {
        setGoingUp(window.scrollY < lastY);
        lastY = window.scrollY;
      }
      setScrolling(true);
      window.clearTimeout(rest);
      rest = window.setTimeout(() => setScrolling(false), 180);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(onFrame);
    };
    onFrame();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(rest);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [root]);

  // The section crossing the middle of the screen is the current one.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setCurrent(entry.target.id as SectionId);
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const id of SECTIONS) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  return { current, goingUp, scrolling };
}

/**
 * The section links (menu, rail, skip link and buttons) scroll to their section (smoothly, as in
 * the design) and move the keyboard there, without the browser's own jump: that one writes
 * "#section" into the address and makes a history entry, which the router then scrolled back to the
 * top. So the address stays the page's own. A "#section" typed into the address is dropped too.
 */
export function useSectionLinks() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (event.defaultPrevented || event.button !== 0 || modified) return;
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      const section = link && document.getElementById(link.hash.slice(1));
      if (!section) return;
      event.preventDefault();
      section.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
      // Focusable only while it holds the focus, so a click inside it later does not select it.
      if (!section.hasAttribute("tabindex")) {
        section.setAttribute("tabindex", "-1");
        section.addEventListener("blur", () => section.removeAttribute("tabindex"), { once: true });
      }
      section.focus({ preventScroll: true });
    };
    const onHashChange = () => {
      if (!window.location.hash) return;
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, "", pathname + search);
    };
    document.addEventListener("click", onClick);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);
}

/**
 * The journey rail (from 1240px wide): a glass line with a dot per section and a rocket that
 * travels down the page with the visitor. Each dot sits where its section reaches the top.
 */
export function Rail({
  t,
  current,
  goingUp,
  scrolling,
}: {
  t: Text;
  current?: SectionId;
  goingUp: boolean;
  scrolling: boolean;
}) {
  const rail = useRef<HTMLElement>(null);
  const [positions, setPositions] = useState<number[]>([]);
  const [passed, setPassed] = useState(0);
  const labels: Record<SectionId, string> = {
    "lp-hero": t.rail.hero,
    "lp-worlds": t.nav.worlds,
    "lp-ages": t.nav.ages,
    "lp-parents": t.nav.parents,
    "lp-how": t.rail.how,
    "lp-safety": t.rail.safety,
    "lp-plans": t.nav.plans,
    "lp-faq": t.nav.faq,
  };

  useEffect(() => {
    const layout = () => {
      const element = rail.current;
      if (!element || window.innerWidth < 1240) return;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const header = document.querySelector<HTMLElement>(".lp-header")?.offsetHeight ?? 0;
      const height = element.clientHeight;
      const pixels = SECTIONS.map((id) => {
        const section = document.getElementById(id);
        const top = section ? section.getBoundingClientRect().top + window.scrollY - header : 0;
        return Math.min(1, Math.max(0, top / max)) * height;
      });
      // Keep the dots at least one touch target apart.
      if (height >= (pixels.length - 1) * 44) {
        for (let i = 1; i < pixels.length; i++)
          pixels[i] = Math.max(pixels[i]!, pixels[i - 1]! + 44);
        pixels[pixels.length - 1] = Math.min(height, pixels[pixels.length - 1]!);
        for (let i = pixels.length - 2; i >= 0; i--)
          pixels[i] = Math.min(pixels[i]!, pixels[i + 1]! - 44);
      }
      setPositions(pixels.map((pixel) => pixel / height));
    };
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  // The dots the rocket has reached count as seen. Re-renders only when that count changes.
  useEffect(() => {
    let frame = 0;
    const onFrame = () => {
      frame = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / max));
      setPassed(positions.filter((position) => progress + 0.002 >= position).length);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(onFrame);
    };
    onFrame();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [positions]);

  const classes = ["lp-rail", goingUp ? "lp-up" : "", scrolling ? "lp-is-scrolling" : ""];

  return (
    <nav ref={rail} className={classes.join(" ")} aria-label={t.rail.label}>
      <div className="lp-rail-line" aria-hidden="true">
        <span />
      </div>
      <div className="lp-rail-track" aria-hidden="true">
        <span className="lp-rail-trail" />
        <span className="lp-rail-vehicle">
          <Rocket />
        </span>
      </div>
      <ol>
        {SECTIONS.map((id, index) => (
          <li
            key={id}
            className={index < passed ? "lp-is-passed" : undefined}
            style={{ "--pos": positions[index] ?? 0 } as CSSProperties}
          >
            <a href={`#${id}`} aria-current={current === id ? "true" : "false"}>
              <span className="lp-rail-tip">{labels[id]}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** How far down the opening the moon has gone: a little over half of its height. */
export const MOON_GONE = 0.6;

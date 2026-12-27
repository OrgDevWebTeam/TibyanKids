import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";

// The planets' slider, as in the designer's file (27/12). Once the row is on screen it moves on by
// itself every 5 seconds and starts again after the last card. It waits while the visitor points at
// it, holds it, or is inside it with the keyboard; while it is off screen or the tab is hidden; and
// it never moves by itself with reduced motion.
const AUTO_MS = 5000;
const SLIDE_MS = 700;
const WRAP_MS = 900;
const SEEN = 0.35;

/** Whether the visitor asked for less movement. */
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How far a card is from the middle of the row. */
function offset(track: HTMLElement, index: number): number {
  const card = track.children[index];
  if (!card) return 0;
  const row = track.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  return box.left + box.width / 2 - (row.left + row.width / 2);
}

/** The slide closest to the start. */
const nearest = (track: HTMLElement) => {
  const gaps = Array.from(track.children, (_, index) => Math.abs(offset(track, index)));
  return gaps.indexOf(Math.min(...gaps));
};

/** Slow at both ends. */
const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/** `locale`: the row turns around with the language, so its card goes back to the middle. */
export function useSlider(total: number, locale: string) {
  const region = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  // The card the visitor asked for, for screen readers: a move by itself says nothing
  const [asked, setAsked] = useState<number>();
  const now = useRef(0);
  // The card a move is on its way to: the ones it passes are not the active one
  const target = useRef<number>(undefined);
  const wait = useRef(() => {});

  const choose = useCallback((index: number) => {
    now.current = index;
    setActive(index);
  }, []);

  const move = useCallback(
    (index: number, smooth: boolean) => {
      const row = track.current;
      if (!row) return;
      target.current = smooth ? index : undefined;
      row.scrollBy({ left: offset(row, index), behavior: smooth ? "smooth" : "auto" });
      choose(index);
    },
    [choose],
  );

  /** A move the visitor asked for. Past the last card is the first one. */
  const goTo = (index: number) => {
    const next = (index + total) % total;
    wait.current();
    move(next, !reducedMotion());
    setAsked(next);
  };

  useEffect(() => move(now.current, false), [move, locale]);

  // The active card is the one nearest the middle of the row
  useEffect(() => {
    const row = track.current;
    if (!row) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const index = nearest(row);
        if (target.current === undefined) {
          if (index !== now.current) choose(index);
        } else if (index === target.current) target.current = undefined;
      });
    };
    // Only the visitor's own scroll gives up the target. "scrollend" would not do: a move that was
    // cut short sends one too, while the next is already on its way.
    const release = () => {
      target.current = undefined;
    };
    const events = ["pointerdown", "wheel", "touchstart"];
    row.addEventListener("scroll", onScroll, { passive: true });
    for (const name of events) row.addEventListener(name, release, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      row.removeEventListener("scroll", onScroll);
      for (const name of events) row.removeEventListener(name, release);
    };
  }, [choose]);

  // Moving on by itself
  useEffect(() => {
    const row = track.current;
    const box = region.current;
    if (!row || !box) return;
    let seen = false;
    let hovered = false;
    let focused = false;
    let held = false;
    let timer = 0;
    let animation = 0;

    const stopMoving = () => {
      cancelAnimationFrame(animation);
      row.removeAttribute("data-auto");
    };
    const canMove = () =>
      seen && !hovered && !focused && !held && !document.hidden && !reducedMotion();

    // A move with a set duration (the browser's smooth scroll has none)
    const glide = (index: number, ms: number) => {
      stopMoving();
      const from = row.scrollLeft;
      const by = offset(row, index);
      choose(index);
      if (Math.abs(by) < 1) return;
      target.current = index;
      row.setAttribute("data-auto", "");
      const start = performance.now();
      const step = (time: number) => {
        const p = Math.min(1, (time - start) / ms);
        row.scrollLeft = from + by * ease(p);
        if (p < 1) animation = requestAnimationFrame(step);
        else {
          stopMoving();
          target.current = undefined;
        }
      };
      animation = requestAnimationFrame(step);
    };

    const schedule = () => {
      window.clearTimeout(timer);
      if (!canMove()) return;
      timer = window.setTimeout(() => {
        if (!canMove()) return;
        const next = (now.current + 1) % total;
        glide(next, next === 0 ? WRAP_MS : SLIDE_MS);
        schedule();
      }, AUTO_MS);
    };
    // A move by hand takes over from one that is under way
    wait.current = () => {
      stopMoving();
      schedule();
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        seen = !!entry && entry.isIntersecting && entry.intersectionRatio >= SEEN;
        schedule();
      },
      { threshold: [0, SEEN] },
    );
    observer.observe(box);

    const onHover = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      hovered = event.type === "pointerenter";
      schedule();
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!(event.target as Element).matches(":focus-visible")) return;
      focused = true;
      schedule();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (box.contains(event.relatedTarget as Node | null)) return;
      focused = false;
      schedule();
    };
    const onDown = () => {
      held = true;
      stopMoving();
      schedule();
    };
    const onUp = () => {
      if (!held) return;
      held = false;
      schedule();
    };
    box.addEventListener("pointerenter", onHover);
    box.addEventListener("pointerleave", onHover);
    box.addEventListener("focusin", onFocusIn);
    box.addEventListener("focusout", onFocusOut);
    box.addEventListener("pointerdown", onDown, { passive: true });
    row.addEventListener("touchend", onUp, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      stopMoving();
      observer.disconnect();
      box.removeEventListener("pointerenter", onHover);
      box.removeEventListener("pointerleave", onHover);
      box.removeEventListener("focusin", onFocusIn);
      box.removeEventListener("focusout", onFocusOut);
      box.removeEventListener("pointerdown", onDown);
      row.removeEventListener("touchend", onUp);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [choose, total]);

  // Drag with a mouse (touch and trackpads scroll by themselves), or press a card to go to it
  useEffect(() => {
    const row = track.current;
    if (!row) return;
    let drag: { x: number; left: number; moved: boolean } | undefined;
    let dragged = false;
    const onDown = (event: PointerEvent) => {
      dragged = false;
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      drag = { x: event.clientX, left: row.scrollLeft, moved: false };
    };
    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      const by = event.clientX - drag.x;
      if (!drag.moved && Math.abs(by) > 5) {
        drag.moved = true;
        row.setPointerCapture(event.pointerId);
        row.setAttribute("data-dragging", "");
      }
      if (drag.moved) row.scrollLeft = drag.left - by;
    };
    const onUp = () => {
      dragged = drag?.moved ?? false;
      drag = undefined;
      if (!dragged) return;
      row.removeAttribute("data-dragging");
      move(now.current, !reducedMotion());
    };
    const onClick = (event: MouseEvent) => {
      if (dragged) return;
      const index = Array.from(row.children).findIndex((card) =>
        card.contains(event.target as Node),
      );
      if (index < 0 || index === now.current) return;
      move(index, !reducedMotion());
      setAsked(index);
    };
    row.addEventListener("pointerdown", onDown);
    row.addEventListener("click", onClick);
    row.addEventListener("pointercancel", onUp);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      row.removeEventListener("pointerdown", onDown);
      row.removeEventListener("click", onClick);
      row.removeEventListener("pointercancel", onUp);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [move]);

  /** The arrow keys move in the reading direction; Home and End go to the ends. */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    let next: number;
    if (event.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = active + 1;
    else if (event.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = active - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = total - 1;
    else return;
    event.preventDefault();
    goTo(next);
  };

  return { region, track, active, asked, goTo, onKeyDown };
}

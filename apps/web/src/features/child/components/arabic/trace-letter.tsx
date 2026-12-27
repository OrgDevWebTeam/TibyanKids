import { type PointerEvent, useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  BRUSH,
  type LetterShape,
  PANEL,
  type Point,
  isTraced,
  leftAfter,
  measureLetter,
} from "@/features/child/utils/tracing";

/** The letter's weight: the design's ExtraBold. */
const WEIGHT = 800;

type TraceLetterProps = {
  letter: string;
  /** The whole letter is traced: it stays yellow. */
  done: boolean;
  onTraced: () => void;
  /** The pet is speaking or the letter's sound plays: tracing waits. */
  locked?: boolean;
};

/** A stroke as an SVG path. A tap is a dot: a line of no length, drawn by its round cap. */
function strokePath(points: readonly Point[]): string {
  const line = points.map(
    ({ x, y }, index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`,
  );
  return line.join("") + (points.length === 1 ? "h0.01" : "");
}

/**
 * "Letter tracing": the letter's dashed outline fills in yellow under the child's finger, which can
 * lift and go on (a dot is a stroke of its own). Without a pointer, the button in the panel (it
 * shows when it has the focus) does the step.
 */
export function TraceLetter({ letter, done, onTraced, locked = false }: TraceLetterProps) {
  const { dict } = useI18n();
  const t = dict.arabicPlanet;
  const maskId = `ap-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const panel = useRef<SVGSVGElement>(null);
  const [shape, setShape] = useState<LetterShape>();
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const left = useRef<Point[]>([]);
  const last = useRef<Point | null>(null);

  useEffect(() => {
    let open = true;
    const family = panel.current ? getComputedStyle(panel.current).fontFamily : "sans-serif";
    const measure = () => {
      if (!open) return;
      const measured = measureLetter(letter, family, WEIGHT);
      left.current = measured?.points ?? [];
      setShape(measured);
    };
    // The outline and the sampled shape must come from the same font. Should it not load, both use
    // the fallback.
    document.fonts.load(`${WEIGHT} 100px ${family}`, letter).then(measure, measure);
    return () => {
      open = false;
    };
  }, [letter]);

  const at = (event: PointerEvent): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * PANEL.width,
      y: ((event.clientY - box.top) / box.height) * PANEL.height,
    };
  };

  const trace = (from: Point, to: Point) => {
    if (!shape) return;
    left.current = leftAfter(left.current, from, to);
    if (isTraced(shape.points.length, left.current.length)) {
      last.current = null;
      onTraced();
    }
  };

  const lift = () => {
    last.current = null;
  };

  const finger = strokes.at(-1)?.at(-1) ?? shape?.start;
  const glyph = shape && {
    x: shape.x,
    y: shape.y,
    fontSize: shape.fontSize,
    fontWeight: WEIGHT,
    direction: "ltr" as const,
  };

  return (
    <div className="ap-trace">
      <svg
        ref={panel}
        role="img"
        aria-label={t.tracePanel.replace("{letter}", letter)}
        viewBox={`0 0 ${PANEL.width} ${PANEL.height}`}
        className="ap-trace-panel"
        onPointerDown={(event) => {
          if (done || locked || !shape || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const point = at(event);
          last.current = point;
          setStrokes((now) => [...now, [point]]);
          trace(point, point);
        }}
        onPointerMove={(event) => {
          const from = last.current;
          if (done || locked || !from || !event.isPrimary) return;
          const point = at(event);
          last.current = point;
          setStrokes((now) => [...now.slice(0, -1), [...(now.at(-1) ?? []), point]]);
          trace(from, point);
        }}
        onPointerUp={lift}
        onPointerCancel={lift}
      >
        {glyph && (
          <>
            {/* The whole panel: by default a mask ends near the strokes' middle line. */}
            <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} {...PANEL}>
              <text {...glyph} fill="#fff">
                {letter}
              </text>
            </mask>
            <text {...glyph} className="ap-trace-outline">
              {letter}
            </text>
            <g mask={`url(#${maskId})`}>
              {done ? (
                <rect {...PANEL} fill="#ffc53d" />
              ) : (
                strokes.map((points, index) => (
                  <path
                    key={index}
                    d={strokePath(points)}
                    className="ap-trace-line"
                    strokeWidth={BRUSH * 2}
                  />
                ))
              )}
            </g>
          </>
        )}
        {finger && !done && (
          <g
            transform={`translate(${finger.x} ${finger.y})`}
            className={strokes.length === 0 ? "ap-finger is-waiting" : "ap-finger"}
          >
            <circle r={26} className="ap-finger-glow" />
            <circle r={18} className="ap-finger-dot" />
          </g>
        )}
      </svg>
      <button type="button" className="ap-trace-keys" disabled={done || locked} onClick={onTraced}>
        {t.traced}
      </button>
    </div>
  );
}

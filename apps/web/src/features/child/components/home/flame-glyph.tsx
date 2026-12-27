import { useId } from "react";

const BODY =
  "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z";
const CORE =
  "M12.1 13.8c1.5 1.2 3.1 2.4 3.1 4.2a3.2 3.03 0 0 1-6.4 0c0-.7.2-1.3.6-1.8.3.4.8.6 1.3.5.9-.2 1.3-1.4 1.4-2.9z";

/** The body's gradient, top to bottom, and the core: "My streak", and the brighter "Gold flame". */
const COLORS = {
  streak: { body: ["#ffe08a", "#ffc53d", "#ff9f1c"], core: "#fff4cc" },
  gold: { body: ["#fffaef", "#ffdd99", "#ffc53d"], core: "#fffaef" },
} as const;

/** CW/Glyph/flame filled: the streak's flame, sized by `className`. Decorative. */
export function FlameGlyph({
  className,
  color = "streak",
}: {
  className: string;
  color?: keyof typeof COLORS;
}) {
  const gradient = useId();
  const { body, core } = COLORS[color];
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          {body.map((stop, index) => (
            <stop key={stop} offset={index / 2} stopColor={stop} />
          ))}
        </linearGradient>
      </defs>
      <path fill={`url(#${gradient})`} d={BODY} />
      <path fill={core} d={CORE} />
    </svg>
  );
}

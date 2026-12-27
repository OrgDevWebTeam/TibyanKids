import { CheckIcon } from "@/features/landing/landing-art";

/** Short points, each with a tick. */
export function Ticks({ lines }: { lines: string[] }) {
  return (
    <ul className="lp-ticks">
      {lines.map((line, index) => (
        <li key={index}>
          <CheckIcon />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
}

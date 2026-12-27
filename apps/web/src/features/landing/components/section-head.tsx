import { type ReactNode } from "react";

/** The top of a section: a small label with its icon, the title, and a line under it. */
export function SectionHead({
  id,
  icon,
  eyebrow,
  title,
  sub,
}: {
  id: string;
  icon: ReactNode;
  eyebrow: string;
  title: string;
  sub?: string;
}) {
  return (
    <div className="lp-head lp-reveal">
      <span className="lp-eyebrow">
        {icon}
        {eyebrow}
      </span>
      <h2 id={id}>{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}

import { type ReactNode, useEffect, useRef } from "react";
import { CircleAlertIcon, CircleCheckIcon } from "@/shared/components/dashboard-icons";
import { CARD_CLASS, type Row } from "./parts";

// The card that takes the checkout's place while it goes to PayPal or pays, and that says how it
// ended (Figma "Parent Dashboard", section 12B): a round icon, the title, one line, the lilac box
// with the values in their own column, and the buttons.

const LOOKS = {
  busy: {
    circle: "bg-secondary text-primary",
    icon: (
      <span className="size-10 animate-spin rounded-full border-4 border-current border-e-transparent motion-reduce:[animation-duration:3s]" />
    ),
  },
  done: { circle: "bg-success-tint text-success", icon: <CircleCheckIcon className="size-11" /> },
  failed: { circle: "bg-danger-tint text-danger", icon: <CircleAlertIcon className="size-11" /> },
};

type Props = {
  look: keyof typeof LOOKS;
  title: string;
  body: string;
  rows: Row[];
  /** The buttons. */
  children?: ReactNode;
};

/** One message in the place of the checkout. */
export function CheckoutCard({ look, title, body, rows, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that led here is gone: the keyboard and screen readers go on from the title
  useEffect(() => heading.current?.focus(), [title]);
  const { circle, icon } = LOOKS[look];
  return (
    <section
      className={`${CARD_CLASS} mx-auto w-full max-w-2xl items-center px-4 sm:px-8 sm:py-10`}
    >
      <span
        aria-hidden="true"
        className={`grid size-[88px] place-items-center rounded-full ${circle}`}
      >
        {icon}
      </span>
      <div className="flex flex-col items-center gap-1 text-center">
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-2xl leading-8 font-bold text-ink focus:outline-none rtl:leading-9"
        >
          {title}
        </h2>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{body}</p>
      </div>
      <dl className="flex w-full max-w-[560px] flex-col gap-3 rounded-2xl bg-background p-4">
        {rows.map(
          (row) =>
            row && (
              <div
                key={row.label}
                className="flex flex-col gap-x-4 text-sm leading-[22px] sm:flex-row rtl:leading-6"
              >
                <dt className="font-medium text-ink-muted sm:w-40 sm:shrink-0">{row.label}</dt>
                <dd className="min-w-0 font-bold break-words text-ink">{row.value}</dd>
              </div>
            ),
        )}
      </dl>
      {children && (
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center">
          {children}
        </div>
      )}
    </section>
  );
}

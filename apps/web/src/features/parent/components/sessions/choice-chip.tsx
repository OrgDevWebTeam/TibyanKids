import { CheckSmallIcon } from "@/shared/components/session-icons";

/** A choice as a pill (Chip): 56px, radius/full; chosen, secondary with a 2px border and a check. */
export function ChoiceChip({
  type = "radio",
  name,
  label,
  checked,
  disabled = false,
  tick = true,
  onChange,
}: {
  /** One of them, or several. */
  type?: "radio" | "checkbox";
  name: string;
  label: string;
  checked: boolean;
  /** Not a choice now, such as a time the teacher is busy: shown muted. */
  disabled?: boolean;
  /** The check before a chosen label; the booking pop-up's chips have none. */
  tick?: boolean;
  onChange: () => void;
}) {
  return (
    <label className="relative inline-flex">
      <input
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        className={[
          "inline-flex min-h-14 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 leading-6 font-bold",
          "peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
          disabled
            ? "cursor-not-allowed border border-dashed border-line bg-surface-muted text-ink-muted"
            : checked
              ? "border-2 border-primary bg-secondary px-[15px] text-on-secondary"
              : "border border-control bg-surface text-ink hover:border-control-hover",
        ].join(" ")}
      >
        {checked && tick && <CheckSmallIcon className="size-4 shrink-0 text-primary" />}
        <bdi>{label}</bdi>
      </span>
    </label>
  );
}

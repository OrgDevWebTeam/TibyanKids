import { useId } from "react";
import { type ChildGender, GENDERS } from "@/features/parent/utils/child-profile";

// Gender (Figma "Parent Dashboard": Add Child, and Child Profile while editing): two chips picked
// like radio buttons, in the design's chip states (Default; Selected: secondary fill and a 2px
// primary border). Optional: the API stores it (male or female).

type GenderFieldProps = {
  label: string;
  names: Record<ChildGender, string>;
  value: ChildGender | "";
  onChange: (gender: ChildGender) => void;
};

/** Boy or girl. */
export function GenderField({ label, names, value, onChange }: GenderFieldProps) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 leading-6 font-bold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {GENDERS.map((gender) => (
          <label
            key={gender}
            className={[
              "inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 font-medium",
              "border-[var(--tibyan-border)] bg-surface text-ink hover:bg-surface-muted",
              "has-checked:border-2 has-checked:border-primary has-checked:bg-secondary has-checked:text-on-secondary",
              "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
            ].join(" ")}
          >
            <input
              type="radio"
              name={name}
              value={gender}
              checked={value === gender}
              onChange={() => onChange(gender)}
              className="sr-only"
            />
            {names[gender]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

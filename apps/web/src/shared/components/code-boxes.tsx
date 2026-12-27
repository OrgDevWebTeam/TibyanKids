import { type KeyboardEvent, type RefObject } from "react";
import { codeDigits } from "@/shared/utils/auth-rules";

type CodeBoxesProps = {
  /** One string per box, "" while empty. Its length is the code's length. */
  digits: string[];
  onDigits: (update: (current: string[]) => string[]) => void;
  /** Called when the visitor types, pastes or clears a digit (to drop a "wrong code" message). */
  onEdit?: () => void;
  /** The boxes, so the form can move the keyboard to one (the first, after a wrong code). */
  boxes: RefObject<(HTMLInputElement | null)[]>;
  /** The group's accessible name, and one name per box ("digit 1 of 4"). */
  groupLabel: string;
  boxLabels: readonly string[];
  /** The message under the boxes. */
  describedBy: string;
  invalid?: boolean;
};

/**
 * The emailed code's boxes (G04 and the forgotten password): always left to right; typing moves
 * on, Backspace moves back, a pasted or autofilled code fills them all, and Arabic-Indic digits
 * count.
 */
export function CodeBoxes({
  digits,
  onDigits,
  onEdit,
  boxes,
  groupLabel,
  boxLabels,
  describedBy,
  invalid,
}: CodeBoxesProps) {
  const length = digits.length;

  function fillCode(start: number, text: string) {
    const typed = codeDigits(text).slice(0, length - start);
    if (!typed) return;
    onDigits((current) => {
      const next = [...current];
      [...typed].forEach((digit, offset) => {
        next[start + offset] = digit;
      });
      return next;
    });
    onEdit?.();
    boxes.current[Math.min(start + typed.length, length - 1)]?.focus();
  }

  function clearBox(index: number) {
    onDigits((current) => current.map((digit, at) => (at === index ? "" : digit)));
    onEdit?.();
  }

  function type(index: number, value: string) {
    const typed = codeDigits(value);
    if (!typed) return clearBox(index);
    // A digit typed next to the one already there replaces it.
    const old = digits[index];
    fillCode(
      index,
      typed.length === 2 && old && typed.includes(old) ? typed.replace(old, "") : typed,
    );
  }

  function move(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      event.preventDefault();
      clearBox(index - 1);
      boxes.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      boxes.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < length - 1) {
      event.preventDefault();
      boxes.current[index + 1]?.focus();
    }
  }

  return (
    <div
      className="auth-code-boxes"
      role="group"
      aria-label={groupLabel}
      aria-describedby={describedBy}
      data-length={length}
      dir="ltr"
    >
      {digits.map((digit, index) => (
        <input
          // The boxes never change places, so their place is their key.
          key={index}
          ref={(element) => {
            boxes.current[index] = element;
          }}
          className="auth-code-digit"
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          value={digit}
          aria-label={boxLabels[index]}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onFocus={(event) => event.target.select()}
          onChange={(event) => type(index, event.target.value)}
          onKeyDown={(event) => move(index, event)}
          onPaste={(event) => {
            event.preventDefault();
            fillCode(index, event.clipboardData.getData("text"));
          }}
        />
      ))}
    </div>
  );
}

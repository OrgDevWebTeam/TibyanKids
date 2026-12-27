import type { RefObject, ReactNode } from "react";
import type { PinKey } from "@tibyan/ui";
import { CHILD_PIN_LENGTH } from "@/shared/utils/child-form";
import { RotateCcwIcon } from "@/shared/components/dashboard-icons";
import { formatTemplate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { PinCheck } from "@/shared/api/children-api";

const ROWS: PinKey[][] = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
];

type PinWelcomeProps = {
  picture: string | undefined;
  name: string;
  heading: RefObject<HTMLHeadingElement | null>;
  success: boolean;
  message: string;
  status: Status;
  digits: string;
};

/** The child's picture and greeting. */
export function PinWelcome({
  picture,
  name,
  heading,
  success,
  message,
  status,
  digits,
}: PinWelcomeProps) {
  const { dict, locale } = useI18n();
  const t = dict.profiles;
  return (
    <div className="flex flex-col items-center gap-2 tablet:gap-3">
      <span
        aria-hidden="true"
        className={`grid size-16 place-items-center overflow-hidden rounded-full text-2xl font-extrabold tablet:size-28 tablet:text-[42px] desktop:size-32 desktop:text-5xl ${
          picture ? "" : "bg-[#2a1f5c]"
        }`}
      >
        {picture ? (
          <img src={picture} alt="" className="size-full object-cover" />
        ) : (
          name.trim().charAt(0)
        )}
      </span>
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-center text-2xl leading-8 font-bold focus:outline-none tablet:text-[40px] tablet:leading-[48px] tablet:font-extrabold"
      >
        {/* The name is the parent's text: bdi keeps its direction. */}
        {(success ? t.welcomeBack : t.hello)
          .split("{name}")
          .map((part, index) => (index === 0 ? part : [<bdi key={index}>{name}</bdi>, part]))}
      </h1>
      {success && (
        <p className="text-lg leading-7 font-medium text-[var(--cw-pin-muted)]">{t.blastingOff}</p>
      )}
      {/* Read out when it changes: the error, or how many digits are in. */}
      <div role="status" className={success ? "sr-only" : "flex min-h-10 items-center"}>
        {message ? (
          <span className="inline-flex items-center gap-2 rounded-full bg-[var(--cw-pin-error-tint)] px-4 py-2 leading-6 font-bold text-[var(--cw-pin-error-text)]">
            <RotateCcwIcon className="size-5 shrink-0" />
            {message}
          </span>
        ) : (
          <span className="sr-only">
            {status === "checking"
              ? t.checking
              : formatTemplate(locale, t.pinProgress, {
                  entered: digits.length,
                  total: CHILD_PIN_LENGTH,
                })}
          </span>
        )}
      </div>
    </div>
  );
}

type PinPadProps = {
  blocked: boolean;
  press: (key: PinKey) => void;
  digits: string;
  status: Status;
};

/** The number buttons. */
export function PinPad({ blocked, press, digits, status }: PinPadProps) {
  const { dict } = useI18n();
  const t = dict.profiles;
  return (
    <div
      role="group"
      aria-label={t.enterPin}
      dir="ltr"
      className="grid grid-cols-3 gap-x-4 gap-y-3 tablet:gap-4 desktop:gap-5"
    >
      {ROWS.flat().map((key) => (
        <PadKey key={key} label={key} disabled={blocked} onPress={() => press(key)} />
      ))}
      <span />
      <PadKey label="0" disabled={blocked} onPress={() => press("0")} />
      <PadKey
        label={t.pinBack}
        disabled={blocked || digits.length === 0 || status !== "typing"}
        onPress={() => press("back")}
      >
        <svg viewBox="0 0 24 24" className="size-7" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </PadKey>
    </div>
  );
}

type PadKeyProps = {
  label: string;
  disabled: boolean;
  onPress: () => void;
  children?: ReactNode;
};

/** One key of the number pad. */
function PadKey({ label, disabled, onPress, children }: PadKeyProps) {
  return (
    <button
      type="button"
      aria-label={children ? label : undefined}
      disabled={disabled}
      onClick={onPress}
      className="cw-pin-key cw-pin-glass grid place-items-center focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {children ?? label}
    </button>
  );
}

export type Status = "typing" | "checking" | "success" | Exclude<PinCheck, "accepted">;

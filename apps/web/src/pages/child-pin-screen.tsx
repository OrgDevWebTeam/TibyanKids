import { type PinKey, pressPinKey } from "@tibyan/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import greenUrl from "@/assets/dashboard/planet-green.webp";
import roseUrl from "@/assets/dashboard/planet-rose.webp";
import saturnUrl from "@/assets/dashboard/planet-saturn.webp";
import violetUrl from "@/assets/dashboard/planet-violet.webp";
import { LOGOS } from "@/components/brand-logos";
import { LanguageSwitcher } from "@/components/language-switcher";
import { CHILD_PIN_LENGTH } from "@/features/children/child-form";
import { type ChildProfile, type PinCheck, verifyChildPin } from "@/features/children/children-api";
import { RocketIcon, RotateCcwIcon } from "@/features/dashboard/dashboard-icons";
import { SpaceBackground } from "@/features/story/space-background";
import { formatTemplate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import "@/features/story/child-world.css";
import "@/features/children/child-pin.css";

// The child's PIN (FR-AUTH-002, FE-06): Figma "Child World · 6–8", section 1. The child types
// the four digits; the API checks them and the browser never keeps them. Enter PIN, Typing,
// Error ("Oops! Try again", red dots) and Success ("Welcome back", green dots, then the child's
// world). It covers the whole screen over the profile picker. Not in the design: the way back to
// the picker (a parent's link under the pad), and the messages for a locked profile, a profile
// with no PIN and a check that failed, which use the error pill. The avatar is the child's
// initial until the avatar art and photos come.

type Status = "typing" | "checking" | "success" | Exclude<PinCheck, "accepted">;

const ROWS: PinKey[][] = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
];

/** How long Success shows before the child's world opens. */
const SUCCESS_MS = 1200;

type Problem = Exclude<Status, "typing" | "checking" | "success">;

const MESSAGE: Record<Problem, "oops" | "locked" | "noPin" | "checkFailed"> = {
  "wrong-pin": "oops",
  locked: "locked",
  "no-pin": "noPin",
  failed: "checkFailed",
};

type ChildPinScreenProps = {
  child: ChildProfile;
  /** Back to the profile picker. */
  onCancel: () => void;
  /** After Success: the child's world opens. */
  onAccepted: () => void;
};

export function ChildPinScreen({ child, onCancel, onAccepted }: ChildPinScreenProps) {
  const { dict, locale } = useI18n();
  const t = dict.profiles;
  const [digits, setDigits] = useState("");
  // A profile without a PIN cannot be opened, so say so before any digit is typed.
  const [status, setStatus] = useState<Status>(child.hasPin ? "typing" : "no-pin");
  const [shake, setShake] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const blocked =
    status === "checking" || status === "success" || status === "locked" || status === "no-pin";
  const name = child.displayName;
  const logo = LOGOS.dark[locale];

  useEffect(() => heading.current?.focus(), []);

  async function check(pin: string) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setStatus("checking");
    const result = await verifyChildPin(session.token, child.id, pin);
    if (result === "accepted") {
      setStatus("success");
      window.setTimeout(onAccepted, SUCCESS_MS);
      return;
    }
    setStatus(result);
    if (result === "wrong-pin") setShake((count) => count + 1);
  }

  function press(key: PinKey) {
    if (blocked) return;
    // After a wrong PIN, the next key starts again from an empty row.
    const start = status === "typing" ? digits : "";
    const next = pressPinKey(start, key, CHILD_PIN_LENGTH);
    setStatus("typing");
    if (next.completed) {
      setDigits(next.completed);
      void check(next.completed);
    } else {
      setDigits(next.digits);
    }
  }

  // The typed keyboard works too.
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (/^[0-9]$/.test(event.key)) pressRef.current(event.key as PinKey);
      else if (event.key === "Backspace") pressRef.current("back");
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const dotState = (index: number) => {
    if (status === "success") return "success";
    if (status === "wrong-pin") return "error";
    return index < digits.length ? "filled" : "empty";
  };
  const message = status in MESSAGE ? t[MESSAGE[status as Problem]] : "";
  const success = status === "success";

  return (
    <div className="child-world cw-pin" data-theme="dark">
      <SpaceBackground />
      <div aria-hidden="true" className="cw-pin-decor">
        <img src={roseUrl} alt="" className="-start-[3%] top-[18%] w-[15.6%] min-w-24" />
        <img src={violetUrl} alt="" className="end-[6%] top-[16%] w-[11%] min-w-20" />
        <img src={greenUrl} alt="" className="start-[21%] top-[46%] w-[6%] min-w-12" />
        <img src={saturnUrl} alt="" className="end-[4%] top-[70%] w-[15%] min-w-24" />
      </div>

      <header className="flex items-center justify-between gap-4 px-4 py-4 sm:px-8">
        <img src={logo.src} alt={dict.meta.title} className="h-8 w-auto" />
        <div className="cw-pin-glass rounded-full px-2 text-sm">
          <LanguageSwitcher current={locale} label={dict.languageSwitcher.label} />
        </div>
      </header>

      <main className="flex flex-col items-center gap-6 px-4 pt-6 pb-10 sm:pt-[72px]">
        <div className="flex flex-col items-center gap-3">
          <span
            aria-hidden="true"
            className={`grid place-items-center rounded-full bg-[#2a1f5c] text-5xl font-extrabold ${
              success
                ? "size-40 ring-4 ring-[var(--cw-pin-success)] ring-offset-4 ring-offset-[#120c2b]"
                : "size-32"
            }`}
          >
            {name.trim().charAt(0)}
          </span>
          <h1
            ref={heading}
            tabIndex={-1}
            className="text-center text-[32px] leading-10 font-extrabold focus:outline-none sm:text-[40px] sm:leading-[48px]"
          >
            {/* The name is the parent's text: bdi keeps its direction. */}
            {(success ? t.welcomeBack : t.hello)
              .split("{name}")
              .map((part, index) => (index === 0 ? part : [<bdi key={index}>{name}</bdi>, part]))}
          </h1>
          {success && (
            <p className="text-lg leading-7 font-medium text-[var(--cw-pin-muted)]">
              {t.blastingOff}
            </p>
          )}
          {/* Read out when it changes: the error, or how many digits are in. */}
          <div role="status" className="flex min-h-10 items-center">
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

        <div
          key={shake}
          aria-hidden="true"
          dir="ltr"
          data-shake={shake > 0}
          className="cw-pin-dots flex gap-4"
        >
          {Array.from({ length: CHILD_PIN_LENGTH }, (_, index) => (
            <span key={index} data-state={dotState(index)} className="cw-pin-dot cw-pin-glass" />
          ))}
        </div>

        {success ? (
          <RocketIcon className="cw-pin-rocket size-12 text-[var(--cw-pin-reward)]" />
        ) : (
          // Number pads are never mirrored: 1-2-3 on top in both languages.
          <div role="group" aria-label={t.enterPin} dir="ltr" className="grid grid-cols-3 gap-5">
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
        )}

        {!success && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-full px-4 font-bold text-[var(--cw-pin-muted)] underline decoration-2 underline-offset-4 hover:text-[var(--cw-pin-ink)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {t.chooseAnother}
          </button>
        )}
      </main>
    </div>
  );
}

type PadKeyProps = {
  label: string;
  disabled: boolean;
  onPress: () => void;
  children?: ReactNode;
};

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

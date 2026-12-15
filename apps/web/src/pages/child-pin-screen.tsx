import { type PinKey, pressPinKey } from "@tibyan/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { ParentGateDialog } from "./parent-gate-dialog";
import greenUrl from "@/assets/dashboard/planet-green.webp";
import roseUrl from "@/assets/dashboard/planet-rose.webp";
import yellowUrl from "@/assets/child/planet-yellow.webp";
import violetUrl from "@/assets/dashboard/planet-blue.webp";
import planet6Url from "@/assets/child/planet6.webp";
import rocketUrl from "@/assets/home/rocket.webp";
import { LOGOS } from "@/components/brand-logos";
import { childPicture } from "@/features/children/avatars";
import { CHILD_PIN_LENGTH } from "@/features/children/child-form";
import { useChildPhotos } from "@/features/children/child-photos";
import { type ChildDetails, type PinCheck, verifyChildPin } from "@/features/children/children-api";
import { GlobeIcon, RotateCcwIcon } from "@/features/dashboard/dashboard-icons";
import { SpaceBackground } from "@/features/story/space-background";
import { LOCALES, LOCALE_NAMES, textDirection } from "@/i18n/config";
import { formatTemplate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { localizedPath } from "@/i18n/paths";
import { rememberLocale } from "@/i18n/preferred-locale";
import { getSession } from "@/lib/session/session-store";
import "@/features/story/child-world.css";
import "@/features/children/child-pin.css";

// The child's PIN (FR-AUTH-002, FE-06): Figma "Child World · 6–8", section 1. The child types
// the four digits; the API checks them and the browser never keeps them. Enter PIN, Typing,
// Error ("Oops! Try again", red dots) and Success ("Welcome back", green dots, then the child's
// world). The logo leads back to the parent's dashboard, and asks for the parent's password first
// (Osama, 15/12): the child's Log Out opens this page. Not in the design: the messages for a locked profile, a profile with no PIN and a check that failed, which use the error pill. The
// picture is the child's photo, else the chosen avatar, else the initial, as on the dashboard.

type Status = "typing" | "checking" | "success" | Exclude<PinCheck, "accepted">;

const ROWS: PinKey[][] = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
];

/** Success shows for one whole lap of the rocket (cw-pin-orbit, 3.6s), then the child's world opens. */
const SUCCESS_MS = 3600;
/** With reduced motion the rocket stands still, so there is no lap to wait for. */
const SUCCESS_STILL_MS = 1200;

type Problem = Exclude<Status, "typing" | "checking" | "success">;

const MESSAGE: Record<Problem, "oops" | "locked" | "noPin" | "checkFailed"> = {
  "wrong-pin": "oops",
  locked: "locked",
  "no-pin": "noPin",
  failed: "checkFailed",
};

type ChildPinScreenProps = {
  child: ChildDetails;
  /** After Success: the child's world opens. */
  onAccepted: () => void;
};

export function ChildPinScreen({ child, onAccepted }: ChildPinScreenProps) {
  const { dict, locale } = useI18n();
  const t = dict.profiles;
  const [digits, setDigits] = useState("");
  // A profile without a PIN cannot be opened, so say so before any digit is typed.
  const [status, setStatus] = useState<Status>(child.hasPin ? "typing" : "no-pin");
  const [shake, setShake] = useState(0);
  const [gate, setGate] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const blocked =
    status === "checking" || status === "success" || status === "locked" || status === "no-pin";
  const name = child.name;
  const photos = useChildPhotos([child]);
  const picture = childPicture(photos.urls.get(child.id), child.avatarId);
  const logo = LOGOS.dark[locale];

  useEffect(() => heading.current?.focus(), []);

  async function check(pin: string) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setStatus("checking");
    const result = await verifyChildPin(session.token, child.id, pin);
    if (result === "accepted") {
      setStatus("success");
      return;
    }
    setStatus(result);
    if (result === "wrong-pin") setShake((count) => count + 1);
  }

  // Not while the parent gate is open, and not after the page is left.
  const acceptedRef = useRef(onAccepted);
  acceptedRef.current = onAccepted;
  useEffect(() => {
    if (status !== "success" || gate) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => acceptedRef.current(),
      still ? SUCCESS_STILL_MS : SUCCESS_MS,
    );
    return () => window.clearTimeout(timer);
  }, [status, gate]);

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

  // The typed keyboard works too, but not while the parent types a password in the pop-up.
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    if (gate) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (/^[0-9]$/.test(event.key)) pressRef.current(event.key as PinKey);
      else if (event.key === "Backspace") pressRef.current("back");
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gate]);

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
      {/* decor/pic1–5, each with its soft glow behind it (child-pin.css). */}
      <div aria-hidden="true">
        <span className="cw-pin-planet cw-pin-faith">
          <img src={roseUrl} alt="" />
        </span>
        <span className="cw-pin-planet cw-pin-quran">
          <img src={violetUrl} alt="" />
        </span>
        <span className="cw-pin-planet cw-pin-arabic">
          <img src={yellowUrl} alt="" />
        </span>
        <span className="cw-pin-planet cw-pin-manners">
          <img src={planet6Url} alt="" />
        </span>
        <span className="cw-pin-planet cw-pin-future">
          <img src={greenUrl} alt="" />
        </span>
      </div>

      {/* "Nav bar (simple · logo + language)": over the page, as it is over the frame's Content
          (z-10: over the main's top padding too, so the language switch can be clicked). 56px
          high on desktops, 48 on tablets and 44 on phones, with the logo at 80%. */}
      <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 px-4 pt-5 tablet:px-10 tablet:pt-6 desktop:h-22 desktop:px-16 desktop:pt-8">
        {/* Back to the dashboard, through the parent gate. */}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={dict.parentGate.title}
          onClick={() => setGate(true)}
          className="inline-flex min-h-11 items-center rounded-control focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <img src={logo.src} alt="" className="h-[26px] w-auto tablet:h-8" />
        </button>
        <LanguagePill />
      </header>
      {gate && <ParentGateDialog childId={child.id} onClose={() => setGate(false)} />}

      {/* The frame's Content starts 112px down on tablets and desktops, and 88px under the phone's
          status bar (135 in the frame, with the 47px status bar), in the middle of what is left.
          Relative, so it stays over the planets. */}
      <main
        className={`relative flex min-h-full flex-col items-center justify-center gap-4 px-4 tablet:gap-6 ${
          success ? "py-22" : "pt-22 pb-10 tablet:pt-28"
        }`}
      >
        {/* Success: the rocket goes round the greeting, in the middle of the screen. */}
        {success && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <span className="cw-pin-orbit">
              <img src={rocketUrl} alt="" />
            </span>
          </div>
        )}
        {/* One column on phones and desktops; "Two columns" on tablets: the greeting and the dots,
            then the pad. */}
        <div className="flex flex-col items-center gap-4 tablet:flex-row tablet:gap-24 desktop:flex-col desktop:gap-6">
          <div className="flex flex-col items-center gap-4 tablet:gap-6">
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
                  .map((part, index) =>
                    index === 0 ? part : [<bdi key={index}>{name}</bdi>, part],
                  )}
              </h1>
              {success && (
                <p className="text-lg leading-7 font-medium text-[var(--cw-pin-muted)]">
                  {t.blastingOff}
                </p>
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

            <div
              key={shake}
              aria-hidden="true"
              dir="ltr"
              data-shake={shake > 0}
              className="cw-pin-dots flex gap-4"
            >
              {Array.from({ length: CHILD_PIN_LENGTH }, (_, index) => (
                <span
                  key={index}
                  data-state={dotState(index)}
                  className="cw-pin-dot cw-pin-glass"
                />
              ))}
            </div>
          </div>

          {!success && (
            // Number pads are never mirrored: 1-2-3 on top in both languages.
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
          )}
        </div>
      </main>
    </div>
  );
}

/** The language switch: the globe and the other language, in a glass pill. */
function LanguagePill() {
  const { dict, locale } = useI18n();
  const { pathname, search, state } = useLocation();
  const other = LOCALES.find((item) => item !== locale) ?? locale;
  return (
    <nav aria-label={dict.languageSwitcher.label}>
      <Link
        to={localizedPath(pathname, other) + search}
        // The child of this screen is in the history entry, so it comes along.
        state={state}
        hrefLang={other}
        onClick={() => rememberLocale(other)}
        className="group inline-flex min-h-11 items-center focus-visible:outline-none"
      >
        <span className="cw-pin-glass inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus tablet:h-12">
          <GlobeIcon className="size-5 shrink-0 text-primary" />
          <span lang={other} dir={textDirection(other)}>
            {LOCALE_NAMES[other]}
          </span>
        </span>
      </Link>
    </nav>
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

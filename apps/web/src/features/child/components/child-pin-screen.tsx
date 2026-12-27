import { type PinKey, pressPinKey } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { ENTRY_BAR, EntryPlanets, LanguagePill } from "@/shared/components/child-entry-scene";
import { ParentGateDialog } from "./parent-gate-dialog";
import rocketUrl from "@/assets/home/rocket.webp";
import { LOGOS } from "@/shared/utils/brand-logos";
import { childPicture } from "@/shared/utils/avatars";
import { CHILD_PIN_LENGTH } from "@/shared/utils/child-form";
import { useChildPhotos } from "@/shared/utils/child-photos";
import { type ChildDetails, verifyChildPin } from "@/shared/api/children-api";
import { SpaceBackground } from "@/shared/components/space-background";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import "@/shared/styles/child-world.css";
import "@/shared/styles/child-pin.css";
import { PinWelcome, PinPad, type Status } from "./child-pin-parts";

// The child's PIN (FR-AUTH-002, FE-06): Figma "Child World · 6–8", section 1. The child types
// the four digits; the API checks them and the browser never keeps them. Enter PIN, Typing,
// Error ("Oops! Try again", red dots) and Success ("Welcome back", green dots, then the child's
// world). The logo leads back to the parent's dashboard, and asks for the parent's password first
// (Osama, 15/12): the child's Log Out opens this page. Not in the design: the messages for a locked profile, a profile with no PIN and a check that failed, which use the error pill. The
// picture is the child's photo, else the chosen avatar, else the initial, as on the dashboard.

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

/** Asks for the child's PIN. */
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
      <EntryPlanets />

      <header className={ENTRY_BAR}>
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
      {gate && (
        <ParentGateDialog
          childId={child.id}
          ageBand={child.ageBand}
          onClose={() => setGate(false)}
        />
      )}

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
            <PinWelcome
              picture={picture}
              name={name}
              heading={heading}
              success={success}
              message={message}
              status={status}
              digits={digits}
            />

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
            <PinPad blocked={blocked} press={press} digits={digits} status={status} />
          )}
        </div>
      </main>
    </div>
  );
}

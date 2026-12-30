import { type PinKey, pressPinKey } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { EntryPlanets } from "@/shared/components/child-entry-scene";
import { ParentGateBar } from "./parent-gate-bar";
import { ParentGateDialog } from "./parent-gate-dialog";
import { NewPinDialog } from "./new-pin-dialog";
import rocketUrl from "@/assets/home/rocket.webp";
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

// The child's PIN (FR-AUTH-002, FE-06). The API checks the digits, and the browser never keeps them.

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
  const { dict } = useI18n();
  const t = dict.profiles;
  const [digits, setDigits] = useState("");
  // A profile without a PIN cannot be opened, so say so before any digit is typed.
  const [status, setStatus] = useState<Status>(child.hasPin ? "typing" : "no-pin");
  const [shake, setShake] = useState(0);
  const [gate, setGate] = useState(false);
  // "Forgot your PIN?": the parent gate, then a new PIN (2026-12-30)
  const [forgot, setForgot] = useState<"gate" | "new" | null>(null);
  const f = dict.forgotPin;
  const heading = useRef<HTMLHeadingElement>(null);
  const blocked =
    status === "checking" || status === "success" || status === "locked" || status === "no-pin";
  const name = child.name;
  const photos = useChildPhotos([child]);
  const picture = childPicture(photos.urls.get(child.id), child.avatarId);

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
    if (gate || forgot) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (/^[0-9]$/.test(event.key)) pressRef.current(event.key as PinKey);
      else if (event.key === "Backspace") pressRef.current("back");
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gate, forgot]);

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

      <ParentGateBar childId={child.id} ageBand={child.ageBand} open={gate} onOpen={setGate} />
      {forgot === "gate" && (
        <ParentGateDialog
          childId={child.id}
          ageBand={child.ageBand}
          onClose={() => setForgot(null)}
          onPassed={() => setForgot("new")}
          words={{
            title: f.gateTitle,
            body: f.gateBody,
            googleBody: f.gateGoogleBody,
            opened: dict.parentGate.opening,
          }}
        />
      )}
      {forgot === "new" && (
        <NewPinDialog
          childId={child.id}
          name={name}
          onClose={() => setForgot(null)}
          onSaved={() => {
            setForgot(null);
            onAccepted();
          }}
        />
      )}

      {/* The frame's Content starts 112px down (88px on phones). Relative, so it stays over the planets. */}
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
        {/* One column on phones and desktops; "Two columns" on tablets: the greeting and the dots, then the pad. */}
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
        {!success && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setForgot("gate")}
            className="min-h-11 rounded-control px-3 font-bold text-white underline decoration-2 underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {status === "no-pin" ? dict.dashboard.childPin.set : f.link}
          </button>
        )}
      </main>
    </div>
  );
}

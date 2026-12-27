import { AlertBanner, CircleAlertIcon, Skeleton } from "@tibyan/ui";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { LockIcon } from "@/shared/components/dashboard-icons";
import {
  CARD_FIELDS,
  type CardFieldName,
  loadPayPal,
  wrongFields,
} from "@/features/parent/utils/card-fields";
import { type BillingAnswer, finishMethod, startCard } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { useTheme } from "@/shared/utils/theme";
import { useBilling } from "./parts";
import { TestCardForm } from "./test-card-form";

// The card form of the design (section 12B). The fields are PayPal's own frames, so no card number is
// ever typed into this app. With the API's pretend payments it is test-card-form.tsx instead.
// It must not be inside a modal <dialog>: the bank's check (3-D Secure) opens over the page, and a
// modal would cover it.

/** Saves the card. Undefined when it was not saved, and then the form says why. */
export type CardFormHandle = { save: () => Promise<BillingAnswer | undefined> };

class CardProblem extends Error {
  code: string | undefined;
  constructor(code: string | undefined) {
    super("The card was not saved");
    this.code = code;
  }
}

/** The app's field, in the few properties PayPal lets a page set, with the theme's own colours. */
function fieldStyle(element: Element) {
  const theme = getComputedStyle(element);
  const token = (name: string) => theme.getPropertyValue(`--tibyan-${name}`).trim();
  return {
    input: {
      "font-size": "16px",
      "font-family": "system-ui, sans-serif",
      "font-weight": "500",
      color: token("ink"),
      background: token("surface"),
      border: `2px solid ${token("control")}`,
      "border-radius": "16px",
      "box-shadow": "none",
      height: "56px",
      padding: "0 16px",
    },
    "input:focus": { border: `2px solid ${token("primary")}`, "box-shadow": "none" },
    "input::placeholder": { color: token("ink-muted") },
    ".invalid": { color: token("danger") },
  };
}

/** The card's fields, from PayPal or for a test. */
export function CardForm({ ref }: { ref: Ref<CardFormHandle> }) {
  const clientId = useBilling().billing.cards?.clientId;
  return clientId ? <PayPalCardForm ref={ref} clientId={clientId} /> : <TestCardForm ref={ref} />;
}

type PayPalCardFormProps = { ref: Ref<CardFormHandle>; clientId: string };

/** The card's fields, drawn by PayPal. */
function PayPalCardForm({ ref, clientId }: PayPalCardFormProps) {
  const t = useI18n().dict.subscription;
  const c = t.card;
  const [theme] = useTheme();
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [wrong, setWrong] = useState<CardFieldName[]>([]);
  const [problem, setProblem] = useState<string>();
  const boxes = useRef<Partial<Record<CardFieldName, HTMLDivElement | null>>>({});
  // The dashboard sets its theme on its own element, so the colours are read in here
  const form = useRef<HTMLDivElement>(null);
  const submit = useRef<() => Promise<void>>(undefined);

  useEffect(() => {
    const root = form.current;
    if (!root) return;
    let gone = false;
    let close = () => {};

    async function open(id: string, root: Element) {
      const sdk = await loadPayPal(id);
      if (gone) return;
      // One press of the button: PayPal answers it through one of the callbacks
      let settle: { done: () => void; fail: (error: unknown) => void } | undefined;
      let refused: CardProblem | undefined;
      const card = sdk.CardFields({
        style: fieldStyle(root),
        createVaultSetupToken: async () => {
          const started = await startCard();
          if (started.ok) return started.data.setupToken;
          refused = new CardProblem(started.error.code);
          throw refused;
        },
        onApprove: () => settle?.done(),
        onCancel: () => settle?.fail(new CardProblem("cancelled")),
        onError: (error) => settle?.fail(refused ?? error),
        inputEvents: {
          // A field that is right again loses its message; a new one comes only with the button
          onChange: (state) => {
            const now = wrongFields(state);
            setWrong((shown) => shown.filter((field) => now.includes(field)));
          },
        },
      });
      if (!card.isEligible()) return setStatus("unavailable");

      const fields = {
        number: card.NumberField({ placeholder: "1234 1234 1234 1234" }),
        expiry: card.ExpiryField({ placeholder: "MM / YY" }),
        cvv: card.CVVField({ placeholder: "CVC" }),
        name: card.NameField({ placeholder: " " }),
      };
      close = () => {
        for (const field of CARD_FIELDS) void fields[field].close?.();
      };
      await Promise.all(
        CARD_FIELDS.map((field) => {
          const box = boxes.current[field];
          return box && fields[field].render(box);
        }),
      );
      if (gone) return close();

      submit.current = async () => {
        const left = wrongFields(await card.getState());
        setWrong(left);
        if (left[0]) {
          fields[left[0]].focus();
          throw new CardProblem("fields");
        }
        refused = undefined;
        await new Promise<void>((done, fail) => {
          settle = { done, fail };
          card.submit().catch((error: unknown) => fail(refused ?? error));
        });
      };
      setStatus("ready");
    }
    open(clientId, root).catch(() => {
      if (!gone) setStatus("unavailable");
    });

    return () => {
      gone = true;
      submit.current = undefined;
      close();
    };
    // PayPal draws the colours into its frames, so another theme needs new ones
  }, [clientId, theme]);

  useImperativeHandle(ref, () => ({
    async save() {
      // PayPal's fields are still opening
      if (!submit.current) return undefined;
      setProblem(undefined);
      try {
        await submit.current();
        const finished = await finishMethod();
        if (!finished.ok) throw new CardProblem(finished.error.code);
        return finished.data;
      } catch (error) {
        const code = error instanceof CardProblem ? error.code : undefined;
        const texts: Record<string, string | undefined> = {
          fields: undefined,
          cancelled: c.cancelled,
          too_many_methods: t.methods.tooMany,
          paypal_unavailable: t.methods.unavailable,
        };
        setProblem(code && code in texts ? texts[code] : c.refused);
        return undefined;
      }
    },
  }));

  if (status === "unavailable") return <AlertBanner tone="warning">{c.unavailable}</AlertBanner>;

  return (
    <div ref={form} className="flex flex-col gap-4">
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
      <div className="grid gap-4 sm:grid-cols-2">
        {CARD_FIELDS.map((field) => (
          <div
            key={field}
            className={`flex min-w-0 flex-col gap-2 ${
              field === "number" || field === "name" ? "sm:col-span-2" : ""
            }`}
          >
            {/* The field is in PayPal's frame, with its own name for screen readers */}
            <span className="leading-6 font-bold text-ink">{c.fields[field]}</span>
            <div dir="ltr" className="relative h-14">
              {status === "loading" && <Skeleton className="absolute inset-0 rounded-control" />}
              {/* PayPal's frame keeps 6px around its field. It is a light page: in a dark one the
                    browser would paint it white behind the field */}
              <div
                ref={(box) => {
                  boxes.current[field] = box;
                }}
                className="absolute -inset-1.5 scheme-light"
              />
            </div>
            {wrong.includes(field) && (
              <p
                role="alert"
                className="flex items-start gap-1.5 text-caption font-medium text-danger"
              >
                <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
                {c.wrong[field]}
              </p>
            )}
          </div>
        ))}
      </div>
      <p className="flex gap-2 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
        <LockIcon className="mt-0.5 size-[18px] shrink-0 text-link" />
        {c.saved}
      </p>
    </div>
  );
}

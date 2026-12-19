import { AlertBanner, TextField } from "@tibyan/ui";
import { type Ref, useId, useImperativeHandle, useState } from "react";
import { InfoIcon } from "@/features/dashboard/dashboard-icons";
import { type CardFieldName } from "@/features/subscription/card-fields";
import { finishMethod, startCard } from "@/features/subscription/subscription-api";
import {
  type CardValues,
  DECLINED_CARD,
  EMPTY_CARD,
  GOOD_CARD,
  brandOf,
  checkCard,
  formatExpiry,
  formatNumber,
} from "@/features/subscription/test-card";
import { useI18n } from "@/i18n/locale-data";
import { type CardFormHandle } from "./card-form";
import { BrandMark } from "./card-marks";
import { TEXT_LINK } from "./parts";

const FORMATS: Record<CardFieldName, (text: string) => string> = {
  number: formatNumber,
  expiry: formatExpiry,
  cvv: (text) => text.replace(/\D/g, "").slice(0, 4),
  name: (text) => text,
};
const PLACEHOLDERS = { number: "1234 1234 1234 1234", expiry: "MM / YY", cvv: "CVC", name: "" };

/**
 * A card to type in while the API has pretend payments. The browser is told not to offer a saved
 * card, and the number never leaves this form.
 */
export function TestCardForm({ ref }: { ref: Ref<CardFormHandle> }) {
  const t = useI18n().dict.subscription;
  const c = t.card;
  const id = useId();
  const [values, setValues] = useState<CardValues>(EMPTY_CARD);
  const [wrong, setWrong] = useState<CardFieldName[]>([]);
  const [problem, setProblem] = useState<string>();

  function fillIn(number: string) {
    setValues({ ...values, number, expiry: "12 / 30", cvv: "123" });
    setWrong([]);
    setProblem(undefined);
  }

  useImperativeHandle(ref, () => ({
    async save() {
      setProblem(undefined);
      const checked = checkCard(values);
      setWrong("wrong" in checked ? checked.wrong : []);
      if ("wrong" in checked) {
        document.getElementById(`${id}-${checked.wrong[0]}`)?.focus();
        return undefined;
      }
      const started = await startCard(checked.card);
      const result = started.ok ? await finishMethod() : started;
      if (result.ok) return result.data;
      setProblem(result.error.code === "too_many_methods" ? t.methods.tooMany : c.refused);
      return undefined;
    },
  }));

  const field = (name: CardFieldName) => ({
    id: `${id}-${name}`,
    label: c.fields[name],
    dir: name === "name" ? "auto" : "ltr",
    placeholder: PLACEHOLDERS[name],
    inputMode: name === "name" ? ("text" as const) : ("numeric" as const),
    autoComplete: "off",
    value: values[name],
    error: wrong.includes(name) ? c.wrong[name] : undefined,
    onChange: (event: { target: { value: string } }) => {
      const value = FORMATS[name](event.target.value);
      setValues((all) => ({ ...all, [name]: value }));
      setWrong((shown) => shown.filter((item) => item !== name));
    },
  });
  const brand = brandOf(values.number);

  return (
    <div className="flex flex-col gap-4">
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="relative sm:col-span-2">
          <TextField {...field("number")} />
          {/* In the field's end: the label's line and its gap are 32px, the field 56px */}
          {brand && (
            <span
              dir="ltr"
              className="pointer-events-none absolute end-4 top-11 rtl:start-4 rtl:end-auto"
            >
              <BrandMark brand={brand} />
            </span>
          )}
        </div>
        <TextField {...field("expiry")} />
        <TextField {...field("cvv")} />
        <div className="sm:col-span-2">
          <TextField maxLength={120} {...field("name")} />
        </div>
      </div>
      <div className="flex gap-3 rounded-2xl bg-background p-4 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
        <InfoIcon className="mt-0.5 size-[18px] shrink-0 text-link" />
        <div className="flex flex-col items-start gap-1">
          <p>{c.testCard}</p>
          <div className="flex flex-wrap gap-x-4">
            <button type="button" className={TEXT_LINK} onClick={() => fillIn(GOOD_CARD)}>
              {c.testGood}
            </button>
            <button type="button" className={TEXT_LINK} onClick={() => fillIn(DECLINED_CARD)}>
              {c.testDeclined}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

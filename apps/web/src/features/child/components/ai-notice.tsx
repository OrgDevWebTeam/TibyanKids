import { buttonClasses } from "@tibyan/ui";
import { useEffect, useId, useRef } from "react";
import { InfoIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import "@/features/child/styles/quran-planet.css";

/**
 * The AI notice, word for word, in the page's language: a card over its parent. It comes before the
 * child's first recitation check (SECURITY-GATES, manual check C), on the Quran planet or in the
 * placement test's passage.
 */
export function AiNotice({ onAccept }: { onAccept: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.quran;
  const titleId = useId();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => button.current?.focus(), []);

  return (
    <div className="qp-note">
      <div role="dialog" aria-labelledby={titleId} className="qp-note-card">
        <h2
          id={titleId}
          className="flex items-center justify-center gap-2 text-xl leading-7 font-bold"
        >
          <InfoIcon className="size-6" />
          {t.noticeTitle}
        </h2>
        <p className="qp-note-text">{AI_NOTICE[locale]}</p>
        <button
          ref={button}
          type="button"
          onClick={onAccept}
          className={`${buttonClasses("primary")} self-center`}
        >
          {t.understand}
        </button>
      </div>
    </div>
  );
}

// The licensor's official text (QML 1.0 §2.1(b), docs/SECURITY-GATES.md). It must not change.
const AI_NOTICE = {
  ar: "هذا المعلّم القرآني نموذج ذكاء اصطناعي قد يخطئ؛ فهو للإعانة فقط ولا يُعتمد عليه، وليس بديلاً عن معلّمٍ مُتقِنٍ مُجاز؛ لأنّ القرآن لا يُؤخذ إلا بالمشافهة.",
  en: "This Quranic Teacher is an artificial-intelligence model that may make mistakes. It is intended for assistance only and must not be relied upon. It is not a replacement for a proficient, authorized teacher, because the Quran is only received through oral transmission (mushafahah).",
} as const;

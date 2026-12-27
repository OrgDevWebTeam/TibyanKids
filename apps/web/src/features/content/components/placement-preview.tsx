import { Skeleton } from "@tibyan/ui";
import { useCallback, useState } from "react";
import { placementPreview } from "@/features/content/api/placement-items-api";
import { type PlacementItem, isReading } from "@/shared/api/placement-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  LetterTiles,
  Letters,
  Verse,
  WordChoices,
} from "@/features/child/components/placement/quest-choices";
import { ReadAloud } from "@/features/child/components/placement-read-aloud";
import { useLoaded, Failed } from "./placement-look";

const LANGUAGES = ["en", "ar"] as const;

/**
 * The item as the child sees it (features/child/pages/placement-page.tsx), in either language. The choices are in
 * the order written; read aloud cannot be pressed.
 */
export function PlacementPreview({ token, id }: { token: string; id: string }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin.preview;
  const [language, setLanguage] = useState<"en" | "ar">(locale);
  const load = useCallback(() => placementPreview<PlacementItem>(token, id), [token, id]);
  const { result, read } = useLoaded(load);
  if (!result) return <Skeleton className="h-64 w-full rounded-card" />;
  if (!result.ok) return <Failed title={t.failed} retry={read} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">{t.hint}</p>
        <div role="group" aria-label={t.language} className="flex gap-1">
          {LANGUAGES.map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={language === one}
              onClick={() => setLanguage(one)}
              className={`min-h-10 rounded-control border-2 px-3 text-sm font-bold ${FOCUS_RING} ${
                language === one
                  ? "border-primary bg-secondary text-on-secondary"
                  : "border-control bg-surface text-ink"
              }`}
            >
              {one === "ar" ? "العربية" : "English"}
            </button>
          ))}
        </div>
      </div>
      {result.data.preview.map((item) => (
        <ChildView key={item.code} item={item} language={language} />
      ))}
    </div>
  );
}

/** One item, drawn with the child's own parts, its words in the language chosen. */
function ChildView({ item, language }: { item: PlacementItem; language: "en" | "ar" }) {
  const t = useI18n().dict.placementAdmin.preview;
  const noop = () => undefined;
  return (
    <section
      dir={language === "ar" ? "rtl" : "ltr"}
      lang={language}
      // The child's parts keep their sizes: a narrow panel scrolls rather than squeezing them
      className="flex flex-col items-center-safe gap-5 overflow-x-auto rounded-[28px] border border-line bg-background px-4 py-6"
    >
      <h3 className="text-center text-xl font-bold text-ink">{item.prompt[language]}</h3>
      {"audioUrl" in item && item.audioUrl && <p className="text-sm text-ink-muted">{t.sound}</p>}
      {item.ayah && <Verse ayah={item.ayah} named={isReading(item)} />}
      {isReading(item) ? (
        <>
          {item.word && <Letters text={item.word} />}
          {/* Shown as the child sees it; nothing is recorded here */}
          <div inert className="w-full">
            <ReadAloud item={item} checking={false} onRead={noop} onWithoutMic={noop} />
          </div>
        </>
      ) : (
        <>
          {item.text && <Letters text={item.text} />}
          <fieldset className="w-full">
            <legend className="sr-only">{item.prompt[language]}</legend>
            {/* The child's tiles show the page's language: give them the preview's in both */}
            {(() => {
              const question = {
                ...item,
                choices: item.choices.map((choice) => ({
                  ...choice,
                  ar: choice[language],
                  en: choice[language],
                })),
              };
              return item.ayah ? (
                <WordChoices question={question} choice={undefined} onSelect={noop} />
              ) : (
                <LetterTiles question={question} choice={undefined} onSelect={noop} />
              );
            })()}
          </fieldset>
        </>
      )}
    </section>
  );
}

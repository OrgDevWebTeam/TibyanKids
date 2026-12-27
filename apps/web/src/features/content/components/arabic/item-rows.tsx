import { AlertBanner, Button, StatusBadge } from "@tibyan/ui";
import { useState } from "react";
import {
  type ArabicItem,
  type BuiltIn,
  type LetterContent,
  type LetterQuestionContent,
  deleteArabicItem,
  needOf,
  spokenText,
} from "@/features/content/api/arabic-items-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { SUBTITLE, ITEM_CARD, withMeaning, tokenNow } from "./item-parts";
import { VoicePanel, RecordingRow } from "./item-voice";

/** One of the admin's items: its text, whether children get it, and what can be done. */
export function ItemRow({
  item,
  letters,
  onEdit,
  onChanged,
}: {
  item: ArabicItem;
  letters: BuiltIn["letters"];
  onEdit: () => void;
  onChanged: () => void;
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const spoken = spokenText(item);
  const need = needOf(item);
  const mine = item.kind === "letter" ? (item.content as LetterContent) : null;
  const question = item.kind === "letterQuestion" ? (item.content as LetterQuestionContent) : null;
  const letter = question && letters.find((one) => one.code === question.letterCode);

  async function remove() {
    const token = tokenNow();
    if (!token) return;
    const result = await deleteArabicItem(token, item.code);
    if (result.ok) onChanged();
    else setProblem(result.error.kind === "conflict" ? a.inUse : a.failed);
  }

  return (
    <li className={ITEM_CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="info">{a.kinds[item.kind]}</StatusBadge>
        {need ? (
          <StatusBadge tone="warning">{a.needs[need]}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{a.ready}</StatusBadge>
        )}
      </div>
      <p dir="rtl" lang="ar" className="text-xl leading-9 text-ink">
        {mine
          ? withMeaning(mine.letter, mine.name.ar)
          : (spoken ?? `${letter?.letter ?? ""} · ${question?.prompt.ar ?? ""}`)}
      </p>
      {mine && (
        <div className="flex flex-col gap-3 rounded-card bg-surface-muted p-3">
          <p className={SUBTITLE}>{a.recordings.intro}</p>
          <ul className="flex flex-col gap-3">
            {(["name", "sound"] as const).map((kind) => (
              <RecordingRow key={kind} item={item} kind={kind} onUploaded={onChanged} />
            ))}
          </ul>
        </div>
      )}
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={onEdit}>
          {a.edit}
        </Button>
        {spoken && (
          <Button variant="secondary" onClick={() => setVoiceOpen((open) => !open)}>
            {a.voice}
          </Button>
        )}
        <Button variant="secondary" onClick={() => void remove()}>
          {a.delete}
        </Button>
      </div>
      {voiceOpen && spoken && (
        <VoicePanel
          item={item}
          onApproved={() => {
            setVoiceOpen(false);
            onChanged();
          }}
        />
      )}
    </li>
  );
}

/** The app's own items, to read: they cannot change. */
export function BuiltInItems({ builtIn }: { builtIn: BuiltIn }) {
  const { dict, locale } = useI18n();
  const a = dict.contentAdmin.add.arabicItems;
  const count = builtIn.letters.length + builtIn.words.length + builtIn.sentences.length;
  return (
    <details className="rounded-card border border-line p-3">
      <summary className={`cursor-pointer rounded-sm leading-6 font-bold text-ink ${FOCUS_RING}`}>
        {a.builtIn.replace("{count}", String(count))}
      </summary>
      <div className="mt-3 flex flex-col gap-3" dir="rtl" lang="ar">
        <p className="text-lg text-ink">
          {builtIn.letters.map((letter) => letter.letter).join(" ")}
        </p>
        <ul className="flex flex-wrap gap-2">
          {builtIn.words.map((word) => (
            <li key={word.code} className="rounded-button bg-surface-muted px-3 py-1 text-ink">
              {withMeaning(word.word, word.meaning[locale === "ar" ? "ar" : "en"])}
            </li>
          ))}
        </ul>
        <ul className="flex flex-col gap-1">
          {builtIn.sentences.map((sentence) => (
            <li key={sentence.sentence} className="text-ink">
              {sentence.sentence}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

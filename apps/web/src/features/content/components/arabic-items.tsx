import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { emptyContent, listArabicItems } from "@/features/content/api/arabic-items-api";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  CARD,
  SUBTITLE,
  KINDS,
  type Editing,
  type Loaded,
  lettersOf,
  tokenNow,
} from "@/features/content/components/arabic/item-parts";
import { ItemEditor } from "@/features/content/components/arabic/item-editor";
import { ItemRow, BuiltInItems } from "@/features/content/components/arabic/item-rows";

// The content admin's own Arabic items (no design from Ola yet): letters, words with their meaning
// question, sentences with their gap, and questions after a letter (docs/contracts/arabic-items.md). The app's own items are listed to read. A letter needs
// its name and its sound, uploaded here. A word or a sentence needs the pet's voice: the AI makes takes, marks those it hears the text in, and the content
// admin approves one (docs/contracts/arabic-voice.md). Then children get it, after
// the others of its level; Planets Content changes the order.

/** The content admin's own letters, words, sentences and letter questions. */
export function ArabicItems() {
  const { dict } = useI18n();
  const a = dict.contentAdmin.add.arabicItems;
  const [loaded, setLoaded] = useState<Loaded | "loading" | "failed">("loading");
  const [editing, setEditing] = useState<Editing | null>(null);

  const load = useCallback(async () => {
    const token = tokenNow();
    if (!token) return;
    const result = await listArabicItems(token);
    setLoaded(result.ok ? result.data : "failed");
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  function changed() {
    setEditing(null);
    void load();
  }

  return (
    <section className={CARD} aria-label={a.title}>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl leading-7 font-bold text-ink">{a.title}</h2>
        <p className={SUBTITLE}>{a.subtitle}</p>
      </div>
      {loaded === "loading" && <Skeleton className="h-24 w-full" />}
      {loaded === "failed" && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => void load()}>
              {dict.contentAdmin.planets.retry}
            </Button>
          }
        >
          {a.loadFailed}
        </AlertBanner>
      )}
      {typeof loaded !== "string" && (
        <>
          <BuiltInItems builtIn={loaded.builtIn} />
          {editing ? (
            <ItemEditor
              key={editing.code ?? editing.kind}
              editing={editing}
              loaded={loaded}
              onCancel={() => setEditing(null)}
              onSaved={changed}
            />
          ) : (
            <div className="flex flex-wrap gap-3">
              {KINDS.map((kind) => (
                <Button
                  key={kind}
                  variant="secondary"
                  onClick={() => setEditing({ code: null, kind, content: emptyContent(kind) })}
                >
                  {a.add[kind]}
                </Button>
              ))}
            </div>
          )}
          {loaded.items.length === 0 ? (
            <p className={SUBTITLE}>{a.none}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {loaded.items.map((item) => (
                <ItemRow
                  key={item.code}
                  item={item}
                  letters={lettersOf(loaded)}
                  onEdit={() =>
                    setEditing({ code: item.code, kind: item.kind, content: item.content })
                  }
                  onChanged={changed}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

import { AlertBanner } from "@tibyan/ui";
import { useState } from "react";
import { type PlacementRow, savePlacementOrder } from "@/features/content/api/placement-items-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { LevelSection } from "./planet-parts";
import { type Dragged, OrderList, type OrderRow } from "./order-list";
import { useAges, useKindName, useStepName } from "./placement-look";

// Placement test · Order in the test (Mousa, 2026-12-27; Ola drew none, so it is the Quran planet's
// list on Planets Content): the published questions and passages of each step, in the order children
// get them. In each step the test asks the first one a child may get (docs/contracts/
// placement-items.md v1.1). A question a reviewer turned off keeps its place and says so.

/** The steps in the order of the test, each a list of its own. */
const GROUPS = [
  { track: "arabic", step: "letters", difficulty: "easy" },
  { track: "arabic", step: "words", difficulty: "hard" },
  { track: "arabic", step: "reading", difficulty: "hard" },
  { track: "arabic", step: "reading", difficulty: "spare" },
  { track: "quran", step: "quran_circle", difficulty: "easy" },
  { track: "quran", step: "quran_circle", difficulty: "hard" },
  { track: "quran", step: "passage", difficulty: null },
] as const;
type Group = (typeof GROUPS)[number];

/** Whether the item belongs to this part of the test. */
const inGroup = (row: PlacementRow, group: Group) =>
  group.step === "passage"
    ? row.type === "passage"
    : row.type === "question" &&
      row.track === group.track &&
      row.step === group.step &&
      row.difficulty === group.difficulty;

/** Each group's codes in this order. */
const codesOf = (rows: readonly PlacementRow[], group: Group) =>
  rows.filter((row) => inGroup(row, group)).map((row) => row.code);

/** The order of the questions in the test. */
export function PlacementOrder({ rows, token }: { rows: readonly PlacementRow[]; token: string }) {
  const { dict } = useI18n();
  const t = dict.placementAdmin;
  const o = t.order;
  const kindName = useKindName();
  const stepName = useStepName();
  const ages = useAges();
  // Only what children may get: the published version of each code
  const live = rows.filter((row) => row.published);
  const [codes, setCodes] = useState(() => live.map((row) => row.code));
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [saved, setSaved] = useState<"saved" | "failed">();
  const byCode = new Map(live.map((row) => [row.code, row]));
  const ordered = codes.flatMap((code) => byCode.get(code) ?? []);

  async function order(ids: string[]) {
    const before = codes;
    // The group's codes take its places, in the new order; the other groups stay as they are
    const mine = new Set(ids);
    const queue = [...ids];
    const next = before.map((code) => (mine.has(code) ? queue.shift()! : code));
    setCodes(next);
    setSaved(undefined);
    const result = await savePlacementOrder(token, next);
    if (result.ok) setSaved("saved");
    else {
      setCodes(before);
      setSaved("failed");
    }
  }

  return (
    <section aria-labelledby="placement-order" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="placement-order" className="text-xl leading-7 font-bold text-ink">
          {o.title}
        </h2>
        <p className="text-sm text-ink-muted">{o.intro}</p>
      </div>
      <p role="status" className="text-sm font-bold text-success">
        {saved === "saved" ? o.saved : ""}
      </p>
      {saved === "failed" && <AlertBanner tone="danger">{o.failed}</AlertBanner>}
      {!live.length && (
        <p className="rounded-card bg-surface p-6 text-center text-ink-muted">{t.empty}</p>
      )}
      {GROUPS.map((group) => {
        const ids = codesOf(ordered, group);
        if (!ids.length) return null;
        const name = [
          t.tracks[group.track],
          group.step === "passage" ? t.steps.passage : stepName(group),
        ].join(" · ");
        const list: OrderRow[] = ids.map((code) => {
          const row = byCode.get(code)!;
          return {
            id: code,
            name: code,
            stays: true,
            title: (
              <bdi dir="ltr" className="font-bold">
                {code}
              </bdi>
            ),
            note: [kindName(row), ages(row.ageBands ?? []), row.active === false ? o.off : null]
              .filter(Boolean)
              .join(" · "),
          };
        });
        return (
          <LevelSection
            key={name}
            name={name}
            summary={o.count.replace("{count}", String(ids.length))}
            startsOpen
          >
            <p className="text-sm text-ink-muted">{o.first}</p>
            <OrderList
              list={`placement-${group.track}-${group.step}-${group.difficulty ?? ""}`}
              label={name}
              rows={list}
              dragged={dragged}
              onDrag={setDragged}
              onOrder={(next) => void order(next)}
            />
          </LevelSection>
        );
      })}
    </section>
  );
}

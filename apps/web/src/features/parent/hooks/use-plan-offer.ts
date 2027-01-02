import { useEffect, useState } from "react";
import { getBilling, getCatalog } from "@/shared/api/subscription-api";
import { type FamilyPlan, isFree } from "@/shared/utils/family-plan";
import { bestSaving, upgradeSaving } from "@/shared/utils/plans";

const STORAGE_NAME = "tibyan.planOffer.v1";
const CLOSED_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether the parent closed the offer on this device in the last week. */
function wasClosed(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(STORAGE_NAME)) < CLOSED_FOR_MS;
  } catch {
    return false;
  }
}

/** What a year saves on a bigger plan; undefined without a bigger one, or while it is not known. */
async function readUpgrade() {
  const [catalog, billing] = await Promise.all([getCatalog(), getBilling()]);
  if (!catalog.ok || !billing.ok) return undefined;
  return upgradeSaving(catalog.data.plans, billing.data.subscription);
}

/** The offer of a bigger plan: `saving` is what a year saves (undefined: no offer), `closed` its bar. */
export function usePlanOffer(plan: FamilyPlan | undefined, shown: boolean) {
  const [known, setKnown] = useState<number>();
  const [closed, setClosed] = useState(wasClosed);
  const free = isFree(plan);
  const key = shown ? plan?.plan.key : undefined;

  // Read again after the subscription pages, where the plan can change
  useEffect(() => {
    if (!key) return;
    let live = true;
    const reading = free
      ? getCatalog().then((answer) => (answer.ok ? bestSaving(answer.data.plans) : undefined))
      : readUpgrade();
    void reading.then((saving) => {
      if (live) setKnown(saving);
    });
    return () => {
      live = false;
      setKnown(undefined);
    };
  }, [key, free]);

  function close() {
    setClosed(true);
    try {
      localStorage.setItem(STORAGE_NAME, String(Date.now()));
    } catch {
      // Closed on this page only
    }
  }

  // Every plan is bigger than the free one: until the saving is known, only that is left out
  const saving = key ? (known ?? (free ? 0 : undefined)) : undefined;
  return { saving, free, closed, close };
}

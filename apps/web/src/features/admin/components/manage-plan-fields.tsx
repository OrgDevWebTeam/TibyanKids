import type { Limit, Range } from "@/features/admin/utils/plan-types";
import type { ReactNode, Dispatch, SetStateAction } from "react";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { MINUTES_STEP, PLANETS, type Picked } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";

type CustomPartsProps = {
  number: (
    label: string,
    value: string,
    set: (value: string) => void,
    [min, max]: [number, number],
    help?: string,
    step?: number,
  ) => ReactNode;
  picked: Picked;
  pick: Dispatch<SetStateAction<Picked>>;
  limits: Record<Limit, Range>;
  children: string;
  setChildren: Dispatch<SetStateAction<string>>;
};

/** What is in a custom plan. */
export function CustomParts({
  number,
  picked,
  pick,
  limits,
  children,
  setChildren,
}: CustomPartsProps) {
  const { dict } = useI18n();
  const t = dict.admin.subscriptions.manage;
  const words = dict.subscription;
  return (
    <>
      <fieldset>
        <legend>{t.planetMinutes}</legend>
        <p className="mb-2 text-xs font-medium text-ink-muted">{t.planetMinutesHelp}</p>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {PLANETS.map((planet) =>
            number(
              words.custom.planets[planet],
              String(picked.planets[planet] ?? 0),
              (text) => {
                const planets = { ...picked.planets, [planet]: Number(text) };
                // 0: the planet is not in the plan
                if (!planets[planet]) delete planets[planet];
                pick({ ...picked, planets });
              },
              [0, limits.customMinutes[1]],
              undefined,
              MINUTES_STEP,
            ),
          )}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        {number(words.custom.childrenLabel, children, setChildren, limits.children)}
        {number(
          words.custom.oneToOneLabel,
          String(picked.oneToOne),
          (text) => pick({ ...picked, oneToOne: Number(text) }),
          limits.oneToOne,
        )}
        {number(
          words.custom.groupLabel,
          String(picked.groupSessions),
          (text) => pick({ ...picked, groupSessions: Number(text) }),
          limits.groupSessions,
        )}
      </div>
      <div className="flex flex-wrap gap-x-5">
        {(["teacherReview", "levelUp"] as const).map((name) => (
          <label key={name} className="flex min-h-9 items-center gap-2 font-medium">
            <input
              type="checkbox"
              className={"size-4 accent-primary " + FOCUS_RING}
              checked={picked[name]}
              onChange={(e) => pick({ ...picked, [name]: e.target.checked })}
            />
            {words.custom[name]}
          </label>
        ))}
      </div>
    </>
  );
}

import { Button } from "@tibyan/ui";
import { useState } from "react";
import { EntryPlanets } from "@/shared/components/child-entry-scene";
import { PageTitle } from "@/shared/components/page-title";
import { SpaceBackground } from "@/shared/components/space-background";
import { useI18n } from "@/shared/i18n/locale-data";
import "@/shared/styles/child-world.css";
import "@/shared/styles/child-pin.css";
import { ParentGateBar } from "./parent-gate-bar";

/** The parent gate alone, when the child who has the device has no PIN screen any more. */
export function ParentGateScreen({ childId }: { childId: string }) {
  const { dict } = useI18n();
  const [gate, setGate] = useState(true);
  return (
    <div className="child-world cw-pin" data-theme="dark">
      <PageTitle title={dict.parentGate.title} />
      <SpaceBackground />
      <EntryPlanets />
      <ParentGateBar childId={childId} open={gate} onOpen={setGate} />
      <main className="relative flex min-h-full flex-col items-center justify-center px-4">
        <h1 className="sr-only">{dict.parentGate.title}</h1>
        <Button onClick={() => setGate(true)}>{dict.parentGate.title}</Button>
      </main>
    </div>
  );
}

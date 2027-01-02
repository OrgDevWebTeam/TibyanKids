import type { AgeBand } from "@/shared/api/children-api";
import { ENTRY_BAR, LanguagePill } from "@/shared/components/child-entry-scene";
import { useI18n } from "@/shared/i18n/locale-data";
import { LOGOS } from "@/shared/utils/brand-logos";
import { ParentGateDialog } from "./parent-gate-dialog";

type ParentGateBarProps = {
  childId: string;
  ageBand?: AgeBand;
  /** Whether the parent gate is open. */
  open: boolean;
  onOpen: (open: boolean) => void;
};

/** The PIN page's top bar: its logo goes back to the dashboard, through the parent gate. */
export function ParentGateBar({ childId, ageBand, open, onOpen }: ParentGateBarProps) {
  const { dict, locale } = useI18n();
  const logo = LOGOS.dark[locale];
  return (
    <>
      <header className={ENTRY_BAR}>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={dict.parentGate.title}
          onClick={() => onOpen(true)}
          className="inline-flex min-h-11 items-center rounded-control focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <img src={logo.src} alt="" className="h-[26px] w-auto tablet:h-8" />
        </button>
        <LanguagePill />
      </header>
      {open && (
        <ParentGateDialog childId={childId} ageBand={ageBand} onClose={() => onOpen(false)} />
      )}
    </>
  );
}

import { useGoogleButton } from "@/shared/hooks/use-google-button";

type GoogleConfirmProps = {
  lead: string;
  /** The word between Google's button and the password; left out when there is no password. */
  or?: string;
  onCredential: (credential: string) => void;
};

/** Google's button above the password. Nothing shows when it cannot load: the password still works. */
export function GoogleConfirm({ lead, or, onCredential }: GoogleConfirmProps) {
  const { holder, isReady } = useGoogleButton(onCredential);
  return (
    <div className="flex flex-col gap-3">
      {isReady && <p className="leading-6 font-bold text-ink rtl:leading-7">{lead}</p>}
      {/* Google's frame is light: the same scheme keeps the browser from painting a box behind it. */}
      <div ref={holder} className="flex justify-center scheme-light empty:hidden" />
      {isReady && or && (
        <p className="flex items-center gap-3 text-sm font-medium text-ink-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
          {or}
        </p>
      )}
    </div>
  );
}

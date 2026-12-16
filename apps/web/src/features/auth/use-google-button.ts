import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/locale-data";
import { GOOGLE_CLIENT_ID, loadGoogleIdentity, setCredentialHandler } from "./google-identity";

/** The widest button Google draws. */
const MAX_WIDTH = 400;

/**
 * Google's own button, drawn in the element that gets `holder`, in the page's language. `isReady`
 * stays false without our client id, or when Google's script cannot load. One button a page.
 */
export function useGoogleButton(onCredential: (credential: string) => void) {
  const { locale } = useI18n();
  const holder = useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = useState(false);
  const handler = useRef(onCredential);
  handler.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let isCurrent = true;
    setCredentialHandler((credential) => handler.current(credential));
    loadGoogleIdentity(locale).then(
      (identity) => {
        const parent = holder.current;
        if (!isCurrent || !parent) return;
        parent.replaceChildren();
        identity.renderButton(parent, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          locale,
          width: Math.min(MAX_WIDTH, parent.parentElement?.clientWidth || MAX_WIDTH),
        });
        setIsReady(true);
      },
      () => undefined,
    );
    return () => {
      isCurrent = false;
      setCredentialHandler(undefined);
    };
  }, [locale]);

  return { holder, isReady };
}

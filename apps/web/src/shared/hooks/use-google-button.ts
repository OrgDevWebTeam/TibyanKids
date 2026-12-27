import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  BUILT_IN_CLIENT_ID,
  googleClientId,
  loadGoogleIdentity,
  setCredentialHandler,
} from "@/shared/api/google-identity";

/** The widest button Google draws. */
const MAX_WIDTH = 400;

/**
 * Google's own button, drawn in the element that gets `holder`, in the page's language. `isReady`
 * and `isOn` stay false without our client id, `isReady` also or when Google's script cannot load. One button a page.
 */
export function useGoogleButton(onCredential: (credential: string) => void) {
  const { locale } = useI18n();
  const holder = useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = useState(false);
  const [isOn, setIsOn] = useState(Boolean(BUILT_IN_CLIENT_ID));
  const handler = useRef(onCredential);
  handler.current = onCredential;

  useEffect(() => {
    let isCurrent = true;
    setCredentialHandler((credential) => handler.current(credential));
    const start = async () => {
      const clientId = await googleClientId();
      if (isCurrent) setIsOn(Boolean(clientId));
      return clientId && isCurrent ? loadGoogleIdentity(locale, clientId) : undefined;
    };
    start().then(
      (identity) => {
        const parent = holder.current;
        if (!identity || !isCurrent || !parent) return;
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

  return { holder, isReady, isOn };
}

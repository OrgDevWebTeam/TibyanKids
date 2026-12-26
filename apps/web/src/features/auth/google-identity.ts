import { apiUrl } from "@/lib/api/client";

// Google's own sign-in script (Google Identity Services). Google allows it only from its address,
// so it is loaded when the sign-in page needs it and is not part of our bundle.
const SCRIPT_URL = "https://accounts.google.com/gsi/client";

/** The client id this app was built with. Used only while the API does not say which one it has. */
export const BUILT_IN_CLIENT_ID = String(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "");

let asked: Promise<string> | undefined;

/**
 * Our client id at Google: public, and the one the API checks with, which a platform admin can change
 * in Settings. Empty: Google sign-in is off. Asked for once a visit.
 */
export function googleClientId(): Promise<string> {
  asked ??= fetch(apiUrl("/api/v1/platform"), { signal: AbortSignal.timeout(2000) })
    .then((response) => (response.ok ? response.json() : {}))
    .then((answer: { googleClientId?: string | null }) =>
      answer.googleClientId === undefined ? BUILT_IN_CLIENT_ID : (answer.googleClientId ?? ""),
    )
    .catch(() => {
      // Offline or too slow: the next page asks again
      asked = undefined;
      return BUILT_IN_CLIENT_ID;
    });
  return asked;
}

type GoogleIdentity = {
  initialize: (settings: {
    client_id: string;
    callback: (answer: { credential: string }) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type: "standard";
      theme: "outline";
      size: "large";
      shape: "pill";
      text: "continue_with";
      locale: string;
      width: number;
    },
  ) => void;
};

const loadedIdentity = () =>
  (window as { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;

let loading: { locale: string; identity: Promise<GoogleIdentity> } | undefined;
let onCredential: ((credential: string) => void) | undefined;

/** Who gets the token when the visitor picks their Google account. */
export function setCredentialHandler(handler: typeof onCredential) {
  onCredential = handler;
}

/**
 * Loads the script once for a language: its own address sets the language of the button's words, so
 * another language needs it again. It fails without a connection or behind a blocker; then it can
 * be retried.
 */
export function loadGoogleIdentity(locale: string, clientId: string): Promise<GoogleIdentity> {
  if (loading?.locale === locale) return loading.identity;
  const identity = addScript(locale, clientId);
  const current = { locale, identity };
  loading = current;
  identity.catch(() => {
    if (loading === current) loading = undefined;
  });
  return identity;
}

function addScript(locale: string, clientId: string): Promise<GoogleIdentity> {
  return new Promise<GoogleIdentity>((resolve, reject) => {
    // Google's script does not start twice in one page while its first object is there.
    delete (window as { google?: unknown }).google;
    const script = document.createElement("script");
    script.src = `${SCRIPT_URL}?hl=${locale}`;
    script.async = true;
    script.onload = () => {
      const identity = loadedIdentity();
      if (!identity) return reject(new Error("Google's script did not start"));
      identity.initialize({
        client_id: clientId,
        callback: ({ credential }) => onCredential?.(credential),
      });
      resolve(identity);
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("Google's script did not load"));
    };
    document.head.append(script);
  });
}

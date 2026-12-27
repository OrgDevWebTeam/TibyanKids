/** Why a request failed, in terms a screen can act on. Never shown to users as text. */
export type ApiErrorKind =
  | "invalid"
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "locked"
  | "rate-limited"
  | "server"
  | "network";

/** A failed request. `status` and `code` are missing when the server never answered. */
export type ApiError = {
  kind: ApiErrorKind;
  status?: number;
  /** The API's own error code, such as "invalid_pin". */
  code?: string;
  /** The rest of the API's answer, for the few screens that read more (such as `attemptsLeft`). */
  body?: Record<string, unknown>;
};

/** The data on success, or the reason on failure. Check `ok` before reading `data`. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/** What `apiRequest` sends besides the path. */
export type ApiRequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /**
   * The signed-in account's bearer token. Every API route needs one (ADR-0006), except health,
   * register and login.
   */
  token?: string;
  /** Sent as JSON, or as it is when it is a form (a file upload sets its own content type). */
  body?: unknown;
};

// Empty means same origin: the Vite dev server proxies /api to the API.
const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL ?? "");

/** The full address of an API path, for what the browser loads itself (an <audio> source). */
export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

const KIND_BY_STATUS: Partial<Record<number, ApiErrorKind>> = {
  400: "invalid",
  401: "unauthorized",
  403: "forbidden",
  404: "not-found",
  409: "conflict",
  422: "invalid",
  423: "locked",
  429: "rate-limited",
};

let onUnauthorized: ((token: string) => void) | undefined;

/**
 * What to do when the API refuses a request's token (401): only the API's sign-in check answers
 * 401 to a request that sent one, so the token no longer works. The session store ends the
 * session.
 */
export function setUnauthorizedHandler(handler: (token: string) => void) {
  onUnauthorized = handler;
}

/** The error kind for an HTTP status that is not a success. */
export function errorKind(status: number): ApiErrorKind {
  return KIND_BY_STATUS[status] ?? (status >= 500 ? "server" : "invalid");
}

async function errorBody(response: Response): Promise<Record<string, unknown> | undefined> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // Not JSON: the status alone describes the error.
  }
  return undefined;
}

/** Such as "Asia/Amman". Empty when the browser does not say. */
const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Calls the Tibyan Kids API and returns a result instead of throwing, so every screen handles failure
 * on purpose. Response bodies are trusted to match `T`: the API validates what it sends, and the
 * schema library stays out of the browser bundle.
 */
export async function apiRequest<T>(
  path: string,
  { method = "GET", token, body }: ApiRequestOptions,
): Promise<ApiResult<T>> {
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        // The time zone helps to notice a login that people in different places share
        ...(token === undefined
          ? {}
          : {
              Authorization: `Bearer ${token}`,
              ...(timeZone ? { "X-Time-Zone": timeZone } : {}),
            }),
        ...(body === undefined || isForm ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: { kind: "network" } };
  }

  if (!response.ok) {
    if (response.status === 401 && token !== undefined) onUnauthorized?.(token);
    const error: ApiError = { kind: errorKind(response.status), status: response.status };
    const body = await errorBody(response);
    if (!body) return { ok: false, error };
    const code = typeof body.error === "string" ? body.error : undefined;
    return { ok: false, error: { ...error, ...(code ? { code } : {}), body } };
  }
  // 204 No Content has no body to read.
  if (response.status === 204) return { ok: true, data: undefined as T };
  return { ok: true, data: (await response.json()) as T };
}

/** A file the API sends to save (an export), with its response headers. */
export type ApiFile = { blob: Blob; headers: Headers };

/** Download a file. Supply a JSON body for a password-confirmed POST. */
export async function apiDownload(
  path: string,
  token: string,
  body?: Record<string, unknown>,
): Promise<ApiResult<ApiFile>> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
    });
  } catch {
    return { ok: false, error: { kind: "network" } };
  }
  if (!response.ok) {
    if (response.status === 401) onUnauthorized?.(token);
    const details = await errorBody(response);
    return {
      ok: false,
      error: {
        kind: errorKind(response.status),
        status: response.status,
        ...(details && typeof details.error === "string"
          ? { code: details.error, body: details }
          : {}),
      },
    };
  }
  return { ok: true, data: { blob: await response.blob(), headers: response.headers } };
}

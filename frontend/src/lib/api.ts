const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

const TOKEN_KEY = "sts.token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

/** Fired when the API rejects the token (expired / invalid). AuthContext
 *  listens for this and drops the session so the login screen shows. */
export const UNAUTHORIZED_EVENT = "sts:unauthorized";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** A 401 for the token we sent ends the session. If the token changed while
 *  the request was in flight (a password change issues a new one and kills
 *  the old), the stale request's 401 must not sign the new session out. */
function dropSessionIfRejected(res: Response, sent: string | null): void {
  if (res.status === 401 && sent && getToken() === sent) {
    setToken(null);
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
}

/** FastAPI's `detail` is a string, or for a 422 a list of
 *  `{msg: "Value error, …"}` objects: turn either into one readable line. */
function errorDetail(detail: unknown): string | undefined {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((d) => (typeof d?.msg === "string" ? d.msg : null))
      .filter((m): m is string => Boolean(m))
      .map((m) => m.replace(/^Value error, /, ""));
    if (msgs.length) return msgs.join(" ");
  }
  return undefined;
}

/** The device's time zone, so the server's "today" matches the person's
 *  calendar (after 21h in Brazil, UTC is already tomorrow). */
function setTimezone(headers: Headers): void {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) headers.set("X-Timezone", zone);
  } catch {
    // an old browser without Intl time zones: the server keeps its own date
  }
}

export async function api<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  setTimezone(headers);

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  } catch {
    // Network error / server unreachable / CORS — no HTTP status to report.
    throw new ApiError(0, "Could not reach the server");
  }

  dropSessionIfRejected(res, token);

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = errorDetail(body.detail) ?? detail;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Same as `api()` but sends multipart/form-data (file uploads). The browser
 *  sets the Content-Type + boundary, so we must not. */
export async function apiForm<T>(path: string, form: FormData): Promise<T> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  setTimezone(headers);

  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: form,
  });

  dropSessionIfRejected(res, token);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/** GET a file with the session token and hand it to the browser as a
 *  download (an <a href> can't carry the Authorization header). */
export async function apiDownload(path: string, fallbackName: string): Promise<void> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  setTimezone(headers);
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  dropSessionIfRejected(res, token);
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

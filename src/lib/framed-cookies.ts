/**
 * Keeps people signed in while this app is open inside PoloSphere.
 *
 * Convex Auth marks its cookies SameSite=Lax, and browsers refuse those inside another site's page,
 * so sign-in there succeeds and is forgotten at once. For PoloSphere's frame only, the same cookies
 * are sent as Partitioned: the browser keeps them for this app inside PoloSphere and sends them
 * nowhere else. In a tab of its own, nothing changes.
 */
export const POLOSPHERE = "https://polosphere.vercel.app";
export const FRAMED = "__Host-framed";
const FRAME_ONLY = "Path=/; Secure; HttpOnly; SameSite=None; Partitioned";

/** True when PoloSphere is opening this app in its frame. */
export function openedByPoloSphere(headers: Headers, home = POLOSPHERE): boolean {
  if (headers.get("sec-fetch-dest") !== "iframe") return false;
  try {
    return new URL(headers.get("referer") ?? "").origin === home;
  } catch {
    return false;
  }
}

/**
 * Whether the browser is known to keep Partitioned cookies apart. An older browser ignores that word and
 * would send the cookie from any site, so only Chromium 114 or later (Chrome, Edge) gets one.
 * Every other browser keeps the original Lax cookie, and the sign-in page offers a tab of its own.
 */
export function keepsPartitions(headers: Headers): boolean {
  const chromium = /\bChrome\/(\d+)/.exec(headers.get("user-agent") ?? "");
  return chromium !== null && Number(chromium[1]) >= 114;
}

/** The same cookie, allowed only inside the site that frames this app. */
export function forFrame(cookie: string): string {
  const kept = cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !/^(samesite=.*|secure|partitioned)$/i.test(part));
  return [...kept, "Secure", "SameSite=None", "Partitioned"].join("; ");
}

/** Rewrites the cookies of one response, when the request came from PoloSphere's frame. */
export function keepSignedInFrame(
  headers: Headers,
  marked: boolean,
  opening: boolean,
): void {
  if (!marked && !opening) return;
  const cookies = headers.getSetCookie();
  headers.delete("set-cookie");
  for (const cookie of cookies) headers.append("set-cookie", forFrame(cookie));
  if (!marked) headers.append("set-cookie", `${FRAMED}=1; ${FRAME_ONLY}`);
}

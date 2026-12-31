/** True when this page is inside another site and the browser refused to keep the sign-in. */
export async function signInWasRefused(): Promise<boolean> {
  if (window.self === window.top) return false;
  try {
    // Signed in, this answers with the page. Otherwise it answers with a redirect to the sign-in page.
    const answer = await fetch("/overview", { redirect: "manual", cache: "no-store" });
    return answer.type === "opaqueredirect";
  } catch {
    return false;
  }
}

import { describe, expect, it } from "vitest";
import {
  forFrame,
  keepSignedInFrame,
  keepsPartitions,
  openedByPoloSphere,
} from "./framed-cookies";

const LAX = "__Host-__convexAuthJWT=abc; Path=/; Secure; HttpOnly; SameSite=lax";
const opening = (dest: string, referer?: string) =>
  new Headers({ "sec-fetch-dest": dest, ...(referer ? { referer } : {}) });

describe("cookies inside PoloSphere", () => {
  it("recognises only PoloSphere's own frame", () => {
    expect(openedByPoloSphere(opening("iframe", "https://polosphere.vercel.app/"))).toBe(
      true,
    );
    expect(
      openedByPoloSphere(opening("document", "https://polosphere.vercel.app/")),
    ).toBe(false);
    expect(
      openedByPoloSphere(
        opening("iframe", "https://polosphere.vercel.app.evil.example/"),
      ),
    ).toBe(false);
    expect(openedByPoloSphere(opening("iframe"))).toBe(false);
  });

  it("trusts only browsers known to keep partitioned cookies apart", () => {
    const knows = (agent?: string) =>
      keepsPartitions(new Headers(agent ? { "user-agent": agent } : {}));
    const chrome =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)";
    expect(knows(`${chrome} Chrome/114.0.0.0 Safari/537.36`)).toBe(true);
    expect(knows(`${chrome} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`)).toBe(true);
    expect(knows(`${chrome} Chrome/113.0.0.0 Safari/537.36`)).toBe(false);
    expect(
      knows("Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0"),
    ).toBe(false);
    expect(
      knows("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/143.0.0.0 Safari/604.1"),
    ).toBe(false);
    expect(knows()).toBe(false);
  });

  it("keeps the value, path and HttpOnly, and limits the cookie to the frame", () => {
    expect(forFrame(LAX)).toBe(
      "__Host-__convexAuthJWT=abc; Path=/; HttpOnly; Secure; SameSite=None; Partitioned",
    );
  });

  it("changes nothing in a tab of its own", () => {
    const headers = new Headers({ "set-cookie": LAX });
    keepSignedInFrame(headers, false, false);
    expect(headers.getSetCookie()).toEqual([LAX]);
  });

  it("rewrites every cookie in the frame, clearing ones included", () => {
    const headers = new Headers();
    headers.append("set-cookie", LAX);
    headers.append(
      "set-cookie",
      "a=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=lax",
    );
    keepSignedInFrame(headers, false, true);
    const set = headers.getSetCookie();
    expect(set).toHaveLength(3);
    for (const cookie of set)
      expect(cookie).toMatch(/Secure.*SameSite=None; Partitioned$/);
    expect(set[1]).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  });
});

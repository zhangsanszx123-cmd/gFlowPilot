import { describe, expect, it } from "vitest";
import { parseCookies } from "../../src/core/cookies.js";

describe("Cookie import", () => {
  it("supports headers containing equals signs and exported browser JSON", () => {
    expect(parseCookies("Cookie: SID=example==; HSID=sample")[0]).toMatchObject({ name: "SID", value: "example==", domain: ".google.com" });
    expect(parseCookies(JSON.stringify([{ name: "SID", value: "example", domain: ".google.com", session: true, sameSite: "unspecified" }]))[0]).toMatchObject({ expires: -1 });
    expect(parseCookies(JSON.stringify({ cookies: [{ name: "SID", value: "example", domain: "flow.google.com", sameSite: "no_restriction", expirationDate: 4102444800 }] }))[0]).toMatchObject({ sameSite: "None", expires: 4102444800 });
  });
  it.each(["", "secret-without-equals", "[]", '{"cookies":null}', '[{"name":"SID","value":"secret","domain":"evilgoogle.com"}]', '[{"name":"SID","value":"secret","expires":1}]'])("rejects invalid input without leaking its value", input => {
    expect(() => parseCookies(input)).toThrow();
    try { parseCookies(input); } catch (error) { expect(String(error)).not.toContain("secret"); }
  });
});

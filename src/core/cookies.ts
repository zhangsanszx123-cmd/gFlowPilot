import { z } from "zod";
import { FlowPilotError } from "./errors.js";

export const CookieImportRequest = z.object({ cookies: z.string().min(1).max(800000) });
const Cookie = z.object({
  name: z.string().min(1).max(256).regex(/^[^\s=;,]+$/).refine(name => [...name].every(char => char.charCodeAt(0) > 31 && char.charCodeAt(0) !== 127)),
  value: z.string().max(20000).refine(value => !value.includes("\r") && !value.includes("\n") && !value.includes(String.fromCharCode(0))),
  domain: z.string().default(".google.com").refine(domain =>
    /^(\.?google\.com|(?:\.?[a-z0-9-]+\.)+google\.com|\.?labs\.google)$/.test(domain)),
  path: z.string().startsWith("/").default("/"),
  expires: z.number().finite().min(-1).optional(),
  httpOnly: z.boolean().default(false),
  secure: z.boolean().default(true),
  sameSite: z.enum(["Strict", "Lax", "None"]).optional(),
});
export type ImportedCookie = z.infer<typeof Cookie>;

/** Validate the entire import before touching Chrome. Never echo credentials in errors. */
export function parseCookies(input: string): ImportedCookie[] {
  try {
    const text = input.trim();
    let entries: unknown;
    if (text.startsWith("[") || text.startsWith("{")) {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.cookies;
      if (!Array.isArray(list)) throw Error();
      entries = list.map(entry => ({ ...entry,
        expires: entry.session ? -1 : entry.expires ?? entry.expirationDate,
        sameSite: entry.sameSite === "unspecified" ? undefined : ({ strict: "Strict", lax: "Lax", no_restriction: "None" } as Record<string, string>)[entry.sameSite] ?? entry.sameSite,
      }));
    } else {
      entries = text.replace(/^Cookie:\s*/i, "").split(";").filter(part => part.trim()).map(part => {
        const index = part.indexOf("=");
        if (index < 1) throw Error();
        return { name: part.slice(0, index).trim(), value: part.slice(index + 1).trim() };
      });
    }
    const cookies = z.array(Cookie).min(1).max(500).parse(entries);
    if (cookies.some(cookie => cookie.expires !== undefined && cookie.expires !== -1 && cookie.expires <= Date.now() / 1000)) throw Error();
    return cookies;
  } catch {
    throw new FlowPilotError("bad_request", "cli.error.server", { message: "Cookie 格式无效、域名不受支持或已过期。请提供 Google Cookie JSON 或 name=value; … 文本。" });
  }
}

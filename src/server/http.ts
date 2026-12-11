import { ProfileName } from "../core/accounts.js";
import { CookieImportRequest, parseCookies } from "../core/cookies.js";
import { adminHtml, adminScript } from "./admin.js";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { createRequire } from "node:module";
import { ZodError } from "zod";
import { t } from "../i18n/index.js";
import type { FlowDriver } from "../flow/driver.js";
import { loadConfig, setConfigValue } from "../core/config.js";
import { monthTotal } from "../core/credits.js";
import { FlowPilotError } from "../core/errors.js";
import type { Logger } from "../core/logger.js";
import type { JobStore } from "../core/jobs.js";
import type { JobQueue } from "../core/queue.js";
import { JobRequest, MediaDownloadRequest, type UpdateInfo } from "../core/schemas.js";
import { isAuthorized } from "./auth.js";
import { uiCss, uiHtml, uiScript } from "./ui.js";
import { agentGuide, createOpenApi, docsHtml, docsScript } from "./openapi.js";

export interface HttpDeps {
  driver: FlowDriver;
  queue: JobQueue;
  store: JobStore;
  token: string;
  configDir?: string;
  dataDir?: string;
  version: string;
  /** Looks for a newer FlowPilot version; doctor reports it. */
  checkUpdate?: (installed: string) => Promise<UpdateInfo | undefined>;
  logger: Logger;
  /** Called after `POST /shutdown` has been answered. */
  onShutdown: () => void;
  /** Called for every request except `GET /health`. */
  onActivity: () => void;
}

const MAX_BODY = 1024 * 1024;
const swaggerDir = path.dirname(
  createRequire(import.meta.url).resolve("swagger-ui-dist/package.json"),
);

const CONTENT_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const notFound = () => new HttpError(404, "not_found", t("server.http.notFound"));
const badRequest = (message: string) => new HttpError(400, "bad_request", message);
const badHost = () => new HttpError(403, "bad_host", t("server.http.badHost"));

/** Only the loopback names on the port the server actually listens on. */
function isLocalHost(host: string | undefined, port: number): boolean {
  if (!host) return false;
  const value = host.toLowerCase();
  return value === `127.0.0.1:${port}` || value === `localhost:${port}`;
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJson(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, "bad_request", t("server.http.bodyTooLarge"));
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw badRequest(t("server.http.badJson"));
  }
}

const STATUS_BY_CODE: Record<string, number> = {
  not_found: 404,
  project_not_found: 404,
  project_ambiguous: 409,
  job_not_found: 404,
  job_not_cancellable: 409,
  job_running: 409,
  bad_request: 400,
  unauthorized: 401,
  login_required: 409,
};

function toHttpError(err: unknown, logger: Logger): HttpError {
  if (err instanceof HttpError) return err;
  if (err instanceof ZodError) return badRequest(err.message);
  if (err instanceof FlowPilotError) {
    const status = STATUS_BY_CODE[err.code] ?? (err.code.startsWith("config_") ? 400 : 500);
    return new HttpError(status, err.code, err.message);
  }
  logger.error("unexpected error in HTTP handler", {
    error: err instanceof Error ? (err.stack ?? err.message) : String(err),
  });
  return new HttpError(500, "internal", t("core.error.internal"));
}

export function createHttpServer(deps: HttpDeps): http.Server {
  const { driver, queue, store } = deps;
  let changingAccount = false;

  const requireJob = (id: string) => {
    const job = store.get(id);
    if (!job) throw new FlowPilotError("job_not_found", "core.jobs.notFound", { id });
    return job;
  };

  async function sendFile(res: http.ServerResponse, id: string, index: string): Promise<void> {
    const result = /^\d+$/.test(index) ? requireJob(id).results[Number(index)] : undefined;
    if (!result) throw notFound();
    const type =
      CONTENT_TYPES[path.extname(result.path).toLowerCase()] ?? "application/octet-stream";
    let size: number;
    try {
      size = (await fs.promises.stat(result.path)).size;
    } catch {
      throw notFound();
    }
    res.writeHead(200, { "content-type": type, "content-length": size });
    fs.createReadStream(result.path)
      .on("error", () => res.destroy())
      .pipe(res);
  }

  async function route(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    // Runs before the public route and the token check: a request aimed at another
    // Host is not for us, whatever it carries.
    const address = server.address() as AddressInfo | null;
    if (!address || !isLocalHost(req.headers.host, address.port)) throw badHost();

    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", "http://localhost");
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const [a, b, c, d] = parts;
    const is = (m: string, n: number, head: string) =>
      method === m && parts.length === n && a === head;

    if (is("GET", 1, "health")) return send(res, 200, { ok: true, version: deps.version });
    deps.onActivity();
    if (is("GET", 1, "openapi.json"))
      return send(res, 200, createOpenApi(deps.version, `http://${req.headers.host}`));
    if (is("GET", 1, "llms.txt")) {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      res.end(agentGuide);
      return;
    }
    if (method === "GET" && a === "docs") {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      );
      if (parts.length === 1 || (parts.length === 2 && b === "init.js")) {
        res.writeHead(200, {
          "content-type":
            parts.length === 1 ? "text/html; charset=utf-8" : "text/javascript; charset=utf-8",
        });
        res.end(parts.length === 1 ? docsHtml : docsScript);
        return;
      }
      const assets: Record<string, string> = {
        "swagger-ui.css": "text/css; charset=utf-8",
        "swagger-ui-bundle.js": "text/javascript; charset=utf-8",
      };
      if (parts.length !== 2 || !assets[b!]) throw notFound();
      res.writeHead(200, { "content-type": assets[b!] });
      fs.createReadStream(path.join(swaggerDir, b!))
        .on("error", () => res.destroy())
        .pipe(res);
      return;
    }
    if (method === "GET" && parts.length === 0) {
      res.writeHead(302, { location: "/ui" });
      res.end();
      return;
    }
    if (method === "GET" && (a === "ui" || a === "admin")) {
      const asset =
        parts.length === 1
          ? { type: "text/html; charset=utf-8", body: a === "admin" ? adminHtml : uiHtml }
          : parts.length === 2 && b === "style.css"
            ? { type: "text/css; charset=utf-8", body: uiCss }
            : parts.length === 2 && b === "app.js"
              ? { type: "text/javascript; charset=utf-8", body: a === "admin" ? adminScript : uiScript }
              : undefined;
      if (!asset) throw notFound();
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
      res.writeHead(200, { "content-type": asset.type });
      res.end(asset.body);
      return;
    }
    if (is("POST", 2, "ui") && b === "session") {
      // Only our same-origin page may bootstrap. Never expose the token in HTML, URLs or storage.
      const origin = `http://${req.headers.host}`;
      const site = req.headers["sec-fetch-site"];
      if (req.headers.origin !== origin || (site !== undefined && site !== "same-origin")) {
        throw new HttpError(403, "bad_origin", "Open the UI from this local service.");
      }
      return send(res, 200, { token: deps.token });
    }
    if (!isAuthorized(req.headers.authorization, deps.token)) {
      throw new HttpError(401, "unauthorized", t("server.http.unauthorized"));
    }

    if (is("POST", 2, "auth") && b === "cookies") {
      const request = CookieImportRequest.safeParse(await readJson(req));
      if (!request.success) throw badRequest("请填写 Cookie，最大 800000 字符。");
      const cookies = parseCookies(request.data.cookies);
      if (!driver.importCookies) throw new HttpError(501, "unsupported", "Cookie import unavailable");
      if (changingAccount || store.list().some(job => ["queued", "running", "downloading"].includes(job.status))) {
        throw new HttpError(409, "job_running", "请等待运行中和排队任务完成后导入 Cookie。");
      }
      changingAccount = true;
      try {
        await queue.exclusive(async () => {
          if (store.list().some(job => ["queued", "running", "downloading"].includes(job.status))) {
            throw new HttpError(409, "job_running", "请等待活动任务完成。");
          }
          await driver.importCookies!(cookies);
        });
        return send(res, 200, { ok: true, imported: cookies.length });
      } finally { changingAccount = false; }
    }
    if (is("GET", 1, "accounts")) {
      if (!driver.accounts) throw new HttpError(501, "unsupported", "Accounts unavailable");
      return send(res, 200, driver.accounts());
    }
    if (is("POST", 2, "accounts") && (b === "switch" || b === "login")) {
      const body = (await readJson(req)) as { profile?: unknown } | null;
      const name = ProfileName.parse(body?.profile);
      const action = b === "switch" ? driver.switchAccount : driver.loginAccount;
      if (!action) throw new HttpError(501, "unsupported", "Accounts unavailable");
      // Check again inside the queue lock: submissions may arrive while reading the body.
      if (store.list().some(job => ["queued", "running", "downloading"].includes(job.status))) {
        throw new HttpError(409, "job_running", "Wait for all active and queued tasks before changing accounts.");
      }
      if (changingAccount) throw new HttpError(409, "job_running", "Account change in progress.");
      changingAccount = true;
      try {
        const { value } = await queue.exclusive(async () => {
          if (store.list().some(job => ["queued", "running", "downloading"].includes(job.status))) {
            throw new HttpError(409, "job_running", "Wait for all active and queued tasks before changing accounts.");
          }
          await action.call(driver, name);
          return driver.accounts!();
        });
        return send(res, 200, value);
      } finally { changingAccount = false; }
    }
    if (is("POST", 1, "doctor")) {
      const [status, update] = await Promise.all([
        driver.doctor(),
        deps.checkUpdate?.(deps.version),
      ]);
      return send(res, 200, update ? { ...status, update } : status);
    }
    if (is("POST", 1, "selftest")) return send(res, 200, await driver.selftest());
    if (is("GET", 1, "models")) return send(res, 200, await driver.listModels());
    if (is("POST", 1, "jobs")) {
      const raw = (await readJson(req)) as { outputs?: number };
      if (changingAccount) throw new HttpError(409, "job_running", "Account change in progress.");
      const body = JobRequest.parse(raw);
      if (body.project !== undefined && body.newProject !== undefined) {
        throw badRequest(t("server.http.projectAndNewProject"));
      }
      const cfg = loadConfig(deps.configDir);
      const configured = body.type === "video" ? cfg.defaultVideoModel : cfg.defaultImageModel;
      // What the request leaves out comes from the configuration; `raw` is read too because the schema has already
      // filled `outputs` by the time the body is parsed.
      return send(
        res,
        201,
        queue.enqueue({
          ...body,
          model: body.model ?? configured,
          // Overwrites whatever the client sent: only the service knows where the model came from.
          modelFromConfig: body.model === undefined && configured !== undefined,
          outputs: raw.outputs ?? cfg.outputs,
          outDir: body.outDir ?? cfg.outputDir,
        }),
      );
    }
    if (is("GET", 1, "jobs")) return send(res, 200, store.list());
    if (is("GET", 2, "jobs")) return send(res, 200, requireJob(b!));
    if (is("DELETE", 2, "jobs")) return send(res, 200, queue.cancel(b!));
    if (is("GET", 4, "jobs") && c === "files") return sendFile(res, b!, d!);
    if (is("GET", 1, "projects")) return send(res, 200, await driver.listProjects());
    if (is("DELETE", 2, "projects")) {
      // Deleting cannot be undone: the caller must say it is sure.
      const body = (await readJson(req)) as { confirm?: unknown } | null;
      if (body?.confirm !== true) throw badRequest(t("server.http.confirmRequired"));
      return send(res, 200, await driver.deleteProject(b!));
    }
    if (is("GET", 1, "media")) {
      // The list drives the Flow page, so it waits for a running job and says so.
      const project = url.searchParams.get("project") ?? undefined;
      const { value, queued } = await queue.exclusive(() => driver.listMedia(project));
      return send(res, 200, { ...value, queued });
    }
    if (is("POST", 2, "media") && b === "download") {
      const body = MediaDownloadRequest.omit({ type: true }).parse(await readJson(req));
      if (changingAccount) throw new HttpError(409, "job_running", "Account change in progress.");
      const outDir = body.outDir ?? loadConfig(deps.configDir).outputDir;
      return send(res, 201, queue.enqueue({ ...body, type: "download", outDir }));
    }
    if (is("GET", 1, "credits")) {
      const cfg = loadConfig(deps.configDir);
      const total = monthTotal(undefined, deps.dataDir);
      // Reading Flow's balance can fail (Chrome closed, signed out); the local figures still answer.
      const flowBalance = await driver.balance?.().catch(() => undefined);
      return send(res, 200, {
        monthTotal: total,
        maxCreditsPerJob: cfg.maxCreditsPerJob,
        monthlyCreditLimit: cfg.monthlyCreditLimit,
        remaining: cfg.monthlyCreditLimit - total,
        ...(flowBalance ? { flowBalance } : {}),
      });
    }
    if (is("GET", 1, "config")) return send(res, 200, loadConfig(deps.configDir));
    if (is("PUT", 2, "config")) {
      const body = (await readJson(req)) as { value?: unknown } | null;
      if (typeof body?.value !== "string") throw badRequest(t("server.http.valueRequired"));
      return send(res, 200, setConfigValue(b!, body.value, deps.configDir));
    }
    if (is("POST", 1, "shutdown")) {
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        connection: "close",
      });
      res.end(JSON.stringify({ ok: true }), () => deps.onShutdown());
      return;
    }
    throw notFound();
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((err: unknown) => {
      const e = toHttpError(err, deps.logger);
      send(res, e.status, { error: { code: e.code, message: e.message } });
    });
  });
  return server;
}

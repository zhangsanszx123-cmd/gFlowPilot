import { Accounts, ProfileName } from "../core/accounts.js";
import { CookieImportRequest } from "../core/cookies.js";
import { z } from "zod";
import { Config } from "../core/config.js";
import {
  Job,
  JobRequest,
  MediaDownloadRequest,
  MediaList,
  ModelInfo,
  ProjectInfo,
  SelftestReport,
  SessionStatus,
} from "../core/schemas.js";

type Schema = Record<string, unknown>;
const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });
const array = (name: string) => ({ type: "array", items: ref(name) });
const json = (schema: Schema) => ({ "application/json": { schema } });
const parameter = (name: string, location = "path", schema: Schema = { type: "string" }) => ({
  name,
  in: location,
  required: location === "path",
  schema,
});
const body = (schema: Schema, examples?: Schema) => ({
  required: true,
  content: { "application/json": { schema, ...(examples ? { examples } : {}) } },
});
const convert = (schema: z.ZodType, input = false): Schema => {
  const result = z.toJSONSchema(schema, { io: input ? "input" : "output" });
  delete result.$schema;
  return result;
};

export function createOpenApi(version: string, serverUrl: string) {
  const request = convert(
    JobRequest.omit({ modelFromConfig: true, outputs: true }).extend({
      outputs: z
        .number()
        .int()
        .min(1)
        .max(4)
        .optional()
        .describe("Defaults to the configured output count."),
      model: z
        .string()
        .optional()
        .describe(
          "Exact name from GET /models. Omitted: configured default, else the current Flow model.",
        ),
      project: z
        .string()
        .optional()
        .describe("Existing Flow project name or id. Cannot be combined with newProject."),
      newProject: z
        .union([z.literal(true), z.string().min(1)])
        .optional()
        .describe("Creates a project; true keeps Flow's name. Cannot be combined with project."),
      outDir: z
        .string()
        .optional()
        .describe(
          "Absolute path on the machine running FlowPilot. Defaults to its configured output directory.",
        ),
      maxCredits: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          "Lowers the per-job credit cap; does not authorize exceeding the global cap. Images may use 0. Videos consume credits.",
        ),
      confirm: z
        .boolean()
        .optional()
        .describe(
          "Overrides per-job AND monthly credit limits. Never set automatically; requires explicit user authorization.",
        ),
    }),
    true,
  );
  const error = {
    type: "object",
    required: ["error"],
    properties: {
      error: {
        type: "object",
        required: ["code", "message"],
        properties: { code: { type: "string" }, message: { type: "string" } },
      },
    },
  };
  function op(operationId: string, summary: string, schema: Schema, extra: Schema = {}) {
    return {
      operationId,
      summary,
      tags: [operationId.includes("Job") ? "Tasks" : "Service"],
      responses: {
        "200": { description: "Success", content: json(schema) },
        "400": { description: "Invalid request", content: json(ref("Error")) },
        "401": { description: "Missing or invalid Bearer token", content: json(ref("Error")) },
        "403": { description: "Invalid Host or Origin", content: json(ref("Error")) },
        "404": { description: "Project, job or file not found", content: json(ref("Error")) },
        "409": {
          description: "Job running, ambiguous project, or only queued jobs can be cancelled",
          content: json(ref("Error")),
        },
        "413": { description: "Body exceeds 1 MiB", content: json(ref("Error")) },
        "500": { description: "Provider, browser or internal error", content: json(ref("Error")) },
      },
      ...extra,
    };
  }
  const enqueue = (operationId: string, summary: string, requestBody: Schema) => {
    const operation = op(operationId, summary, ref("Job"), {
      requestBody,
      description:
        "Returns HTTP 201 with a queued job, not the final file. Poll GET /jobs/{id}. No automatic submission retries; a lost response may follow an accepted submission.",
    });
    const response = operation.responses["200"];
    const errors = Object.fromEntries(
      Object.entries(operation.responses).filter(([code]) => code !== "200"),
    );
    return {
      ...operation,
      responses: { "201": { ...response, description: "Task accepted" }, ...errors },
    };
  };
  return {
    openapi: "3.1.0",
    info: {
      title: "FlowPilot Local API",
      version,
      description:
        "Local asynchronous image/video generation through the user's signed-in Flow browser. Bearer authentication; loopback access only. Video generation spends Flow credits. Read /llms.txt before automation. All requests except /health keep the service active; the default idle timeout is 30 minutes.",
    },
    servers: [{ url: serverUrl }],
    security: [{ bearerAuth: [] }],
    tags: [{ name: "Service" }, { name: "Tasks" }],
    paths: {
      "/auth/cookies": { post: op("importCookies", "Import Google cookies into the current browser and refresh Flow", convert(z.object({ ok: z.literal(true), imported: z.number().int() })), {
        requestBody: body(convert(CookieImportRequest), { header: { value: { cookies: "example_cookie=example_value" } } }),
        description: "Requires an empty queue. Accepts exported JSON arrays, storageState cookies JSON or Cookie header text. Replaces cookies on imported Google domains. Clears model/login caches. Import success does not verify Google login. Use POST /doctor afterwards. Cookies are never returned."
      }) },
      "/accounts": { get: op("listAccounts", "List local profiles and active account", convert(Accounts)) },
      "/accounts/switch": { post: op("switchAccount", "Switch active account when queue is empty", convert(Accounts), {
        requestBody: body(convert(z.object({ profile: ProfileName }))),
        description: "Closes the previous profile browser, clears model/balance caches and persists selection. Rejects active or queued tasks with 409. Does not generate media or verify login."
      }) },
      "/accounts/login": { post: op("loginAccount", "Open local Chrome for manual Google login", convert(Accounts), {
        requestBody: body(convert(z.object({ profile: ProfileName }))),
        description: "Requires an empty queue. Opens the named profile on this machine without changing the active account. Close the login window, switch to the profile and run doctor."
      }) },
      "/health": {
        get: op(
          "getHealth",
          "Health check (public)",
          {
            type: "object",
            required: ["ok", "version"],
            properties: { ok: { type: "boolean" }, version: { type: "string" } },
          },
          { security: [] },
        ),
      },
      "/doctor": {
        post: op("checkSession", "Check Chrome and Flow sign-in", ref("SessionStatus")),
      },
      "/selftest": {
        post: op("checkSelectors", "Check Flow UI without generation", ref("SelftestReport")),
      },
      "/models": {
        get: op("listModels", "Available models and supported settings", array("ModelInfo"), {
          description:
            "Reads Flow and caches the list for an hour. While a job runs, returns the cached list or HTTP 409. Use kind=image/video to filter client-side; no query filter is implemented. Credit figures are estimates; the current quote is checked before submission.",
        }),
      },
      "/jobs": {
        get: op("listJobs", "List tasks, newest first", array("Job")),
        post: enqueue(
          "createJob",
          "Generate an image or video",
          body(ref("GenerationRequest"), {
            image: {
              summary: "One image",
              value: {
                type: "image",
                prompt: "A paper cat beside a rainy window",
                model: "Nano Banana 2.1",
                ratio: "9:16",
                outputs: 1,
                upscale: "original",
                maxCredits: 0,
              },
            },
            video: {
              summary: "Video (spends credits)",
              value: {
                type: "video",
                prompt: "A cat walking, slow camera movement",
                model: "Veo 3.1 - Lite",
                ratio: "16:9",
                duration: 8,
                resolution: "720p",
                outputs: 1,
                upscale: "original",
                maxCredits: 10,
              },
            },
          }),
        ),
      },
      "/jobs/{id}": {
        parameters: [parameter("id")],
        get: op("getJob", "Poll a task", ref("Job"), {
          description:
            "Poll every 3–5 seconds. queued/running/downloading are active; done/failed/cancelled/interrupted are terminal. HTTP 200 does not mean generation succeeded: inspect status and error. A failed job can already have generated media; recover it by media id.",
        }),
        delete: op("cancelJob", "Cancel a queued task only", ref("Job")),
      },
      "/jobs/{id}/files/{index}": {
        parameters: [parameter("id"), parameter("index", "path", { type: "integer", minimum: 0 })],
        get: op(
          "getJobFile",
          "Download result bytes (zero-based index)",
          {},
          {
            responses: {
              "200": {
                description: "Raw image/video file; not JSON",
                content: Object.fromEntries(
                  [
                    "image/png",
                    "image/jpeg",
                    "image/webp",
                    "image/gif",
                    "video/mp4",
                    "application/octet-stream",
                  ].map((type) => [type, { schema: { type: "string", format: "binary" } }]),
                ),
              },
              "401": { description: "Token required", content: json(ref("Error")) },
              "404": {
                description: "Task, output or local file missing",
                content: json(ref("Error")),
              },
            },
          },
        ),
      },
      "/projects": { get: op("listProjects", "List Flow projects", array("ProjectInfo")) },
      "/projects/{project}": {
        parameters: [parameter("project")],
        delete: op(
          "deleteProject",
          "Permanently delete a Flow project and all its media",
          ref("ProjectInfo"),
          {
            description:
              "Destructive. Requires explicit user authorization and confirm:true. Project must match exactly by name or id.",
            requestBody: body({
              type: "object",
              required: ["confirm"],
              properties: { confirm: { const: true } },
            }),
          },
        ),
      },
      "/media": {
        get: op("listMedia", "List existing media in a project", ref("MediaList"), {
          parameters: [parameter("project", "query")],
          description:
            "Does not generate media. Waits behind running jobs and reports queued:true when it had to wait. Optional project defaults to the most recent Flow project.",
        }),
      },
      "/media/download": {
        post: enqueue(
          "downloadMedia",
          "Recover an existing image/video without regenerating it",
          body(ref("DownloadRequest")),
        ),
      },
      "/credits": {
        get: op("getCredits", "Local credit usage and optional Flow balance", ref("Credits")),
      },
      "/config": { get: op("getConfig", "Read local configuration", ref("Config")) },
      "/config/{key}": {
        parameters: [parameter("key", "path", { type: "string", enum: Object.keys(Config.shape) })],
        put: op("updateConfig", "Update a setting (value is a string)", ref("Config"), {
          requestBody: body({
            type: "object",
            required: ["value"],
            properties: { value: { type: "string", examples: ["20", "false"] } },
          }),
          description:
            "Numbers and booleans must be passed as strings, e.g. {value:'20'}. Some settings take effect after service restart. Do not change spending limits without user authorization.",
        }),
      },
      "/shutdown": {
        post: op(
          "shutdownService",
          "Stop service and close automation Chrome",
          { type: "object", properties: { ok: { type: "boolean" } } },
          {
            description:
              "Stops the local service. Do not call as part of normal generation polling.",
          },
        ),
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description:
            "Read the local token file. Windows: %APPDATA%/FlowPilot/token; macOS: ~/Library/Application Support/FlowPilot/token; Linux: ~/.config/flowpilot/token. Never put tokens in URLs, source code, chat or logs.",
        },
      },
      schemas: {
        Error: error,
        GenerationRequest: request,
        DownloadRequest: convert(MediaDownloadRequest.omit({ type: true }), true),
        Job: convert(Job),
        ModelInfo: convert(ModelInfo),
        ProjectInfo: convert(ProjectInfo),
        MediaList: convert(MediaList),
        SelftestReport: convert(SelftestReport),
        SessionStatus: convert(SessionStatus),
        Config: convert(Config.omit({ outputDir: true }).extend({ outputDir: z.string() })),
        Credits: {
          type: "object",
          required: ["monthTotal", "maxCreditsPerJob", "monthlyCreditLimit", "remaining"],
          properties: {
            monthTotal: { type: "integer" },
            maxCreditsPerJob: { type: "integer" },
            monthlyCreditLimit: { type: "integer" },
            remaining: { type: "integer" },
            flowBalance: {
              type: "object",
              required: ["credits", "readAt"],
              properties: { credits: { type: "integer" }, readAt: { type: "string" } },
            },
          },
        },
      },
    },
  };
}

export const agentGuide = `# FlowPilot Local API — agent instructions

OpenAPI: /openapi.json (OpenAPI 3.1). Human documentation: /docs. Workbench: /ui.
These are local URLs: only clients on the machine running FlowPilot can reach them.
GET /openapi.json and /llms.txt require no token; data/mutation/file endpoints require Authorization: Bearer TOKEN.
Read the local token file named in components.securitySchemes.bearerAuth. Do not ask users to paste tokens into chat.
Do not use /ui/session for API authentication; it is a browser-only same-origin bootstrap.

## Workflow
1. Start with flowpilot service start. If not signed in, the user must run flowpilot login in a real browser.
2. GET /health, then POST /doctor if necessary. Neither generates content.
3. GET /models. Choose an exact available model and supported settings for kind=image or kind=video.
4. Only after user authorization: POST /jobs once. Images may consume daily quota; videos spend credits.
   Set maxCredits to a user-approved cap. Never set confirm:true automatically; it overrides spending safeguards.
5. Save the returned id. Poll GET /jobs/{id} every 3–5 seconds, with a bounded timeout appropriate for generation.
Account profiles: GET /accounts lists active/profile labels. POST /accounts/switch {profile} requires an empty queue; 409 means wait, never cancel or resubmit generation automatically. POST /accounts/login opens a local manual login window; close it, switch explicitly, then doctor. Jobs record profile; legacy jobs belong to default. Credit caps remain global.
6. done: results contains local paths and optional mediaId. Download GET /jobs/{id}/files/{index} with Bearer auth.
   index is zero-based. The response is raw bytes, not JSON. Paths refer to the service machine.
7. failed/cancelled/interrupted: stop polling. Inspect error.code and error.message.
   If the generation exists in Flow, use GET /media?project=... and POST /media/download to recover it.

## Retry and concurrency
- Never automatically repeat POST /jobs on a timeout, lost response, 500 error, or post_submit_failed.
  GET /jobs and check Flow first; creation has no Idempotency-Key support.
- Retry read/poll/download operations against the original task or media id; do not create new generation as recovery.
- Jobs run serially. GET /models may return 409 while busy without a cache. Retry the read after the job completes.
- HTTP 201 means accepted, not finished. HTTP 200 for a task can still contain status=failed.
- DELETE /jobs/{id} cancels queued jobs only. It cannot cancel a generation already running.
- Do not delete projects, raise spending limits, or shut down the service without a specific user request.
- Do not bypass login checks, quotas or content policies. Browser/UI changes can cause settings_not_applied.
- Request bodies are limited to 1 MiB. Use UTF-8 JSON. There is no public internet hosting or CORS access.
- Model capabilities/costs are read from Flow and cached for an hour. Never treat examples as guaranteed current availability.
`;

export const docsHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FlowPilot API 文档</title><link rel="stylesheet" href="/docs/swagger-ui.css"></head><body><nav><a href="/ui">返回工作台</a> | <a href="/openapi.json">OpenAPI JSON</a> | <a href="/llms.txt">AI 调用指引</a></nav><p>FlowPilot 本地 API 文档。此页仅供参考，不执行接口；生图与视频生成请使用工作台或经授权的 API 客户端。</p><div id="swagger-ui"></div><script src="/docs/swagger-ui-bundle.js"></script><script src="/docs/init.js"></script></body></html>`;
export const docsScript = `SwaggerUIBundle({url:'/openapi.json',dom_id:'#swagger-ui',deepLinking:true,validatorUrl:null,persistAuthorization:false,supportedSubmitMethods:[],tryItOutEnabled:false,displayOperationId:true});`;

# Local Flow UI compatibility patch

## OpenAPI and AI documentation

- Added read-only `/docs` (local Swagger UI), `/openapi.json` (OpenAPI 3.1) and `/llms.txt` (AI workflow). Workbench header links to the API documentation.
- OpenAPI includes generation examples for images/videos, Bearer auth, async states, result-file bytes, recovery downloads, projects, credits and administrative operations. Request/response schemas derive from Zod; no live credentials, prompts or local output path defaults are embedded.
- Documentation assets are served through a whitelist from `swagger-ui-dist`, with CSP and existing Host/no-store checks. No CDN, execution controls or token bootstrap on the docs page. No existing API authentication was relaxed.
- Added OpenAPI validation via dev-only `@apidevtools/swagger-parser`, HTTP docs/auth checks, and a browser rendering test that asserts no Execute controls.
- Verified spec validation/HTTP tests 30/30 and browser tests 6/6; build, typecheck and ESLint passed. Live Swagger page rendered 17 operations across 15 paths with no script errors or Execute buttons; ignored screenshot inspected at temp/api-docs.png. No generation submitted. Existing video/UI changes remain in the working tree; no commit or push performed.

## Video workbench

- `/ui` now switches between images and videos. The model list is filtered by generation type; ratios, resolutions, durations and cost estimates follow the selected model's metadata. Unknown settings use the Flow default and are omitted from the request.
- Video defaults to a 20-credit cap, images to zero. Switching mode resets credit consent. Video submission requires an explicit checkbox; no credit-limit override is sent. Existing job polling, preview, authenticated file downloads and ambiguous-submission lockout are shared.
- Fixed video duration/resolution values already matching the request are accepted without looking for chips that do not exist. Unsupported changed settings still fail before generation.
- Verified build, typecheck, ESLint and targeted HTTP/browser tests 33/33 (5 opt-in browser tests). Fake video submission checks mode/model/settings, consent, cost estimate, video element and MP4 download link; it does not validate a real video codec or provider generation.
- No real video generation was submitted. Changes are local, uncommitted and unpushed.
- Live settings-only check passed for Veo 3.1 Lite, 720p/8s/16:9/x1 (quote 10 credits), then restored image mode. Real web UI loaded 5 video models, defaulted to Lite, required credit consent, and had no JavaScript errors or 390px horizontal overflow. Desktop screenshot inspected in ignored `temp/ui-video.png`.

## Changes

- Model dropdown excludes the new image aspect-ratio trigger and hidden controls.
- Open model menus are reused rather than toggled closed. Model selection uses focus + Enter and waits for the displayed model to match, since mouse clicks can dismiss the menu without applying it.
- Image aspect ratios support the new menuitemradio menu and the existing inline video controls.
- Settings read the ratio menu label when present; the summary crop icon is not authoritative for extended image ratios.
- Discovery closes the ratio submenu, reopens settings, and restores ratios through the appropriate control.

## Validation (2026-12-08)

- Build, typecheck and ESLint passed.
- Offline Chrome DOM regression: `node scripts/check-settings-ui.mjs` (run `npm run build` first).
- Live `flowpilot selftest --json` passed; `flowpilot models --json` returned 5 video and 3 image models.
- Live settings-only check: Nano Banana 2.1 at 9:16/x2 and 16:9/x1 verified, zero credits quoted; no generation submitted.
- Current composer left at Nano Banana 2.1, 16:9, x1.
- Full Vitest: 224/225 passed. The unchanged service idle shutdown test `is reset by requests other than /health` times out at 5000 ms, including a serial rerun. Root cause not investigated in this UI patch.
- New video length/resolution controls and metadata are outside this image settings patch; image generation/download still needs end-to-end acceptance.

## Maintenance

- Compatibility patch based on upstream e0dce06; upstream updates must preserve or replace these fixes.
- Runtime service rebuilt and restarted. No changes to video-studio. Fork destination: https://github.com/zhangsanszx123-cmd/gFlowPilot.

## Local web workbench (2026-12-08)

- Added `/ui`, served by the existing Node HTTP service; `/` redirects there. Chinese prompt form, dynamic image model selection, model-specific ratios, 1–4 outputs, download quality/project/credit cap, task polling, authenticated image previews/downloads, and recovery by existing media id.
- Token bootstrap requires a matching same-origin POST. No token in HTML, query strings, localStorage or sessionStorage; API routes still require Bearer auth. Added no-store, nosniff, same-origin resource policy, CSP and anti-framing headers.
- Files: `src/server/ui.ts`, `src/server/http.ts`, `test/unit/http.test.ts`, `test/unit/ui-browser.test.ts`. No added runtime dependencies.
- Verified: build, typecheck, ESLint, HTTP tests 28/28; opt-in headless Chrome tests 2/2 (fake driver, model/ratio selection, one submission, preview/download, injection-safe text, ambiguous response lockout, mobile overflow).
- Browser test: set `FLOWPILOT_UI_BROWSER_TEST=1`, then `npx vitest run test/unit/ui-browser.test.ts`. Requires local Chrome. Default tests skip the opt-in browser tests.
- Inspected live desktop (1440px) and mobile (390px) screenshots in ignored `temp/`; actual image models and an existing image loaded, no JavaScript errors or mobile horizontal overflow. No new image/video generation submitted.
- Existing full-suite service idle timer timeout remains unresolved (see previous validation). Full suite not rerun for this UI stage; targeted HTTP/browser checks above passed.
- Built and restarted the local service. Included in the web workbench and model compatibility commit following `febd3bd`.

## Download recovery and PowerShell response encoding

- An existing generated image was recovered via POST /media/download after restarting the service. The original generation was not resubmitted. The old failed job is retained; recovery is a separate download job.
- Additional Playwright CDP connections can override Chrome download behavior to a temporary directory removed on disconnect. Avoid attaching another default Playwright client while the service owns Chrome; diagnostic clients should use noDefaults when available. Restarting the service restores its download connection.
- JSON responses explicitly declare UTF-8 so Windows PowerShell decodes Chinese correctly. The original request was verified to contain Chinese; the displayed mojibake was in response decoding.
- Output media and runtime job/session data remain local and ignored by Git. End-to-end existing-media download passed; new generation was not performed for verification.

## Verified model switching repair (2026-12-08)

- Reproduced the Pro selection failure: a forced mouse click closed Flow's menu but left Nano Banana 2.1 selected. Keyboard Enter applied Pro correctly.
- Added shared `selectModelMenuItem` in `src/flow/settings-read.ts`, used by both request settings and model discovery. It resolves the current menu by model name, focuses the item, presses Enter, and waits up to 5 seconds for the displayed model to match. A mismatch still throws before generation; no fallback model or auto-generation retry.
- Live settings-only sequence passed: Lite -> Pro -> 2.1 -> Pro, 9:16/x1, all quoted zero credits. No generation submitted. Current composer left at Pro, 9:16, x1.
- Targeted tests 23/23 passed (browser UI 4, model replacement and settings parsing); regression covers ignored mouse clicks, missing models and selections that remain unchanged. Build, typecheck and ESLint passed.
- Local service rebuilt/restarted after verification. Old failed job remains historical; refresh the web page before creating another task. Included in the web workbench and model compatibility commit.

## Model retirement badge normalization (2026-12-08)

- Flow menu labels append a retirement badge such as `Leaving Dec 8`; the selected-model button omits it. This broke discovery while switching video models, which also prevented the image-only web dropdown from loading.
- `parseModelItem` removes terminal English month/day/year retirement badges, preserving family/version and audio metadata. Model comparisons and the verified menu selector normalize both sides, including older requests/config values containing the badge.
- Verified build, typecheck, ESLint; parsing/replacement tests 21/21 and browser UI tests 4/4. Real `flowpilot models --json` returned 8 canonical model names; live `/ui` loaded all 3 image options. No generation submitted.
- Rebuilt/restarted service. Existing failed jobs remain historical; refresh the page to reload the model list. Included in the web workbench and model compatibility commit.

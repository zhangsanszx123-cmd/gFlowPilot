# Local Flow UI compatibility patch

## Changes

- Model dropdown excludes the new image aspect-ratio trigger and hidden controls.
- Open model menus are reused rather than toggled closed. Model item clicks avoid an off-screen Chrome actionability retry.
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

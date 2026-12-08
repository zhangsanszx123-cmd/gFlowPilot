import process from "node:process";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { chromeExecutable } from "../dist/browser/session.js";
import { selectors, ratioChip } from "../dist/flow/selectors.js";
import {
  openModelMenu,
  readModelMenu,
  readSettingsTrigger,
  openRatioMenu,
} from "../dist/flow/settings-read.js";

// Offline DOM regression: never visits Flow or submits generation requests.
const browser = await chromium.launch({ executablePath: chromeExecutable(), headless: true });
try {
  const page = await browser.newPage();
  await page.setContent(`
    <button aria-label="Settings trigger">Nano Banana 2.1 crop_landscape x1</button>
    <button class="aspect-ratio-menu-trigger" aria-label="Aspect ratio: 8:1" aria-expanded="false"
      onclick="this.setAttribute('aria-expanded','true');document.querySelector('#ratios').hidden=false">8:1 arrow_drop_down</button>
    <button aria-label="Select model family" onclick="document.querySelector('#models').hidden=false">Nano Banana 2.1 arrow_drop_down</button>
    <div id="models" hidden><button role="menuitem">Nano Banana Pro</button></div>
    <div hidden><button role="menuitem">Stale hidden model</button></div>
    <div id="ratios" hidden><button role="menuitemradio">9:16 Stories</button><button role="menuitemradio">16:9 Widescreen</button></div>
  `);
  assert.equal(await selectors.modelDropdown.locate(page).count(), 1);
  await openModelMenu(page);
  assert.deepEqual(await readModelMenu(page), [{ name: "Nano Banana Pro", audio: false }]);
  await openModelMenu(page); // An already open menu must not be toggled closed.
  assert.equal((await readSettingsTrigger(page)).ratio, "8:1");
  await openRatioMenu(page);
  assert.equal(await ratioChip(page, "9:16").count(), 1);
  assert.equal(await ratioChip(page, "1:1").count(), 0);
  await page.setContent('<button role="radio">crop_9_16 9:16</button>');
  assert.equal(await ratioChip(page, "9:16").count(), 1);
  assert.equal(await openRatioMenu(page), false);
  process.stdout.write(
    "PASS: model/ratio separation, visible menus, open-menu idempotence, authoritative ratio, old/new ratio controls\n",
  );
} finally {
  await browser.close();
}

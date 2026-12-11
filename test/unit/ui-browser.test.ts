import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright-core";
import { chromeExecutable } from "../../src/browser/session.js";
import { startService, type RunningService } from "../../src/core/service.js";
import type { Job, ModelInfo } from "../../src/core/schemas.js";
import { FakeDriver } from "../fakes/fake-driver.js";
import { selectModelMenuItem } from "../../src/flow/settings-read.js";

class UiDriver extends FakeDriver {
  submitted: Job[] = [];
  profile = "default";
  currentProfile() { return this.profile; }
  accounts() { return { active: this.profile, profiles: ["default", "work"] }; }
  async switchAccount(name: string) { this.profile = name; }
  async loginAccount() {}
  async importCookies() {}

  override listModels(): Promise<ModelInfo[]> {
    return Promise.resolve([
      {
        name: "Nano Banana 2.1",
        kind: "image",
        ratios: ["9:16", "16:9"],
        durations: [],
        credits: 0,
        audio: false,
      },
      {
        name: "Nano Banana Pro",
        kind: "image",
        ratios: ["1:1", "4:3"],
        durations: [],
        credits: 0,
        audio: false,
      },
      {
        name: "Video model",
        kind: "video",
        ratios: ["16:9"],
        resolutions: ["720p"],
        durations: [4, 8],
        credits: { "720p-4s": 10, "720p-8s": 20 },
        audio: true,
      },
    ]);
  }
  override async run(job: Job) {
    this.submitted.push(job);
    const video = job.request.type === "video";
    const file = path.join(job.request.outDir!, job.id + (video ? ".mp4" : ".png"));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5WQAAAAASUVORK5CYII=",
        "base64",
      ),
    );
    return {
      results: [{ path: file, type: video ? ("video" as const) : ("image" as const) }],
      credits: video ? 10 : 0,
    };
  }
}

// Uses a fresh headless browser and a fake backend, never the user's Flow browser/account.
describe.runIf(process.env.FLOWPILOT_UI_BROWSER_TEST === "1")("local workbench in Chrome", () => {
  let browser: Browser;
  let service: RunningService;
  let dir: string;
  const driver = new UiDriver();
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "flowpilot-ui-test-"));
    const configDir = path.join(dir, "config");
    fs.mkdirSync(configDir);
    fs.writeFileSync(
      path.join(configDir, "config.json"),
      JSON.stringify({ outputDir: path.join(dir, "out") }),
    );
    service = await startService({ driver, configDir, dataDir: path.join(dir, "data"), port: 0 });
    browser = await chromium.launch({
      executablePath: chromeExecutable(),
      headless: true,
      args: ["--no-proxy-server"],
    });
  }, 20000);
  afterAll(async () => {
    await browser?.close();
    await service?.stop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("imports Cookie from admin and preserves mobile layout", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(service.url + "/admin");
    await page.waitForFunction(() => !(document.getElementById("save") as HTMLButtonElement).disabled);
    await page.locator("#cookies").fill("SID=example-test-cookie");
    await page.locator("#save").click();
    await page.waitForFunction(() => !(document.getElementById("save") as HTMLButtonElement).disabled);
    expect(await page.locator("#cookies").inputValue()).toBe("");
    expect(await page.locator("#notice").textContent()).toContain("Cookie");
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "temp/admin-mobile.png", fullPage: true });
    await page.close();
  }, 20000);

  it("selects a real model and its ratios, submits once, previews and downloads the result", async () => {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(service.url + "/ui");
    await page.waitForFunction(
      () => !(document.getElementById("model") as HTMLSelectElement).disabled,
    );
    expect(await page.locator("#model option").allTextContents()).toEqual([
      "Nano Banana 2.1",
      "Nano Banana Pro",
    ]);
    await page.locator("#model").selectOption("Nano Banana Pro");
    expect(await page.locator("#ratio option").allTextContents()).toEqual(["1:1", "4:3"]);
    await page.locator("#ratio").selectOption("4:3");
    await page.locator("#prompt").fill('纸艺小猫 <img src=x onerror="window.injected=true">');
    await page.locator("#submit").click();
    await page.waitForFunction(() =>
      document.querySelector("#gallery img")?.getAttribute("src")?.startsWith("blob:"),
    );
    expect(driver.submitted).toHaveLength(1);
    expect(driver.submitted[0]!.request).toMatchObject({
      type: "image",
      model: "Nano Banana Pro",
      ratio: "4:3",
      outputs: 1,
      maxCredits: 0,
    });
    expect(await page.locator("#job-prompt img").count()).toBe(0);
    expect(await page.evaluate(() => "injected" in window)).toBe(false);
    expect(
      await page.locator("#gallery img").evaluate((img) => (img as HTMLImageElement).naturalWidth),
    ).toBe(1);
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("link", { name: "下载图片", exact: true }).click();
    expect((await downloadEvent).suggestedFilename()).toMatch(/\.png$/);
    expect(errors).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.close();
  }, 20000);

  it("stops submissions after an ambiguous response and never retries automatically", async () => {
    const page = await browser.newPage();
    await page.goto(service.url + "/ui");
    await page.waitForFunction(
      () => !(document.getElementById("submit") as HTMLButtonElement).disabled,
    );
    let attempts = 0;
    await page.route("**/jobs", async (route) => {
      if (route.request().method() === "POST") {
        attempts += 1;
        await route.abort("connectionfailed");
      } else await route.continue();
    });
    await page.locator("#prompt").fill("A test image");
    await page.locator("#submit").click();
    await page.waitForFunction(() =>
      document.getElementById("notice")?.textContent?.includes("暂停提交"),
    );
    expect(await page.locator("#submit").isDisabled()).toBe(true);
    expect(attempts).toBe(1);
    expect(driver.submitted).toHaveLength(1); // Only the previous successful fake task.
    await page.close();
  }, 20000);

  it("selects model menus with Enter when mouse clicks would silently dismiss them", async () => {
    const page = await browser.newPage();
    await page.setContent(`
      <button aria-label="Settings trigger">Nano Banana 2.1 crop_16_9 x1</button>
      <button role="radio">x1</button>
      <button id="model" aria-label="Select model family"
        onclick="document.getElementById('menu').hidden=false">Nano Banana 2.1 arrow_drop_down</button>
      <div id="menu" hidden><button role="menuitem"
        onclick="window.mouseClicks=(window.mouseClicks||0)+1;document.getElementById('menu').hidden=true"
        onkeydown="if(event.key==='Enter'){event.preventDefault();document.getElementById('model').textContent='Nano Banana Pro arrow_drop_down';document.getElementById('menu').hidden=true}">Nano Banana Pro</button></div>
    `);
    await selectModelMenuItem(page, "Nano Banana Pro");
    expect(await page.locator("#model").textContent()).toContain("Nano Banana Pro");
    expect(await page.evaluate(() => "mouseClicks" in window)).toBe(false);
    await expect(selectModelMenuItem(page, "Unavailable model")).rejects.toMatchObject({
      code: "settings_not_applied",
    });
    await page.close();
  });

  it("refuses to continue when a model selection is ignored", async () => {
    const page = await browser.newPage();
    await page.setContent(`
      <button aria-label="Settings trigger">Nano Banana 2.1 crop_16_9 x1</button>
      <button role="radio">x1</button>
      <button aria-label="Select model family">Nano Banana 2.1 arrow_drop_down</button>
      <button role="menuitem">Nano Banana Pro</button>
    `);
    await expect(selectModelMenuItem(page, "Nano Banana Pro")).rejects.toMatchObject({
      code: "settings_not_applied",
    });
    await page.close();
  }, 10000);

  it("switches to video, requires credit consent and sends model-specific settings", async () => {
    const page = await browser.newPage();
    await page.goto(service.url + "/ui");
    await page.waitForFunction(
      () => !(document.getElementById("model") as HTMLSelectElement).disabled,
    );
    await page.locator("#type").selectOption("video");
    expect(await page.locator("#model option").allTextContents()).toEqual(["Video model"]);
    expect(await page.locator("#duration option").allTextContents()).toEqual(["4 秒", "8 秒"]);
    expect(await page.locator("#submit").isDisabled()).toBe(true);
    await page.locator("#outputs").selectOption("2");
    expect(await page.locator("#model-note").textContent()).toContain("20");
    await page.locator("#prompt").fill("A cat walking, slow camera move");
    await page.locator("#accept-video").check();
    const before = driver.submitted.length;
    await page.locator("#submit").click();
    await page.waitForFunction(() =>
      document.querySelector("#gallery video")?.getAttribute("src")?.startsWith("blob:"),
    );
    expect(driver.submitted).toHaveLength(before + 1);
    expect(driver.submitted.at(-1)!.request).toMatchObject({
      type: "video",
      model: "Video model",
      duration: 4,
      resolution: "720p",
      ratio: "16:9",
      outputs: 2,
      maxCredits: 20,
    });
    expect(await page.locator("#gallery video").getAttribute("controls")).not.toBeNull();
    const event = page.waitForEvent("download");
    await page.getByRole("link", { name: "下载视频" }).click();
    expect((await event).suggestedFilename()).toMatch(/\.mp4$/);
    await page.locator("#type").selectOption("image");
    expect(await page.locator("#video-settings").isHidden()).toBe(true);
    expect(await page.locator("#max-credits").inputValue()).toBe("0");
    await page.close();
  }, 15000);

  it("renders local Swagger docs without enabling API execution", async () => {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(service.url + "/docs");
    await page.locator(".opblock").first().waitFor();
    expect(await page.locator(".opblock").count()).toBeGreaterThanOrEqual(17);
    await page.locator(".opblock-summary").filter({ hasText: "createJob" }).click();
    expect(await page.getByRole("button", { name: "Try it out" }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Execute", exact: true }).count()).toBe(0);
    expect(errors).toEqual([]);
    await page.close();
  }, 15000);
});

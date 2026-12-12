import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountStore, ProfileName } from "../../src/core/accounts.js";
import { profileDir } from "../../src/core/paths.js";
import { RealFlowDriver } from "../../src/flow/real-driver.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flowpilot-accounts-"));
  dirs.push(dir);
  return { dir, store: new AccountStore(path.join(dir, "config"), path.join(dir, "data")) };
}
describe("account profiles", () => {
  it("persists selection and discovers profile folders without returning credentials", () => {
    const { dir, store } = setup();
    expect(store.list()).toEqual({ active: "default", profiles: ["default"] });
    fs.mkdirSync(path.join(dir, "data/profiles/work"), { recursive: true });
    store.select("work");
    expect(store.list()).toEqual({ active: "work", profiles: ["default", "work"] });
    expect(new AccountStore(path.join(dir, "config"), path.join(dir, "data")).active()).toBe(
      "work",
    );
  });
  it.each(["../escape", "..", "a/b", "a\\b", "C:\\temp", "", "x".repeat(65)])(
    "rejects unsafe profile %s",
    (name) => {
      expect(ProfileName.safeParse(name).success).toBe(false);
      expect(() => profileDir(name)).toThrow();
    },
  );
  it("closes the old browser, resets caches and uses the selected session on shutdown", async () => {
    const { store } = setup();
    const old = { closeBrowser: vi.fn(async () => undefined) };
    const next = { closeBrowser: vi.fn(async () => undefined) };
    const factory = vi.fn(() => next as never);
    const driver = new RealFlowDriver(old as never, store, factory);
    Object.assign(driver, {
      models: { at: Date.now(), list: [] },
      lastBalance: { credits: 12 },
      signedIn: true,
    });
    await driver.switchAccount("work");
    expect(old.closeBrowser).toHaveBeenCalledOnce();
    expect(factory).toHaveBeenCalledWith("work");
    expect(driver.currentProfile()).toBe("work");
    expect(driver).toMatchObject({ models: undefined, lastBalance: undefined, signedIn: false });
    await driver.close({ closeBrowser: true });
    expect(next.closeBrowser).toHaveBeenCalledOnce();
  });
  it("leaves the active profile unchanged if closing Chrome fails", async () => {
    const { store } = setup();
    const driver = new RealFlowDriver(
      {
        closeBrowser: async () => {
          throw new Error("close failed");
        },
      } as never,
      store,
    );
    await expect(driver.switchAccount("work")).rejects.toThrow("close failed");
    expect(store.active()).toBe("default");
  });
  it("opens login on the requested profile without selecting it", async () => {
    const { store } = setup();
    const old = { closeBrowser: vi.fn(async () => undefined) };
    const target = {
      closeBrowser: vi.fn(async () => undefined),
      openLogin: vi.fn(async () => "work"),
    };
    const factory = vi.fn(() => target as never);
    const driver = new RealFlowDriver(old as never, store, factory);
    await driver.loginAccount("work");
    expect(factory).toHaveBeenCalledWith("work");
    expect(target.openLogin).toHaveBeenCalledOnce();
    expect(store.active()).toBe("default");
  });
  it("refuses switching and login while the page is in use", async () => {
    const { store } = setup();
    const driver = new RealFlowDriver(
      { newPage: () => new Promise(() => undefined) } as never,
      store,
    );
    void driver.listMedia("project");
    expect(() => driver.switchAccount("work")).toThrow();
    expect(() => driver.loginAccount("work")).toThrow();
  });
  it("never runs an old account task on the selected account", async () => {
    const { store } = setup();
    store.select("work");
    const session = { newPage: vi.fn() };
    const driver = new RealFlowDriver(session as never, store);
    await expect(driver.run({ profile: "default" } as never)).rejects.toMatchObject({
      code: "account_mismatch",
    });
    expect(session.newPage).not.toHaveBeenCalled();
  });
});

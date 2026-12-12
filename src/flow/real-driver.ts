import { AccountStore, ProfileName } from "../core/accounts.js";
import type { Page } from "playwright-core";
import { BrowserSession } from "../browser/session.js";
import { loadConfig } from "../core/config.js";
import { FlowPilotError } from "../core/errors.js";
import { checkSpend, jobLimit, recordSpend } from "../core/credits.js";
import { createLogger } from "../core/logger.js";
import type {
  FlowBalance,
  Job,
  JobResult,
  JobRequest,
  JobStatus,
  MediaDownloadRequest,
  MediaInfo,
  ModelInfo,
  SelftestReport,
  SessionStatus,
} from "../core/schemas.js";
import { t } from "../i18n/index.js";
import { readBalance } from "./balance.js";
import { clearComposer } from "./cleanup.js";
import { downloadMedia, downloadResult, writeSummary } from "./download.js";
import type { FlowDriver, FlowJobResult } from "./driver.js";
import { discoverModels } from "./models.js";
import { listMedia } from "./media.js";
import {
  type ProjectRef,
  createProject,
  deleteProject,
  isSignedIn,
  listProjects,
  openHome,
  openProject,
} from "./navigation.js";
import { fillPrompt } from "./prompt.js";
import { assertFilesExist, attachReferences, planReferences } from "./references.js";
import { type ResultItem, snapshotResults, waitForResults } from "./results.js";
import { PROJECT_PATH_RE } from "./selectors.js";
import { runSelftest } from "./selftest.js";
import {
  applySettings,
  ensureClassicComposer,
  pickReplacement,
  sameModel as sameModelName,
} from "./settings-apply.js";
import { submitGeneration } from "./submit.js";

const MODEL_CACHE_MS = 60 * 60_000;

export class RealFlowDriver implements FlowDriver {
  private models: { at: number; list: ModelInfo[] } | undefined;
  private lastBalance: FlowBalance | undefined;
  /** A job or the media list is using the page. */
  private running = 0;
  private turn: Promise<unknown> = Promise.resolve();
  /** Serializes the final credit check, submit click and spend record across worker tabs. */
  private spendTurn: Promise<unknown> = Promise.resolve();
  /** Explicit project names/ids cannot safely be edited by two tabs at once. */
  private readonly projectTurns = new Map<string, Promise<unknown>>();
  private readonly freeWorkers: number[];
  private readonly workerWaiters: ((worker: number) => void)[] = [];
  /** Sign-in state found by the last full doctor check. */
  private signedIn = false;

  constructor(
    private session: BrowserSession = new BrowserSession({
      profile: new AccountStore().active(),
      headed: loadConfig().showBrowser,
    }),
    private readonly accountsStore = new AccountStore(),
    private readonly sessionFactory = (profile: string) =>
      new BrowserSession({ profile, headed: loadConfig().showBrowser }),
  ) {
    this.freeWorkers = Array.from({ length: loadConfig().concurrency }, (_, index) => index + 1);
  }

  importCookies(cookies: import("../core/cookies.js").ImportedCookie[]): Promise<void> {
    if (this.running) throw this.busy();
    return this.onPage(async () => {
      this.models = undefined;
      this.lastBalance = undefined;
      this.signedIn = false;
      await this.session.importCookies(cookies);
    });
  }

  currentProfile(): string {
    return this.accountsStore.active();
  }
  accounts() {
    return this.accountsStore.list();
  }

  switchAccount(name: string): Promise<void> {
    ProfileName.parse(name);
    if (this.running) throw this.busy();
    return this.onPage(async () => {
      if (name === this.currentProfile()) return;
      await this.session.closeBrowser();
      this.accountsStore.select(name);
      this.session = this.sessionFactory(name);
      this.models = undefined;
      this.lastBalance = undefined;
      this.signedIn = false;
    });
  }

  loginAccount(name: string): Promise<void> {
    ProfileName.parse(name);
    if (this.running) throw this.busy();
    return this.onPage(async () => {
      await this.session.closeBrowser();
      const target = this.sessionFactory(name);
      await target.closeBrowser();
      await target.openLogin();
      this.models = undefined;
      this.lastBalance = undefined;
      this.signedIn = false;
    });
  }

  /** Runs `fn` alone on the page: a job that arrives meanwhile waits for it, and the other way round. */
  private onPage<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.turn.then(fn);
    this.turn = result.catch(() => undefined);
    return result;
  }

  private acquireWorker(): Promise<number> {
    const worker = this.freeWorkers.shift();
    return worker === undefined
      ? new Promise((resolve) => this.workerWaiters.push(resolve))
      : Promise.resolve(worker);
  }

  private releaseWorker(worker: number): void {
    const waiter = this.workerWaiters.shift();
    if (waiter) waiter(worker);
    else this.freeWorkers.push(worker);
  }

  /** Runs a job in its own tab and worker project. */
  private async asJob<T>(fn: (page: Page, worker: number) => Promise<T>): Promise<T> {
    this.running += 1;
    const worker = await this.acquireWorker();
    let page: Page | undefined;
    try {
      page = await this.session.newPage();
      return await fn(page, worker);
    } finally {
      await page?.close().catch(() => undefined);
      this.releaseWorker(worker);
      this.running -= 1;
    }
  }

  private serializeSpend<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.spendTurn.then(fn);
    this.spendTurn = result.catch(() => undefined);
    return result;
  }

  private onProject<T>(project: string, fn: () => Promise<T>): Promise<T> {
    const key = project.trim().toLowerCase();
    const previous = this.projectTurns.get(key) ?? Promise.resolve();
    const result = previous.then(fn);
    const tail = result.catch(() => undefined);
    this.projectTurns.set(key, tail);
    void tail.finally(() => {
      if (this.projectTurns.get(key) === tail) this.projectTurns.delete(key);
    });
    return result;
  }

  private busy(): FlowPilotError {
    return new FlowPilotError("job_running", "flow.driver.jobRunning");
  }

  async doctor(): Promise<SessionStatus> {
    // Decided on arrival: a job asked for after this waits for the full check.
    const duringJob = this.running;
    const check = async (): Promise<SessionStatus> => {
      // Open the session like jobs do (launch or attach), so the sign-in check is real.
      let page: Page;
      try {
        page = await this.session.page();
      } catch (error) {
        if (!(error instanceof FlowPilotError)) throw error;
        return { ...(await this.session.status()), signedIn: false, message: error.message };
      }
      if (duringJob) {
        // A job is using the page: read it where it is, and leave the models for when the job ends. A project page
        // opens only when signed in; between pages, the last full check says.
        const signedIn =
          PROJECT_PATH_RE.test(new URL(page.url()).pathname) ||
          (await isSignedIn(page)) ||
          this.signedIn;
        const status = await this.session.status();
        return {
          ...status,
          signedIn,
          message: signedIn
            ? `${status.message} ${t("flow.driver.modelsCheckedLater")}`
            : t("flow.driver.notSignedIn"),
        };
      }
      await openHome(page);
      this.signedIn = await isSignedIn(page);
      const status = await this.session.status();
      return {
        ...status,
        signedIn: this.signedIn,
        message: this.signedIn ? status.message : t("flow.driver.notSignedIn"),
        ...(await this.checkConfiguredModels()),
      };
    };
    return duringJob ? check() : this.onPage(check);
  }

  /**
   * Compares the configured default models with what Flow offers, so a model that Flow retired shows up in
   * `doctor` before a job fails on it. Purely a report: nothing here changes the configuration.
   */
  private async checkConfiguredModels(): Promise<Pick<SessionStatus, "configuredModels">> {
    const config = loadConfig();
    const wanted = [
      { key: "defaultVideoModel", kind: "video", name: config.defaultVideoModel },
      { key: "defaultImageModel", kind: "image", name: config.defaultImageModel },
    ].filter((w): w is { key: string; kind: string; name: string } => Boolean(w.name));
    if (wanted.length === 0) return {};
    try {
      // Each default is compared with the models of its own mode: the menu lists only the mode in effect.
      const models = await this.readModels();
      const mismatched = wanted.flatMap((w) => {
        const names = models.filter((m) => m.kind === w.kind).map((m) => m.name);
        if (names.length === 0 || names.some((n) => sameModelName(n, w.name))) return [];
        const suggestion = pickReplacement(w.name, names);
        return [
          {
            key: w.key,
            configured: w.name,
            available: names,
            ...(suggestion ? { suggestion } : {}),
          },
        ];
      });
      return mismatched.length > 0 ? { configuredModels: mismatched } : {};
    } catch {
      return {};
    }
  }

  async selftest(): Promise<SelftestReport> {
    if (this.running) throw this.busy();
    return this.onPage(async () => runSelftest(await this.session.page()));
  }

  /** The model list; while a job is using the page, the one already read, if any. */
  async listModels(): Promise<ModelInfo[]> {
    if (this.running) {
      if (this.models) return this.models.list;
      throw this.busy();
    }
    return this.onPage(() => this.readModels());
  }

  private async readModels(): Promise<ModelInfo[]> {
    if (this.models && Date.now() - this.models.at < MODEL_CACHE_MS) return this.models.list;
    const page = await this.session.page();
    await this.openProjectFor(page, undefined);
    const list = await discoverModels(page);
    this.models = { at: Date.now(), list };
    return list;
  }

  async balance(): Promise<FlowBalance | undefined> {
    // Never touch the page while a job is using it.
    if (this.running) return this.lastBalance;
    return this.onPage(async () => {
      const page = await this.session.page();
      if (!/flow\.google\.com|labs\.google/.test(page.url())) await openHome(page);
      return this.remember(await readBalance(page));
    });
  }

  run(
    job: Job,
    onProgress?: (status: JobStatus) => void,
    onSpend?: (credits: number) => void,
  ): Promise<FlowJobResult> {
    if ((job.profile ?? "default") !== this.currentProfile()) {
      return Promise.reject(
        new FlowPilotError("account_mismatch", "cli.error.server", {
          message: "Task belongs to another account. Switch to its profile before recovery.",
        }),
      );
    }
    const execute = () =>
      this.asJob((page, worker) => {
        const { request } = job;
        if (request.type === "download") return this.downloadMedia(page, request, onProgress);
        return this.runJob(page, worker, job, request, onProgress, onSpend);
      });
    const request = job.request;
    return request.type !== "download" && request.project && request.newProject === undefined
      ? this.onProject(request.project, execute)
      : execute();
  }

  private remember(credits: number): FlowBalance {
    this.lastBalance = { credits, readAt: new Date().toISOString() };
    return this.lastBalance;
  }

  /** The projects on the Flow home, most recent first. */
  async listProjects(): Promise<ProjectRef[]> {
    if (this.running) throw this.busy();
    return this.onPage(async () => {
      const page = await this.session.page();
      await openHome(page);
      return listProjects(page);
    });
  }

  /** Deletes a project, by id or exact name. */
  async deleteProject(ref: string): Promise<ProjectRef> {
    if (this.running) throw this.busy();
    return this.onPage(async () => deleteProject(await this.session.page(), ref));
  }

  listMedia(project?: string): Promise<{ project: ProjectRef; media: MediaInfo[] }> {
    return this.asJob(async (page) => {
      const opened = await this.openExistingProject(page, project);
      return { project: opened, media: await listMedia(page) };
    });
  }

  private async downloadMedia(
    page: Page,
    request: MediaDownloadRequest,
    onProgress?: (status: JobStatus) => void,
  ): Promise<FlowJobResult> {
    const project = await this.openExistingProject(page, request.project);
    onProgress?.("downloading");
    const file = await downloadMedia(page, project, request.mediaId, {
      upscale: request.upscale,
      outDir: request.outDir ?? loadConfig().outputDir,
    });
    return { results: [{ ...file, mediaId: request.mediaId }], credits: 0 };
  }

  private async runJob(
    page: Page,
    worker: number,
    job: Job,
    request: JobRequest,
    onProgress?: (status: JobStatus) => void,
    onSpend?: (credits: number) => void,
  ): Promise<FlowJobResult> {
    const references = planReferences(request);
    assertFilesExist(references);
    const config = loadConfig();
    await this.openProjectFor(page, request.project, request.newProject, worker);
    await ensureClassicComposer(page);
    await clearComposer(page);

    // Only the configured default may be swapped for its successor: a model asked for by name always fails.
    const { cost, model, modelReplaced } = await applySettings(page, request, {
      allowModelReplacement: request.modelFromConfig === true,
    });
    const limits = {
      maxCreditsPerJob: jobLimit(config.maxCreditsPerJob, request.maxCredits),
      monthlyCreditLimit: config.monthlyCreditLimit,
      ...(request.confirm ? { confirm: true } : {}),
    };
    checkSpend(cost, limits);

    await attachReferences(page, references, {
      acceptUploadRights: config.acceptUploadRights,
      log: createLogger({ level: config.logLevel }),
    });
    await fillPrompt(page, request.prompt);
    const before = await snapshotResults(page, request.type);
    await this.serializeSpend(async () => {
      // A second check inside the submit lock prevents two workers from crossing the monthly limit together.
      checkSpend(cost, limits);
      await submitGeneration(page);
      recordSpend({ jobId: job.id, model, credits: cost, at: new Date().toISOString() });
    });
    onSpend?.(cost);
    const projectUrl = page.url();
    let items: ResultItem[] = [];
    try {
      items = await waitForResults(page, request.type, before, request.outputs);

      onProgress?.("downloading");
      const outDir = request.outDir ?? config.outputDir;
      const results: JobResult[] = [];
      for (const [i, item] of items.entries()) {
        const file = await downloadResult(page, item, {
          type: request.type,
          upscale: request.upscale,
          outDir,
          jobId: job.id,
          n: i + 1,
        });
        writeSummary(file.path, { jobId: job.id, request, model, cost, flowUrl: projectUrl });
        results.push({
          path: file.path,
          type: request.type,
          ...(file.mediaId ? { mediaId: file.mediaId } : {}),
        });
      }
      // The balance is a bonus: a failed read never fails a finished job.
      const balance = await readBalance(page)
        .then((credits) => this.remember(credits).credits)
        .catch(() => undefined);
      return {
        results,
        credits: cost,
        modelUsed: model,
        ...(modelReplaced ? { modelReplaced } : {}),
        ...(balance !== undefined ? { balance } : {}),
      };
    } catch (error) {
      // Flow's image usage-limit card explicitly says the failed generation is not charged. Do not replace
      // that accurate error with the generic post-submit warning that credits were spent.
      if (
        request.type === "image" &&
        cost === 0 &&
        error instanceof FlowPilotError &&
        error.code === "rate_limited"
      ) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      // The media Flow already made can be downloaded by id instead of generated again.
      const media = items.flatMap((item) => (item.mediaId ? [item.mediaId] : [])).join(", ");
      throw new FlowPilotError(
        error instanceof FlowPilotError ? error.code : "post_submit_failed",
        media ? "flow.gen.failedAfterSubmitMedia" : "flow.gen.failedAfterSubmit",
        { reason, url: projectUrl, media },
      );
    }
  }

  async close(options: { closeBrowser?: boolean } = {}): Promise<void> {
    if (options.closeBrowser) await this.session.closeBrowser();
    else await this.session.close();
  }

  /** Opens the named project, else the most recent one; never creates one. */
  private async openExistingProject(page: Page, project: string | undefined): Promise<ProjectRef> {
    if (project) return openProject(page, project);
    await openHome(page);
    const first = (await listProjects(page))[0];
    if (!first) {
      throw new FlowPilotError("project_not_found", "flow.nav.noProjects");
    }
    return openProject(page, first.id);
  }

  /** Opens a new project when asked, else the named project, else the most recent one, else a new one. */
  private async openProjectFor(
    page: Page,
    project: string | undefined,
    newProject?: true | string,
    worker?: number,
  ): Promise<void> {
    if (newProject !== undefined) {
      await openHome(page);
      await createProject(page, newProject === true ? undefined : newProject);
      return;
    }
    if (project) {
      await openProject(page, project);
      return;
    }
    await openHome(page);
    if (!(await isSignedIn(page))) {
      throw new FlowPilotError("login_required", "cli.error.server", {
        message:
          "尚未登录 Flow。请在 FlowPilot 专用 Chrome 中完成 Google 登录，确认进入项目页后关闭窗口，再检查登录并刷新模型。",
      });
    }
    if (worker !== undefined) {
      const name = `FlowPilot Worker ${worker}`;
      const existing = (await listProjects(page)).find(
        (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
      );
      if (existing) await openProject(page, existing.id);
      else await createProject(page, name);
      return;
    }
    if (PROJECT_PATH_RE.test(new URL(page.url()).pathname)) return;
    const first = (await listProjects(page))[0];
    if (first) await openProject(page, first.id);
    else await createProject(page);
  }
}
